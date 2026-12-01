import MySQLDB from "../database/MySQLDB.js";

import WhatsappApiService, {
  SESSION_ID_RE,
  MAX_BULK_RECIPIENTS,
  MAX_BODY_BYTES,
} from "./WhatsappApiService.js";
import Utils from "../utils/Utils.js";
import Logger from "../utils/Logger.js";

/**
 * @typedef {import("./WhatsappApiService.js").BulkJobProgress} BulkJobProgress
 * @typedef {import("./WhatsappApiService.js").BulkRecipient} BulkRecipient
 *
 * @typedef {Object} SendFailure
 * @property {string} phone
 * @property {string|null} name
 * @property {string} reason
 * @property {string} message
 *
 * @typedef {Object} SendSummary
 * @property {number} total
 * @property {number} sent
 * @property {number} failed
 * @property {SendFailure[]} errors
 */

// Intervalo entre mensagens de um disparo (o servidor ainda soma jitter de +10% a +30%).
const BULK_TEXT_DELAY_MS = 1500;
const BULK_MEDIA_DELAY_MS = 2000;
const BULK_POLL_INTERVAL_MS = 2000;
const BULK_POLL_MAX_FAILURES = 5;
const FINAL_JOB_STATUSES = ["COMPLETED", "PARTIAL_ERROR", "FAILED"];
// Erros na criação do job que afetam só aquela etapa (ex.: uma foto grande demais).
const STEP_ONLY_ERRORS = ["PAYLOAD_TOO_LARGE", "VALIDATION_ERROR"];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Separa uma data URL em mimetype e extensão. */
const parseDataUrl = (dataUrl) => {
  const match = /^data:([\w.+-]+\/([\w.+-]+));base64,/.exec(dataUrl || "");
  if (!match) return { mimetype: "image/jpeg", extension: "jpg" };
  const extension = match[2] === "jpeg" ? "jpg" : match[2].split("+")[0];
  return { mimetype: match[1], extension };
};

const filtersToQuery = {
  id: {
    condition: `CONTATOS.CONTATO_ID`,
    operator: "IN",
    transform: (value) => (Array.isArray(value) ? value : [value]),
  },
  cellphoneNumber: { condition: `CONTATOS.CONTATO_NUMERO = ?` },
  name: {
    condition: `CONTATOS.CONTATO_NOME LIKE ?`,
    transform: (v) => `%${v}%`,
  },
  sellerId: { condition: `CONTATOS.VENDEDOR_ID = ?` },
  sellerName: { condition: `USUARIOS.NOME LIKE ?` },
};

const hasFilterValue = (value) => {
  if (Array.isArray(value)) {
    return value.length > 0;
  }

  return value !== null && value !== undefined && value !== "";
};

class WhatsappService {
  /**
   * Pega os contatos do banco de dados, filtrando por número de celular, nome do contato, id do vendedor ou nome do vendedor.
   * @param {Object<{id: Array<Number>, cellphoneNumber: string, name: string, sellerId: string, sellerName: string}>} filters
   * @param {Object} decodedToken
   * @returns
   */
  static async getContacts(filters) {
    try {
      // Detectar tipo de DB
      const params = [];
      const conditions = [];
      const queryConditions = Object.keys(filters);
      for (const key of queryConditions) {
        if (hasFilterValue(filters[key])) {
          const filterConfig = filtersToQuery[key];
          const filterValue = filterConfig.transform
            ? filterConfig.transform(filters[key])
            : filters[key];
          if (filterConfig.operator === "IN") {
            conditions.push(
              `${filterConfig.condition} IN (${filterValue.map(() => "?").join(", ")})`,
            );
            params.push(...filterValue);
            continue;
          }
          conditions.push(filterConfig.condition);
          params.push(filterValue);
        }
      }

      const query = `SELECT * FROM CONTATOS LEFT JOIN USUARIOS ON CONTATOS.VENDEDOR_ID = USUARIOS.ID_USUARIO${conditions.length > 0 ? ` WHERE 1=1 AND ${conditions.join(" AND ")}` : ""}`;

      const results = await MySQLDB.query(query, params);
      return {
        success: true,
        data: results,
      };
    } catch (error) {
      return {
        success: false,
        error: error.message,
        message: "An error occurred while fetching contacts.",
      };
    }
  }

