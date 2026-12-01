import { Component } from "react";

// Components
// misc
import NavBar from "../components/misc/NavBar";
import SideBar from "../components/misc/SideBar";
import Content from "../components/misc/Content";
import Toast from "../components/misc/Toast";

// inputs
import InputText from "../components/inputs/InputText";
import Select from "../components/inputs/Select";

// options
import sellersOptions from "../assets/json/options/selerAminusOptions";

// scripts
import WhatsappUtil from "../utils/Whatsapp.js";

// pages
import MessagesPage from "../components/whatsapp/MessagesPage";
import ContactsPage from "../components/whatsapp/ContactsPage";
import ConfigurationPage from "../components/whatsapp/ConfigurationPage";

class Whatsapp extends Component {
  constructor(props) {
    super(props);
    this.state = {
      page: "messages",

      timer: 0, // 5 minutos em segundos

      loadingGetContacts: false,

      token: localStorage.getItem("token") || null,
      user: JSON.parse(localStorage.getItem("user")) || null,

      cellphoneNumber: "",
      name: "",
      sellerId: "",
      sellerName: "",

      photos: [],
      message: "",
      contactsData: [],
      contactsSelected: [],
      sending: false,

      session: { status: null, isOpen: false, isConnected: false },
      qrCode: null,

      toastInfo: null,

      progress: { total: 0, current: 0 },
    };
  }

  // Abas da tela; a aba atual recebe a classe "active"
  getPageOptions = () =>
    [
      { id: "messages", name: "Mensagens", icon: "fa-brands fa-whatsapp" },
      { id: "contacts", name: "Contatos", icon: "fa fa-phone-flip" },
      { id: "configurations", name: "Conexão", icon: "fa-solid fa-gear" },
    ].map((page) => ({
      ...page,
      className: this.state.page === page.id ? "active" : "",
      onClick: () => this.setState({ page: page.id }),
    }));

  handleGetContacts = async () => {
    const filters = {
      cellphoneNumber: this.state.cellphoneNumber,
      name: this.state.name,
      sellerId: this.state.sellerId,
      sellerName: this.state.sellerName,
    };

    this.setState({ loadingGetContacts: true });

    const response = await WhatsappUtil.getContacts({
      token: this.state.token,
      filters: filters,
    });

    this.setState({ loadingGetContacts: false });

    if (!response.success) {
      this.setState({
        toastInfo: {
          key: Date.now(),
          message: response.error || "Erro ao buscar contatos.",
          type: "falha",
        },
      });
      return;
    }

    if (response.success && response.data) {
      this.setState({ contactsData: response.data });
    }
  };

  // Salva alterações de contato editado
  handleSaveEditedContact = async (contactData) => {
    const response = await WhatsappUtil.saveEditedContact({
      token: this.state.token,
      contactData,
    });

    if (!response.success) {
      this.setState({
        toastInfo: {
          key: Date.now(),
          message: response.error || "Erro ao salvar contato.",
          type: "falha",
        },
      });
      return;
    }

    this.setState({
      toastInfo: {
        key: Date.now(),
        message: "Contato salvo com sucesso.",
        type: "sucesso",
      },
    });

    // Recarregar contatos para atualizar dados na tabela
    this.handleGetContacts();
  };

  // Exclui contato selecionado
  handleDeleteContact = async (contactData) => {
    // Implementar lógica de exclusão de contato aqui
    const response = await WhatsappUtil.deleteContact({
      token: this.state.token,
      contactId: contactData.CONTATO_ID,
    });

    if (!response.success) {
      this.setState({
        toastInfo: {
          key: Date.now(),
          message: response.error || "Erro ao excluir contato.",
          type: "falha",
        },
      });
      return;
    }

    this.setState({
      toastInfo: {
        key: Date.now(),
        message: "Contato excluído com sucesso.",
        type: "sucesso",
      },
    });
    // Após exclusão, recarregar contatos para atualizar tabela
    this.handleGetContacts();
  };

