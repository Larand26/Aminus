import loadEnv from "./loadEnv.js";

loadEnv();

/**
 * Configuração do cliente da WhatsApp Engine API (wpp-server).
 * `WHATSAPP_API_URL` já inclui o prefixo `/api/v1`.
 */
class WhatsappApiConfig {
  constructor() {
    this.baseUrl = (
      process.env.WHATSAPP_API_URL || "http://localhost:3007/api/v1"
    ).replace(/\/+$/, "");
    this.apiKey = process.env.WHATSAPP_API_KEY || "";
  }

  buildHeaders() {
    return {
      "Content-Type": "application/json",
      Authorization: `Bearer ${this.apiKey}`,
    };
  }
}

export default new WhatsappApiConfig();