  static async saveEditedContact(contactData) {
    const { id, name, number, cnpj } = contactData;
    try {
      if (!id) {
        return {
          success: false,
          error: "Contact ID is required.",
        };
      }

      console.log(contactData);

      if (!name || !number || !cnpj) {
        return {
          success: false,
          error: "Name, cellphone number and CNPJ are required.",
        };
      }

      const query = `UPDATE CONTATOS SET CONTATO_NOME = ?, CONTATO_NUMERO = ?, CONTATO_CNPJ = ? WHERE CONTATO_ID = ?`;
      const params = [name.toUpperCase(), number, cnpj, id];

      await MySQLDB.query(query, params);
      return {
        success: true,
        message: "Contact updated successfully.",
      };
    } catch (error) {
      return {
        success: false,
        error: error.message,
        message: "An error occurred while saving the contact.",
      };
    }
  }

  static async deleteContact(contactId) {
    try {
      if (!contactId) {
        return {
          success: false,
          error: "Contact ID is required.",
        };
      }

      const query = `DELETE FROM CONTATOS WHERE CONTATO_ID = ?`;
      const params = [contactId];

      await MySQLDB.query(query, params);
      return {
        success: true,
        message: "Contact deleted successfully.",
      };
    } catch (error) {
      return {
        success: false,
        error: error.message,
        message: "An error occurred while deleting the contact.",
      };
    }
  }

  static async addContact(contactData) {
    const { name, number, cnpj, sellerId } = contactData;
    try {
      const query = `INSERT INTO CONTATOS (CONTATO_NOME, CONTATO_NUMERO, CONTATO_CNPJ, VENDEDOR_ID, CONTATO_RECEBER_MENSAGENS) VALUES (?, ?, ?, ?, ?)`;
      const params = [name.toUpperCase(), number, cnpj, sellerId, 1];

      await MySQLDB.query(query, params);
      return {
        success: true,
        message: "Contact added successfully.",
      };
    } catch (error) {
      return {
        success: false,
        error: error.message,
        message: "An error occurred while adding the contact.",
      };
    }
  }

  /**
   * Busca a sessão do vendedor em KEYS_WHATSAPP. Lança erro se não houver registro
   * ou se o SESSION não for um sessionId aceito pela API.
   * @param {number} userId
   */
  static async getSession(userId) {
    const query = `SELECT SESSION, ULTIMA_MENSAGEM FROM KEYS_WHATSAPP WHERE VENDEDOR_ID = ?`;
    const results = await MySQLDB.query(query, [userId]);

    if (!results || results.length === 0) {
      throw new Error("Nenhuma sessão de WhatsApp cadastrada para este usuário.");
    }

    const session = results[0];
    if (!SESSION_ID_RE.test(String(session.SESSION ?? ""))) {
      throw new Error(
        "Sessão de WhatsApp cadastrada com identificador inválido (use 3 a 64 caracteres: letras, números, _ ou -).",
      );
    }

    return session;
  }

  /**
   * Monta os destinatários do disparo: normaliza os telefones, remove duplicados e
   * separa os números inválidos.
   * @param {Array<Object>} contacts  Linhas da tabela CONTATOS
   */
  static buildRecipients(contacts) {
    /** @type {BulkRecipient[]} */
    const recipients = [];
    /** @type {Map<string, string|null>} */
    const namesByPhone = new Map();
    /** @type {Array<{phone: string, name: string|null}>} */
    const invalid = [];

    for (const contact of contacts) {
      const name = contact.CONTATO_NOME ?? null;
      const phone = WhatsappApiService.normalizePhone(contact.CONTATO_NUMERO);

      if (!phone) {
        invalid.push({ phone: String(contact.CONTATO_NUMERO ?? ""), name });
        continue;
      }
      if (namesByPhone.has(phone)) continue;

      namesByPhone.set(phone, name);
      recipients.push({ phone });
    }

    return { recipients, namesByPhone, invalid };
  }