  // Cria um novo contato com os dados preenchidos nos inputs
  handleAddContact = async (contactData) => {
    const response = await WhatsappUtil.addContact({
      token: this.state.token,
      contactData,
    });

    if (!response.success) {
      this.setState({
        toastInfo: {
          key: Date.now(),
          message: response.error || "Erro ao adicionar contato.",
          type: "falha",
        },
      });
      return;
    }

    this.setState({
      toastInfo: {
        key: Date.now(),
        message: "Contato adicionado com sucesso.",
        type: "sucesso",
      },
    });

    // Recarregar contatos para mostrar novo contato na tabela
    this.handleGetContacts();
  };

  // Altera itens selecionados na tabela
  handleSelectionChange = (items) => {
    if (Array.isArray(items)) {
      this.setState({ contactsSelected: items });
    } else {
      this.setState((prevState) => ({
        contactsSelected: prevState.contactsSelected.includes(items)
          ? prevState.contactsSelected.filter((item) => item !== items)
          : [...prevState.contactsSelected, items],
      }));
    }
  };

  // Inicia a sessão do Whatsapp
  handleStartSession = async () => {
    const response = await WhatsappUtil.startSession({
      token: this.state.token,
    });

    if (!response.success) {
      this.setState({
        toastInfo: {
          key: Date.now(),
          message: response.error || "Erro ao iniciar sessão.",
          type: "falha",
        },
      });
      return;
    }

    this.setState({
      toastInfo: {
        key: Date.now(),
        message: "Sessão iniciada com sucesso.",
        type: "sucesso",
      },
      session: {
        status: response?.data?.status || null,
        isOpen: response?.data?.isOpen || false,
        isConnected: response?.data?.isConnected || false,
      },
      qrCode: response?.data?.isConnected
        ? null
        : response?.data?.qrcode || null,
    });
  };

  handleCheckSession = async () => {
    if (!this.state.token) {
      return;
    }

    const response = await WhatsappUtil.checkSession({
      token: this.state.token,
    });

    if (!response.success) {
      return;
    }

    const timeRemaining = Number(response?.data?.timeRemaining);
    const normalizedTimeRemaining = Number.isFinite(timeRemaining)
      ? Math.max(0, timeRemaining)
      : 0;
    const timer =
      normalizedTimeRemaining > 0 && normalizedTimeRemaining < 5 * 60
        ? normalizedTimeRemaining
        : 0;

    this.setState({
      session: {
        status: response?.data?.status || null,
        isOpen: response?.data?.isOpen || false,
        isConnected: response?.data?.isConnected || false,
      },
      timer,
    });

    this.startTimer(timer);
  };

  // Encerra a sessão do Whatsapp
  handleCloseSession = async () => {
    const response = await WhatsappUtil.closeSession({
      token: this.state.token,
    });

    if (!response.success) {
      this.setState({
        toastInfo: {
          key: Date.now(),
          message: response.error || "Erro ao fechar sessão.",
          type: "falha",
        },
      });
      return;
    }

    this.setState({
      toastInfo: {
        key: Date.now(),
        message: "Sessão fechada com sucesso.",
        type: "sucesso",
      },
      session: { status: null, isOpen: false, isConnected: false },
      qrCode: null,
    });
  };

  // Reduz o timer em 1 segundo a cada segundo
  startTimer = (duration) => {
    clearInterval(this.timerInterval);

    const normalizedDuration = Math.max(0, Number(duration) || 0);

    if (normalizedDuration === 0) {
      this.setState({ timer: 0 });
      return;
    }

    this.setState({ timer: normalizedDuration });
    this.timerInterval = setInterval(() => {
      this.setState((prevState) => {
        if (prevState.timer > 0) {
          return { timer: prevState.timer - 1 };
        }
        clearInterval(this.timerInterval);
        return { timer: 0 };
      });
    }, 1000);
  };

