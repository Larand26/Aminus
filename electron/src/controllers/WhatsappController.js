import WhatsappService from "../services/WhatsappService.js";
import WhatsappApiService from "../services/WhatsappApiService.js";

class WhatsappController {
  static async verifyContactOwnership(contactId, decodedToken) {
    const contactResult = await WhatsappController.getContacts({
      id: contactId,
    });

    if (
      !contactResult.success ||
      !contactResult.data ||
      contactResult.data.length === 0
    ) {
      return false;
    }

    const contact = contactResult.data[0];

    return contact.VENDEDOR_ID === decodedToken.id || decodedToken.role === 1;
  }

  static async getContacts(filters, decodedToken) {
    try {
      if (decodedToken.role !== 1) {
        filters = {
          ...filters,
          sellerId: decodedToken.id,
        };
      }
      return await WhatsappService.getContacts(filters);
    } catch (error) {
      return {
        success: false,
        error: error.message,
        message: "An error occurred while fetching contacts.",
      };
    }
  }

  static async saveEditedContact(contactData, decodedToken) {
    try {
      const { id, name, number, cnpj } = contactData;

      if (!name || !number || !cnpj) {
        return {
          success: false,
          error: "Invalid contact data.",
        };
      }

      const isOwner = await this.verifyContactOwnership(id, decodedToken);
      if (!isOwner) {
        return {
          success: false,
          error: "You do not have permission to edit this contact.",
        };
      }

      // Verifica se o número tem algo diferente do número atual
      if (
        contact.CONTATO_NUMERO == number &&
        contact.CONTATO_NOME === name &&
        contact.CONTATO_CNPJ === cnpj
      ) {
        if (numberExists) {
          return {
            success: true,
            error: "Contact data is identical to the existing one.",
          };
        }
      }

      // Atualizar contato no banco de dados
      return await WhatsappService.saveEditedContact(contactData);
    } catch (error) {
      return {
        success: false,
        error: error.message,
        message: "An error occurred while saving the contact.",
      };
    }
  }

  static async deleteContact(contactId, decodedToken) {
    try {
      if (!contactId) {
        return {
          success: false,
          error: "Invalid contact ID.",
        };
      }

      const isOwner = await this.verifyContactOwnership(
        contactId,
        decodedToken,
      );
      if (!isOwner) {
        return {
          success: false,
          error: "You do not have permission to delete this contact.",
        };
      }

      // Excluir contato do banco de dados
      return await WhatsappService.deleteContact(contactId);
    } catch (error) {
      return {
        success: false,
        error: error.message,
        message: "An error occurred while deleting the contact.",
      };
    }
  }

  static async addContact(contactData, decodedToken) {
    try {
      const { name, number, cnpj } = contactData;
      if (!name || !number || !cnpj) {
        return {
          success: false,
          error: "Invalid contact data.",
        };
      }

      // Verificar se o número já existe para evitar duplicidade
      const existingContacts = await WhatsappController.getContacts({
        CONTATO_NUMERO: number,
      });

      if (existingContacts.success && existingContacts.data.length > 0) {
        return {
          success: false,
          error: "A contact with this number already exists.",
        };
      }
      console.log(decodedToken);

      // Criar novo contato no banco de dados
      return await WhatsappService.addContact({
        name,
        number,
        cnpj,
        sellerId: decodedToken.id,
      });
    } catch (error) {
      return {
        success: false,
        error: error.message,
        message: "An error occurred while adding the contact.",
      };
    }
  }

  /**
   * Converte o status da API nas flags usadas pela tela.
   * - isOpen: a sessão existe e o navegador está ativo (iniciando, aguardando QR ou conectada).
   * - isConnected: pareada com o celular.
   * @param {import("../services/WhatsappApiService.js").SessionStatusData|null} statusData
   */
  static sessionFlags(statusData) {
    const status = statusData?.status ?? null;
    return {
      status,
      isOpen: ["INITIALIZING", "QRCODE", "CONNECTED"].includes(status),
      isConnected: status === "CONNECTED",
    };
  }

  static async startSession(decodedToken) {
    try {
      const session = await WhatsappService.getSession(decodedToken.id);
      const sessionId = session.SESSION;

      const currentStatus = await WhatsappApiService.getStatus(sessionId);
      if (currentStatus?.status === "CONNECTED") {
        return {
          success: true,
          message: "Session is already connected.",
          data: WhatsappController.sessionFlags(currentStatus),
        };
      }

      // Cria a sessão, ou reinicia uma parada; se já estiver rodando, segue para o QR.
      await WhatsappApiService.createSession(sessionId);

      const qrResult = await WhatsappApiService.getQrCode(sessionId);
      const statusData = await WhatsappApiService.getStatus(sessionId);

      let qrcode = qrResult?.qrCodeBase64 || null;
      if (qrcode && !qrcode.startsWith("data:")) {
        qrcode = `data:image/png;base64,${qrcode}`;
      }

      return {
        success: true,
        data: {
          ...WhatsappController.sessionFlags(statusData),
          qrcode,
        },
      };
    } catch (error) {
      return {
        success: false,
        error: error.message,
        code: error.code,
        message: "An error occurred while starting the session.",
      };
    }
  }