  /**
   * Cria um job de disparo e acompanha por polling até terminar.
   * @param {string} sessionId
   * @param {() => Promise<import("./WhatsappApiService.js").BulkJobCreated>} createJob
   * @param {(processed: number) => void} onJobProgress  Mensagens processadas (enviadas + falhas) neste job
   * @returns {Promise<BulkJobProgress>}
   */
  static async runBulkJob(sessionId, createJob, onJobProgress) {
    const created = await createJob();
    Logger.info(
      `Job ${created.jobId} criado (${created.totalRecipients} destinatários, ~${created.estimatedDurationSeconds}s)`,
      "sendBulk",
    );

    const deadline =
      Date.now() + (created.estimatedDurationSeconds * 2 + 300) * 1000;
    let pollFailures = 0;

    while (true) {
      await sleep(BULK_POLL_INTERVAL_MS);

      let job;
      try {
        job = await WhatsappApiService.getBulkJob(sessionId, created.jobId);
        pollFailures = 0;
      } catch (error) {
        if (error.code === "JOB_NOT_FOUND") throw error;
        pollFailures++;
        Logger.warn(
          `Falha ao consultar o job ${created.jobId} (${pollFailures}/${BULK_POLL_MAX_FAILURES}): ${error.message}`,
          "sendBulk",
        );
        if (pollFailures >= BULK_POLL_MAX_FAILURES) throw error;
        continue;
      }

      onJobProgress(job.sent + job.failed);

      if (FINAL_JOB_STATUSES.includes(job.status)) {
        Logger.info(
          `Job ${job.jobId} finalizado: ${job.status} (enviadas ${job.sent}, falhas ${job.failed})`,
          "sendBulk",
        );
        return job;
      }

      if (Date.now() > deadline) {
        throw new Error(
          `O disparo ${created.jobId} excedeu o tempo esperado e continua em andamento no servidor.`,
        );
      }
    }
  }