  // Envia mensagens para os contatos selecionados
  handleSendMessages = async () => {
    this.setState({ sending: true });

    const response = await WhatsappUtil.sendMessages({
      token: this.state.token,
      contacts: this.state.contactsSelected,
      message: this.state.message,
      photos: this.state.photos,
    });

    this.setState({
      sending: false,
      message: "",
      photos: [],
      contactsSelected: [],
    });

    const summary = response?.data;
    if (summary?.errors?.length) {
      console.warn("Falhas no disparo:", summary.errors);
    }
    // Algo saiu: inicia o bloqueio de 5 minutos, mesmo que o disparo tenha sido interrompido.
    if (summary?.sent > 0) {
      this.startTimer(5 * 60);
    }

    if (!response.success) {
      const partial =
        summary?.sent > 0 ? ` (${summary.sent} enviadas antes da falha)` : "";
      this.setState({
        toastInfo: {
          key: Date.now(),
          message: (response.error || "Erro ao enviar mensagens.") + partial,
          type: "falha",
        },
        progress: { total: 0, current: 0 },
      });
      return;
    }

    const failed = summary?.failed || 0;
    this.setState({
      toastInfo: {
        key: Date.now(),
        message:
          failed > 0
            ? `${summary.sent} enviadas, ${failed} falharam (número inválido ou sem WhatsApp).`
            : "Mensagens enviadas com sucesso.",
        type: failed > 0 ? "aviso" : "sucesso",
      },
      progress: { total: 0, current: 0 },
    });
  };

  componentDidMount() {
    this.unsubscribeProgress = WhatsappUtil.onProgressUpdate((payload) => {
      const total = payload?.progress?.total || 0;
      const current = payload?.progress?.sent || 0;
      this.setState({ progress: { total, current } });
    });
    this.handleCheckSession();
  }

  componentWillUnmount() {
    clearInterval(this.timerInterval);
    if (this.unsubscribeProgress) this.unsubscribeProgress();
  }

  render() {
    return (
      <>
        {this.state.toastInfo && (
          <Toast
            key={this.state.toastInfo.key}
            message={this.state.toastInfo.message}
            type={this.state.toastInfo.type}
          />
        )}
        <NavBar />
        <div className="main-container">
          <SideBar onSearch={this.handleGetContacts}>
            <InputText
              label="Telefone"
              value={this.state.cellphoneNumber}
              onChange={(value) => this.setState({ cellphoneNumber: value })}
            />
            <InputText
              label="Nome do Contato"
              value={this.state.name}
              onChange={(value) => this.setState({ name: value })}
            />
            {this.state.user.roleId !== 2 && (
              <Select
                label="Vendedor"
                options={sellersOptions}
                value={this.state.sellerId}
                onChange={(value) => this.setState({ sellerId: value })}
              />
            )}
          </SideBar>
          <Content
            title="Whatsapp"
            pages={this.getPageOptions()}
            timer={this.state.timer}
          >
            {this.state.page === "messages" && (
              <MessagesPage
                photos={this.state.photos}
                onChangePhotos={(photos) => this.setState({ photos })}
                message={this.state.message}
                onChangeMessage={(message) => this.setState({ message })}
                contactsData={this.state.contactsData}
                contactsSelected={this.state.contactsSelected}
                onSelectionChange={(data) => this.handleSelectionChange(data)}
                onSendMessages={this.handleSendMessages}
                sending={this.state.sending}
                progress={this.state.progress}
                timer={this.state.timer}
                // O backend bloqueia novos disparos por 5 min, exceto para admin
                locked={this.state.timer > 0 && this.state.user?.roleId !== 1}
              />
            )}
            {this.state.page === "contacts" && (
              <ContactsPage
                contactsData={this.state.contactsData}
                onSave={(contactData) =>
                  this.handleSaveEditedContact(contactData)
                }
                loading={this.state.loadingGetContacts}
                onDelete={(contactId) => this.handleDeleteContact(contactId)}
                onAdd={(contactData) => this.handleAddContact(contactData)}
              />
            )}
            {this.state.page === "configurations" && (
              <ConfigurationPage
                session={this.state.session}
                qrCode={this.state.qrCode}
                sessionActions={{
                  startSession: this.handleStartSession,
                  generateQRCode: this.handleStartSession,
                  logout: this.handleCloseSession,
                }}
              />
            )}
          </Content>
        </div>
      </>
    );
  }
}

export default Whatsapp;
