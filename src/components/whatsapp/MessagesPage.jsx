import { Component } from "react";

// Components
// inputs
import InputPhoto from "../inputs/InputPhoto";
import TextArea from "../inputs/TextArea";

// buttons
import Button from "../buttons/Button";

// table
import Table from "../table/Table";

// options
import tableOptions from "../../assets/json/table_options/messagesOptions.json";

// misc
import ProgressBar from "../misc/ProgressBar";

// styles
import "../../styles/pages/messagespage.css";

/** @param {number} seconds */
const formatTime = (seconds) => {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
};

/** @param {number} n @param {string} one @param {string} many */
const plural = (n, one, many) => (n === 1 ? one : many);

class MessagePage extends Component {
  // Frase que descreve o que vai sair no disparo
  describeSend(photosCount, hasText, contactsCount) {
    if (contactsCount === 0) return "Selecione os contatos na lista ao lado.";
    if (photosCount === 0 && !hasText)
      return "Escreva a mensagem ou adicione fotos.";

    const parts = [];
    if (photosCount > 0)
      parts.push(`${photosCount} ${plural(photosCount, "foto", "fotos")}`);
    if (hasText) parts.push(photosCount > 0 ? "o texto" : "O texto");

    return `${parts.join(" e ")} para ${contactsCount} ${plural(
      contactsCount,
      "contato",
      "contatos",
    )}.`;
  }

  render() {
    const {
      photos = [],
      onChangePhotos = () => {},
      message = "",
      onChangeMessage = () => {},
      contactsData = [],
      contactsSelected = [],
      onSelectionChange = () => {},
      onSendMessages = () => {},
      sending = false,
      progress = { total: 0, current: 0 },
      locked = false,
      timer = 0,
    } = this.props;

    const contactsCount = contactsSelected.length;
    const hasText = message.trim().length > 0;
    const canSend =
      contactsCount > 0 &&
      (photos.length > 0 || hasText) &&
      !sending &&
      !locked;

    let buttonText = "Enviar";
    if (locked) buttonText = `Liberado em ${formatTime(timer)}`;
    else if (contactsCount > 0)
      buttonText = `Enviar para ${contactsCount} ${plural(
        contactsCount,
        "contato",
        "contatos",
      )}`;

    return (
      <div className="wpp-messages">
        <section className="wpp-panel wpp-composer">
          <header className="wpp-panel-head">
            <h3>Fotos</h3>
            <span className="wpp-muted">
              {photos.length > 0
                ? "Saem antes do texto, nesta ordem. Use as setas para reordenar."
                : "Opcional"}
            </span>
          </header>
          <InputPhoto
            photos={photos}
            onChange={(photos) => onChangePhotos(photos)}
            emptyHint="Arraste as fotos para cá ou clique para escolher"
          />

          <header className="wpp-panel-head">
            <h3>Texto</h3>
            <span className="wpp-muted">
              Para emojis, use a tecla Windows + .
            </span>
          </header>
          <div className="wpp-message-field">
            <TextArea
              value={message}
              onChange={(message) => onChangeMessage(message)}
              placeholder="Escreva a mensagem que os contatos vão receber"
            />
          </div>

          <footer className={`wpp-sendbar ${sending ? "is-sending" : ""}`}>
            {sending ? (
              <div className="wpp-sendbar-progress" aria-live="polite">
                <span className="wpp-sendbar-label">
                  {progress.total > 0
                    ? "Enviando mensagens"
                    : "Preparando o envio"}
                </span>
                <ProgressBar
                  total={progress.total}
                  current={progress.current}
                />
              </div>
            ) : (
              <>
                <div className="wpp-sendbar-summary">
                  <span className="wpp-sendbar-count" aria-hidden="true">
                    {contactsCount}
                  </span>
                  <p>
                    {locked
                      ? "Aguarde o intervalo de 5 minutos entre disparos."
                      : this.describeSend(photos.length, hasText, contactsCount)}
                  </p>
                </div>
                <Button
                  text={buttonText}
                  icon={locked ? "fa-solid fa-clock" : "fa-solid fa-paper-plane"}
                  className="wpp-btn-send"
                  onClick={() => onSendMessages()}
                  disabled={!canSend}
                />
              </>
            )}
          </footer>
        </section>

        <section className="wpp-panel wpp-recipients">
          <header className="wpp-panel-head">
            <h3>Destinatários</h3>
            <span className="wpp-muted">
              {contactsData.length > 0
                ? `${contactsCount} de ${contactsData.length} ${plural(
                    contactsData.length,
                    "selecionado",
                    "selecionados",
                  )}`
                : ""}
            </span>
          </header>
          <div className="wpp-recipients-table">
            <Table
              options={tableOptions}
              datas={contactsData}
              onSelectionChange={(data) => onSelectionChange(data)}
              selectedItems={contactsSelected}
              noDataMessage="Use os filtros ao lado e clique em buscar para listar os contatos."
            />
          </div>
        </section>
      </div>
    );
  }
}

export default MessagePage;
