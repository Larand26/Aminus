import axios from "axios";

import WhatsappApiConfig from "../config/WhatsappApiConfig.js";

/**
 * @typedef {"INITIALIZING"|"QRCODE"|"CONNECTED"|"DISCONNECTED"|"DESTROYED"} SessionStatus
 *
 * @typedef {Object} SessionStatusData
 * @property {string} sessionId
 * @property {SessionStatus} status
 * @property {number|null} [batteryLevel]
 * @property {boolean|null} [plugged]
 * @property {{wid: string, pushname: string}|null} [phoneInfo]
 * @property {string|null} [lastError]
 *
 * @typedef {"QUEUED"|"PROCESSING"|"COMPLETED"|"PARTIAL_ERROR"|"FAILED"} BulkJobStatus
 *
 * @typedef {Object} BulkJobError
 * @property {string} phone
 * @property {string} reason  Código do erro (ex.: NUMBER_NOT_REGISTERED)
 * @property {string} message
 *
 * @typedef {Object} BulkJobProgress
 * @property {string} jobId
 * @property {string} sessionId
 * @property {"text"|"media"} type
 * @property {BulkJobStatus} status
 * @property {number} total
 * @property {number} sent
 * @property {number} failed
 * @property {number} pending
 * @property {BulkJobError[]} errors
 * @property {string} createdAt
 * @property {string|null} startedAt
 * @property {string|null} finishedAt
 *
 * @typedef {Object} BulkJobCreated
 * @property {string} jobId
 * @property {string} sessionId
 * @property {number} totalRecipients
 * @property {BulkJobStatus} status
 * @property {number} estimatedDurationSeconds
 *
 * @typedef {Object} BulkRecipient
 * @property {string} phone
 * @property {Object<string, string|number>} [variables]
 */

/** Regex de sessionId aceito pela API (vira nome de diretório no servidor). */
export const SESSION_ID_RE = /^[A-Za-z0-9_-]{3,64}$/;

/** Limites da API (ver contexto-api.pdf e wpp-server/messages.schema.ts). */
export const MAX_BULK_RECIPIENTS = 1000;
export const MIN_BULK_DELAY_MS = 1000;
/** Limite real do express.json() no servidor. */
export const MAX_BODY_BYTES = 25 * 1024 * 1024;

const DEFAULT_TIMEOUT_MS = 15000;
const MEDIA_TIMEOUT_MS = 60000;

/** Mensagens em português para os códigos de erro da API (AppError). */
const ERROR_MESSAGES = {
  VALIDATION_ERROR: "Dados inválidos enviados à API do WhatsApp.",
  INVALID_JSON: "Requisição malformada para a API do WhatsApp.",
  PAYLOAD_TOO_LARGE: "Arquivo grande demais para envio (limite de 25 MB).",
  UNAUTHORIZED: "Chave da API do WhatsApp inválida ou ausente.",
  FORBIDDEN: "Acesso negado pela API do WhatsApp.",
  ROUTE_NOT_FOUND: "Rota inexistente na API do WhatsApp.",
  SESSION_NOT_FOUND: "Sessão do WhatsApp não encontrada. Inicie a sessão.",
  SESSION_ALREADY_EXISTS: "A sessão do WhatsApp já existe.",
  SESSION_NOT_CONNECTED:
    "A sessão do WhatsApp não está conectada. Leia o QR Code nas configurações.",
  SESSION_DESTROYING: "A sessão do WhatsApp está sendo encerrada. Aguarde.",
  QRCODE_NOT_AVAILABLE: "QR Code ainda sendo gerado. Tente novamente.",
  TOKENS_CLEANUP_FAILED: "Sessão encerrada, mas houve falha ao limpar os dados.",
  INVALID_PHONE_NUMBER: "Número de telefone inválido.",
  NUMBER_NOT_REGISTERED: "Número sem WhatsApp.",
  JOB_NOT_FOUND: "Disparo não encontrado ou expirado.",
  BULK_QUEUE_FULL: "Muitos disparos na fila. Aguarde e tente novamente.",
  SEND_MESSAGE_FAILED: "Falha ao enviar a mensagem.",
  MEDIA_DOWNLOAD_FAILED: "Não foi possível carregar a mídia.",
  WHATSAPP_REQUEST_FAILED: "Falha ao consultar o WhatsApp.",
  INTERNAL_ERROR: "Erro inesperado na API do WhatsApp.",
  NETWORK_ERROR: "Não foi possível conectar à API do WhatsApp.",
  TIMEOUT: "A API do WhatsApp demorou demais para responder.",
};