  /**
   * Dispara fotos (uma etapa por foto) e depois a mensagem de texto para os contatos,
   * usando os endpoints de envio em massa. Os jobs são criados um de cada vez, o que
   * mantém a ordem e respeita o limite de 10 jobs pendentes por sessão.
   * @param {{session: Object, contacts: Array<Object>, message?: string, photos?: string[], onProgress?: (progress: {total: number, sent: number, type: "photo"|"message"}) => void}} args
   * @returns {Promise<{success: boolean, data: SendSummary, error?: string, message?: string}>}
   */
  static async sendBulk({ session, contacts, message, photos = [], onProgress }) {
    const sessionId = session.SESSION;
    const { recipients, namesByPhone, invalid } =
      WhatsappService.buildRecipients(contacts);

    /** @type {Array<{type: "photo"|"message", photo?: string, index?: number}>} */
    const steps = [
      ...photos.map((photo, index) => ({ type: "photo", photo, index })),
      ...(message ? [{ type: "message" }] : []),
    ];

    const recipientsPerStep = recipients.length + invalid.length;
    /** @type {SendSummary} */
    const summary = {
      total: recipientsPerStep * steps.length,
      sent: 0,
      failed: 0,
      errors: [],
    };
    let processed = 0;

    const addFailure = (phone, reason, errorMessage) => {
      summary.failed++;
      summary.errors.push({
        phone,
        name: namesByPhone.get(phone) ?? null,
        reason,
        message: errorMessage,
      });
    };

    const emit = (type, current) =>
      onProgress?.({ type, total: summary.total, sent: current });

    Logger.info(
      `Disparo: ${recipients.length} destinatários válidos, ${invalid.length} inválidos, ${steps.length} etapas, sessão ${sessionId}`,
      "sendBulk",
    );

    for (const step of steps) {
      // Números inválidos falham em todas as etapas sem ir para a API.
      for (const contact of invalid) {
        summary.failed++;
        summary.errors.push({
          phone: contact.phone,
          name: contact.name,
          reason: "INVALID_PHONE_NUMBER",
          message: WhatsappApiService.getErrorMessage("INVALID_PHONE_NUMBER"),
        });
      }
      processed += invalid.length;
      emit(step.type, processed);

      if (recipients.length === 0) continue;

      let mediaFields = null;
      if (step.type === "photo") {
        // Base64 ocupa ~4/3 do arquivo; deixa folga para o resto do JSON.
        if (step.photo.length > MAX_BODY_BYTES - 64 * 1024) {
          for (const r of recipients) {
            addFailure(
              r.phone,
              "PAYLOAD_TOO_LARGE",
              `Foto ${step.index + 1}: ${WhatsappApiService.getErrorMessage("PAYLOAD_TOO_LARGE")}`,
            );
          }
          processed += recipients.length;
          emit(step.type, processed);
          continue;
        }
        const { mimetype, extension } = parseDataUrl(step.photo);
        mediaFields = {
          base64: step.photo,
          filename: `foto_${step.index + 1}.${extension}`,
          mimetype,
        };
      }

      for (let start = 0; start < recipients.length; start += MAX_BULK_RECIPIENTS) {
        const chunk = recipients.slice(start, start + MAX_BULK_RECIPIENTS);
        const createJob = () =>
          step.type === "photo"
            ? WhatsappApiService.sendBulkMedia(sessionId, {
                recipients: chunk,
                ...mediaFields,
                delayMs: BULK_MEDIA_DELAY_MS,
              })
            : WhatsappApiService.sendBulkText(sessionId, {
                recipients: chunk,
                message,
                delayMs: BULK_TEXT_DELAY_MS,
              });

        let job;
        try {
          job = await WhatsappService.runBulkJob(sessionId, createJob, (jobProcessed) =>
            emit(step.type, processed + jobProcessed),
          );
        } catch (error) {
          Logger.error("Falha no disparo em massa", "sendBulk", error.message);

          if (STEP_ONLY_ERRORS.includes(error.code)) {
            for (const r of chunk) addFailure(r.phone, error.code, error.message);
            processed += chunk.length;
            emit(step.type, processed);
            continue;
          }

          return {
            success: false,
            error: error.message,
            message: "O disparo foi interrompido.",
            data: summary,
          };
        }

        summary.sent += job.sent;
        for (const jobError of job.errors) {
          addFailure(
            jobError.phone,
            jobError.reason,
            WhatsappApiService.getErrorMessage(jobError.reason, jobError.message),
          );
        }
        processed += chunk.length;
        emit(step.type, processed);

        // A sessão caiu durante o job: o servidor marca o restante como SESSION_NOT_CONNECTED.
        if (job.errors.some((e) => e.reason === "SESSION_NOT_CONNECTED")) {
          return {
            success: false,
            error: WhatsappApiService.getErrorMessage("SESSION_NOT_CONNECTED"),
            message: "O disparo foi interrompido.",
            data: summary,
          };
        }
      }
    }

    Logger.success(
      `Disparo concluído: ${summary.sent} enviadas, ${summary.failed} falhas de ${summary.total}`,
      "sendBulk",
    );
    return { success: true, data: summary };
  }

  static async checkLastMessageTime(session) {
    try {
      const today = new Date();
      // dimimuindo 3horas para ajustar ao horário de Brasília, pois o servidor de tempo retorna no horário UTC
      const lastMessageTime = new Date(session.ULTIMA_MENSAGEM);

      if (lastMessageTime) {
        const difInSeconds = Utils.getDifferenceInSeconds(
          today,
          lastMessageTime,
        );

        return 5 * 60 - difInSeconds; // Subtrai 5 minutos (300 segundos) do tempo restante para garantir que o timer seja reiniciado um pouco antes do bloqueio ocorrer
      }
    } catch (error) {
      console.log(error);

      return null;
    }
  }

  static async updateLastMessageTime(userId) {
    try {
      if (!userId) {
        return {
          success: false,
          error: "User ID is required.",
        };
      }
      const query = `UPDATE KEYS_WHATSAPP SET ULTIMA_MENSAGEM = ? WHERE VENDEDOR_ID = ?`;
      const params = [await Utils.getCurrentDateFromServer(), userId];

      await MySQLDB.query(query, params);
      return {
        success: true,
        message: "Last message time updated successfully.",
      };
    } catch (error) {
      return {
        success: false,
        error: error.message,
        message: "An error occurred while updating the last message time.",
      };
    }
  }
}

export default WhatsappService;
