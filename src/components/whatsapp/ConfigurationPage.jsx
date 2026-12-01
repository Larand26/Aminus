import { Component } from "react";

// Components
// buttons
import Button from "../buttons/Button";

// styles
import "../../styles/pages/configurationpage.css";

/**
 * Etapa da conexão, derivada do status da WhatsApp Engine API.
 * @typedef {"off" | "starting" | "pairing" | "connected"} Stage
 */

/** @type {Record<Stage, {title: string, text: string}>} */
const STAGE_INFO = {
  off: {
    title: "Desligado",
    text: "A sessão não está iniciada. Inicie para gerar o QR Code de pareamento.",
  },
  starting: {
    title: "Iniciando",
    text: "O serviço está subindo. Em instantes o QR Code fica disponível.",
  },
  pairing: {
    title: "Aguardando celular",
    text: "A sessão está aberta, mas nenhum celular foi pareado ainda.",
  },
  connected: {
    title: "Conectado",
    text: "O celular está pareado e os disparos já podem ser feitos.",
  },
};

const STEPS = [
  { title: "Iniciar a sessão", text: "Liga o serviço do seu número." },
  {
    title: "Ler o QR Code",
    text: "No celular, abra o WhatsApp › Aparelhos conectados › Conectar aparelho.",
  },
  { title: "Pronto para enviar", text: "As mensagens saem pelo seu número." },
];

/** @param {{status?: string|null, isConnected?: boolean}} session @returns {Stage} */
const getStage = (session) => {
  const status = session?.status;
  if (session?.isConnected || status === "CONNECTED") return "connected";
  if (!status || status === "DESTROYED") return "off";
  if (status === "INITIALIZING") return "starting";
  return "pairing";
};

const STAGE_STEP = { off: 0, starting: 0, pairing: 1, connected: 3 };

class ConfigurationPage extends Component {
  handleLogout = () => {
    const ok = window.confirm(
      "Desconectar o celular? Para voltar a enviar será preciso ler um novo QR Code.",
    );
    if (ok) this.props.sessionActions.logout();
  };

  renderQrArea(stage, qrCode) {
    if (stage === "connected") {
      return (
        <div className="wpp-qr-state is-connected">
          <i className="fa-solid fa-circle-check"></i>
          <p>Celular pareado</p>
        </div>
      );
    }
    if (qrCode) {
      return <img src={qrCode} alt="QR Code para parear o celular" />;
    }
    return (
      <div className="wpp-qr-state">
        <i className="fa-solid fa-qrcode"></i>
        <p>O QR Code aparece aqui depois que a sessão for iniciada.</p>
      </div>
    );
  }

  render() {
    const { session, sessionActions, qrCode } = this.props;
    const stage = getStage(session);
    const info = STAGE_INFO[stage];
    const currentStep = STAGE_STEP[stage];

    return (
      <div className="wpp-config">
        <section className="wpp-config-status">
          <div className={`wpp-status is-${stage}`}>
            <span className="wpp-status-dot" aria-hidden="true"></span>
            <div>
              <h2>{info.title}</h2>
              <p>{info.text}</p>
            </div>
          </div>

          <ol className="wpp-steps">
            {STEPS.map((step, index) => {
              const state =
                index < currentStep
                  ? "done"
                  : index === currentStep
                    ? "current"
                    : "todo";
              return (
                <li key={step.title} className={`is-${state}`}>
                  <span className="wpp-step-number">
                    {state === "done" ? (
                      <i className="fa-solid fa-check"></i>
                    ) : (
                      index + 1
                    )}
                  </span>
                  <div>
                    <strong>{step.title}</strong>
                    <p>{step.text}</p>
                  </div>
                </li>
              );
            })}
          </ol>

          <div className="wpp-config-actions">
            {stage === "off" && (
              <Button
                text="Iniciar sessão"
                icon="fa-solid fa-power-off"
                className="wpp-btn wpp-btn-primary"
                onClick={() => sessionActions.startSession()}
              />
            )}
            {(stage === "starting" || stage === "pairing") && (
              <Button
                text={qrCode ? "Gerar novo QR Code" : "Gerar QR Code"}
                icon="fa-solid fa-qrcode"
                className="wpp-btn wpp-btn-primary"
                onClick={() => sessionActions.generateQRCode()}
              />
            )}
            {stage !== "off" && (
              <Button
                text="Desconectar celular"
                icon="fa-solid fa-right-from-bracket"
                className="wpp-btn wpp-btn-danger"
                onClick={this.handleLogout}
              />
            )}
          </div>
        </section>

        <section className="wpp-config-qr">
          <div className={`wpp-qr-frame ${qrCode ? "has-code" : ""}`}>
            {this.renderQrArea(stage, qrCode)}
          </div>
        </section>
      </div>
    );
  }
}

export default ConfigurationPage;