  static async closeSession(decodedToken) {
    try {
      const session = await WhatsappService.getSession(decodedToken.id);
      // Logout: encerra o navegador e apaga o pareamento no servidor.
      await WhatsappApiService.deleteSession(session.SESSION);

      return {
        success: true,
        data: { status: null, isOpen: false, isConnected: false },
        message: "Session closed successfully.",
      };
    } catch (error) {
      // Sessão que já não existe no servidor equivale a fechada.
      if (error.code === "SESSION_NOT_FOUND") {
        return {
          success: true,
          data: { status: null, isOpen: false, isConnected: false },
          message: "Session already closed.",
        };
      }
      return {
        success: false,
        error: error.message,
        code: error.code,
        message: "An error occurred while closing the session.",
      };
    }
  }

  static async sendMessages(
    contacts,
    message,
    photos,
    decodedToken,
    onProgressUpdate,
  ) {
    try {
      if (!message && (!photos || photos.length === 0)) {
        return {
          success: false,
          error: "Nenhuma mensagem ou foto para enviar.",
          message: "Please provide a message or photos to send.",
        };
      }

      const session = await WhatsappService.getSession(decodedToken.id);

      // Pega os contatos do banco de dados para garantir que pertencem ao vendedor
      // (getContacts força sellerId = decodedToken.id para quem não é admin).
      const contactIds = [
        ...new Set((contacts || []).map((c) => c.CONTATO_ID)),
      ];
      const contactsResult = await WhatsappController.getContacts(
        { id: contactIds },
        decodedToken,
      );

      // Rejeita se algum contato pedido não pertence ao vendedor (ou não existe mais).
      if (
        contactsResult.success &&
        contactsResult.data &&
        contactsResult.data.length !== contactIds.length
      ) {
        return {
          success: false,
          error:
            "Há contatos selecionados que não existem ou não pertencem a você.",
          message: "Failed to fetch contacts.",
        };
      }

      if (
        !contactsResult.success ||
        !contactsResult.data ||
        contactsResult.data.length === 0
      ) {
        return {
          success: false,
          error: contactsResult.error || "Nenhum contato válido selecionado.",
          message: "Failed to fetch contacts.",
        };
      }

      // Verifica a conexão antes de criar os disparos
      const statusData = await WhatsappApiService.getStatus(session.SESSION);
      if (statusData?.status !== "CONNECTED") {
        return {
          success: false,
          error: WhatsappApiService.getErrorMessage("SESSION_NOT_CONNECTED"),
          message: "Please connect the session before sending messages.",
        };
      }

      // Verifica se a ultima mensagem foi enviada há mais de 5 minutos para evitar spam
      const timeRemaining = await WhatsappService.checkLastMessageTime(session);

      if (timeRemaining > 0 && decodedToken.role !== 1) {
        return {
          success: false,
          error: `Aguarde ${timeRemaining} segundos antes de enviar mais mensagens.`,
          message: "Please wait before sending more messages.",
        };
      }

      const result = await WhatsappService.sendBulk({
        session,
        contacts: contactsResult.data,
        message,
        photos: photos || [],
        onProgress: ({ type, total, sent }) =>
          onProgressUpdate({ type, progress: { total, sent } }),
      });

      // Atualiza a data da última mensagem enviada para evitar spam
      if (result.data?.sent > 0) {
        await WhatsappService.updateLastMessageTime(decodedToken.id);
      }

      if (!result.success) {
        return {
          success: false,
          error: result.error,
          message: result.message || "Failed to send messages.",
          data: result.data,
        };
      }

      return {
        success: true,
        message: "Messages sent successfully.",
        data: result.data,
      };
    } catch (error) {
      return {
        success: false,
        error: error.message,
        code: error.code,
        message: "An error occurred while sending messages.",
      };
    }
  }

  static async checkSession(decodedToken) {
    try {
      const session = await WhatsappService.getSession(decodedToken.id);
      const statusData = await WhatsappApiService.getStatus(session.SESSION);
      const timeRemaining = await WhatsappService.checkLastMessageTime(session);

      return {
        success: true,
        data: {
          ...WhatsappController.sessionFlags(statusData),
          timeRemaining,
        },
        message: "Session found.",
      };
    } catch (error) {
      return {
        success: false,
        error: error.message,
        code: error.code,
        message: "An error occurred while checking the session.",
      };
    }
  }
}

export default WhatsappController;