/** Erro normalizado da API: sempre com `code` e mensagem em português. */
export class WhatsappApiError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {number|null} [status]
   * @param {any} [details]
   */
  constructor(code, message, status = null, details = undefined) {
    super(message);
    this.name = "WhatsappApiError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Cliente da WhatsApp Engine API (wpp-server). Todas as respostas seguem o envelope
 * `{success, data, message}` / `{success:false, error:{code, message, details}}`.
 */
class WhatsappApiService {
  /**
   * @param {string} code
   * @param {string} [fallback]  Usada quando o código não tem tradução
   */
  static getErrorMessage(code, fallback) {
    return ERROR_MESSAGES[code] || fallback || ERROR_MESSAGES.INTERNAL_ERROR;
  }

  /**
   * Converte um erro do axios em WhatsappApiError.
   * @param {any} error
   * @returns {WhatsappApiError}
   */
  static normalizeError(error) {
    if (error instanceof WhatsappApiError) return error;

    const status = error?.response?.status ?? null;
    const apiError = error?.response?.data?.error;

    if (apiError?.code) {
      return new WhatsappApiError(
        apiError.code,
        ERROR_MESSAGES[apiError.code] || apiError.message,
        status,
        apiError.details,
      );
    }

    if (
      error?.code === "ECONNABORTED" ||
      error?.code === "ETIMEDOUT" ||
      String(error?.message).toLowerCase().includes("timeout")
    ) {
      return new WhatsappApiError("TIMEOUT", ERROR_MESSAGES.TIMEOUT, status);
    }

    if (!error?.response) {
      return new WhatsappApiError(
        "NETWORK_ERROR",
        ERROR_MESSAGES.NETWORK_ERROR,
        null,
      );
    }

    return new WhatsappApiError(
      "INTERNAL_ERROR",
      error?.message || ERROR_MESSAGES.INTERNAL_ERROR,
      status,
    );
  }

  /**
   * Faz a requisição e devolve só o `data` do envelope.
   * @param {"get"|"post"|"put"|"delete"} method
   * @param {string} path  Caminho a partir de /api/v1
   * @param {{data?: any, timeout?: number}} [options]
   */
  static async request(method, path, { data, timeout } = {}) {
    try {
      const response = await axios.request({
        method,
        url: `${WhatsappApiConfig.baseUrl}${path}`,
        data,
        headers: WhatsappApiConfig.buildHeaders(),
        timeout: timeout ?? DEFAULT_TIMEOUT_MS,
        // O padrão do axios no Node é 10 MB; fotos em base64 podem passar disso.
        maxBodyLength: Infinity,
        maxContentLength: Infinity,
      });
      return response.data?.data;
    } catch (error) {
      throw WhatsappApiService.normalizeError(error);
    }
  }

  static sessionPath(sessionId) {
    return `/sessions/${encodeURIComponent(sessionId)}`;
  }

  /**
   * Normaliza o telefone para DDI+DDD+número. Números com 10 ou 11 dígitos (sem DDI)
   * recebem o 55 do Brasil; zero de discagem à esquerda é removido.
   * @param {string|number} phone
   * @returns {string|null} null quando não dá para formar um número válido (10 a 15 dígitos)
   */
  static normalizePhone(phone) {
    let digits = String(phone ?? "")
      .split("@")[0]
      .replace(/\D/g, "")
      .replace(/^0+/, "");

    if (digits.length === 10 || digits.length === 11) {
      digits = `55${digits}`;
    }

    return digits.length >= 10 && digits.length <= 15 ? digits : null;
  }

  /**
   * Cria/inicia a sessão. Se ela já existir (409 SESSION_ALREADY_EXISTS), segue normalmente.
   * @param {string} sessionId
   */
  static async createSession(sessionId) {
    try {
      return await WhatsappApiService.request("post", "/sessions", {
        data: { sessionId },
        timeout: MEDIA_TIMEOUT_MS,
      });
    } catch (error) {
      if (error.code === "SESSION_ALREADY_EXISTS") return { sessionId };
      throw error;
    }
  }

  /**
   * Status real da sessão. Devolve `null` quando a sessão não existe (404).
   * @param {string} sessionId
   * @returns {Promise<SessionStatusData|null>}
   */
  static async getStatus(sessionId) {
    try {
      return await WhatsappApiService.request(
        "get",
        `${WhatsappApiService.sessionPath(sessionId)}/status`,
      );
    } catch (error) {
      if (error.code === "SESSION_NOT_FOUND") return null;
      throw error;
    }
  }

  /**
   * Busca o QR Code. Logo após criar a sessão o QR ainda está sendo gerado
   * (409 QRCODE_NOT_AVAILABLE), então tenta de novo algumas vezes.
   * Devolve `null` se a sessão conectar no meio do caminho.
   * @param {string} sessionId
   * @param {{attempts?: number, intervalMs?: number}} [options]
   * @returns {Promise<{sessionId: string, qrCodeBase64: string, attempts: number}|null>}
   */
  static async getQrCode(sessionId, { attempts = 10, intervalMs = 2000 } = {}) {
    let lastError;
    for (let attempt = 0; attempt < attempts; attempt++) {
      try {
        return await WhatsappApiService.request(
          "get",
          `${WhatsappApiService.sessionPath(sessionId)}/qrcode`,
        );
      } catch (error) {
        if (error.code !== "QRCODE_NOT_AVAILABLE") throw error;
        lastError = error;

        const status = await WhatsappApiService.getStatus(sessionId);
        if (status?.status === "CONNECTED") return null;

        await sleep(intervalMs);
      }
    }
    throw lastError;
  }

  /**
   * Logout: fecha o navegador e apaga os tokens (exige novo QR depois).
   * @param {string} sessionId
   */
  static async deleteSession(sessionId) {
    return WhatsappApiService.request(
      "delete",
      WhatsappApiService.sessionPath(sessionId),
      { timeout: MEDIA_TIMEOUT_MS },
    );
  }

  /**
   * @param {string} sessionId
   * @param {{recipients: BulkRecipient[], message: string, delayMs?: number}} body
   * @returns {Promise<BulkJobCreated>}
   */
  static async sendBulkText(sessionId, { recipients, message, delayMs }) {
    return WhatsappApiService.request(
      "post",
      `${WhatsappApiService.sessionPath(sessionId)}/messages/text/bulk`,
      { data: { recipients, message, delayMs, webhookProgress: false } },
    );
  }

  /**
   * Exatamente um entre `mediaUrl` e `base64`.
   * @param {string} sessionId
   * @param {{recipients: BulkRecipient[], base64?: string, mediaUrl?: string, filename?: string, mimetype?: string, caption?: string, delayMs?: number}} body
   * @returns {Promise<BulkJobCreated>}
   */
  static async sendBulkMedia(sessionId, body) {
    return WhatsappApiService.request(
      "post",
      `${WhatsappApiService.sessionPath(sessionId)}/messages/media/bulk`,
      { data: { ...body, webhookProgress: false }, timeout: MEDIA_TIMEOUT_MS },
    );
  }

  /**
   * @param {string} sessionId
   * @param {string} jobId
   * @returns {Promise<BulkJobProgress>}
   */
  static async getBulkJob(sessionId, jobId) {
    return WhatsappApiService.request(
      "get",
      `${WhatsappApiService.sessionPath(sessionId)}/messages/bulk/${encodeURIComponent(jobId)}`,
    );
  }
}

export default WhatsappApiService;
