import { Component } from "react";

import PopUp from "./PopUp";
import Loading from "../misc/Loading";
import Button from "../buttons/Button";
import InputCheckBox from "../inputs/InputCheckBox";

import "../../styles/components/popups/popup-manufacturer-lookup.css";

const PACKING_LABELS = { f: "Favo", c: "Cartucho" };

/**
 * Cores já com foto no catálogo e cores incompletas (sem código ou sem nome) começam desmarcadas.
 * @param {import("../../utils/Photo").LookupColor} color
 */
const isSelectedByDefault = (color) =>
  !color.catalogProduct && Boolean(color.colorCode && color.colorName);

/**
 * Assistente de cadastro de fotos: mostra as cores da referência registradas no ERP e
 * deixa escolher quais entram no formulário. Remonte com uma `key` nova a cada busca.
 */
class PopUpManufacturerLookup extends Component {
  constructor(props) {
    super(props);
    const { result } = props;
    this.state = {
      selectedKeys: (result?.colors || [])
        .filter(isSelectedByDefault)
        .map((color) => color.key),
      fillDescription: Boolean(this.getDescription()),
      fillResalePrice: result?.catalogInfo?.resale_price != null,
      fillPacking: Boolean(result?.catalogInfo?.packing),
    };
  }

  /** Nome do produto no ERP, sem a cor, com o código de fabricante. */
  getDescription() {
    return this.props.result?.erpDescription || "";
  }

  toggleColor = (key) => {
    this.setState(({ selectedKeys }) => ({
      selectedKeys: selectedKeys.includes(key)
        ? selectedKeys.filter((k) => k !== key)
        : [...selectedKeys, key],
    }));
  };

  toggleAll = () => {
    const colors = this.props.result?.colors || [];
    this.setState(({ selectedKeys }) => ({
      selectedKeys:
        selectedKeys.length === colors.length
          ? []
          : colors.map((color) => color.key),
    }));
  };

  apply = () => {
    const { result, onApply } = this.props;
    const { selectedKeys, fillDescription, fillResalePrice, fillPacking } =
      this.state;
    const info = result.catalogInfo;

    onApply({
      colors: result.colors.filter((color) => selectedKeys.includes(color.key)),
      description: fillDescription ? this.getDescription() : null,
      resalePrice:
        fillResalePrice && info?.resale_price != null
          ? String(info.resale_price)
          : null,
      packing: fillPacking && info?.packing ? info.packing : null,
    });
  };

  renderStatus(color) {
    if (color.catalogProduct) {
      const count = color.catalogProduct.photos?.length || 0;
      return (
        <span className="lookup-tag in-catalog">
          Já tem {count} {count === 1 ? "foto" : "fotos"}
        </span>
      );
    }
    if (!color.colorCode || !color.colorName) {
      return (
        <span className="lookup-tag incomplete">
          Sem {color.colorCode ? "nome" : "código"} de cor
        </span>
      );
    }
    return <span className="lookup-tag new">Sem foto</span>;
  }

  renderExtras() {
    const { result } = this.props;
    const info = result.catalogInfo;
    const description = this.getDescription();
    const extras = [];

    if (description) {
      extras.push(
        <InputCheckBox
          key="description"
          label={`Descrição: ${description}`}
          checked={this.state.fillDescription}
          onChange={() =>
            this.setState((s) => ({ fillDescription: !s.fillDescription }))
          }
        />,
      );
    }
    if (info?.resale_price != null) {
      extras.push(
        <InputCheckBox
          key="resale"
          label={`Preço de revenda: ${info.resale_price}`}
          checked={this.state.fillResalePrice}
          onChange={() =>
            this.setState((s) => ({ fillResalePrice: !s.fillResalePrice }))
          }
        />,
      );
    }
    if (info?.packing) {
      extras.push(
        <InputCheckBox
          key="packing"
          label={`Embalagem: ${PACKING_LABELS[info.packing] || info.packing}`}
          checked={this.state.fillPacking}
          onChange={() =>
            this.setState((s) => ({ fillPacking: !s.fillPacking }))
          }
        />,
      );
    }

    if (extras.length === 0) return null;
    return (
      <div className="lookup-extras">
        <span className="lookup-section-title">Preencher também</span>
        {extras}
      </div>
    );
  }

  renderContent() {
    const { loading, fetching, error, result } = this.props;

    if (fetching) {
      const count = this.state.selectedKeys.length;
      return (
        <div className="loading-container lookup-fetching">
          <Loading />
          <span>
            Buscando as fotos de {count} {count === 1 ? "cor" : "cores"} na
            Grendene (até 4 por cor)…
          </span>
        </div>
      );
    }

    if (loading) {
      return (
        <div className="loading-container">
          <Loading />
        </div>
      );
    }
    if (error) {
      return <div className="lookup-alert error">{error}</div>;
    }
    if (!result) return null;

    if (result.erpProductsCount === 0) {
      return (
        <div className="lookup-alert">
          A referência {result.manufacturerCode} não foi encontrada no ERP.
          Preencha as cores manualmente.
        </div>
      );
    }
    if (result.colors.length === 0) {
      return (
        <div className="lookup-alert">
          A referência {result.manufacturerCode} existe no ERP (
          {result.erpProductsCount} produtos), mas nenhum tem código ou nome de
          cor cadastrado no cadastro web.
        </div>
      );
    }

    const { selectedKeys } = this.state;
    const allSelected = selectedKeys.length === result.colors.length;

    return (
      <>
        <p className="lookup-summary">
          {result.colors.length}{" "}
          {result.colors.length === 1 ? "cor encontrada" : "cores encontradas"}{" "}
          no ERP para {result.manufacturerCode}. Marque as que devem entrar no
          formulário.
        </p>
        <div className="lookup-table-wrapper">
          <table className="lookup-table">
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={this.toggleAll}
                    title="Marcar todas"
                  />
                </th>
                <th>Código de cor</th>
                <th>Cor</th>
                <th>Produtos no ERP</th>
                <th>Catálogo</th>
              </tr>
            </thead>
            <tbody>
              {result.colors.map((color) => {
                const selected = selectedKeys.includes(color.key);
                return (
                  <tr
                    key={color.key}
                    className={selected ? "selected" : ""}
                    onClick={() => this.toggleColor(color.key)}
                  >
                    <td>
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() => this.toggleColor(color.key)}
                        onClick={(e) => e.stopPropagation()}
                      />
                    </td>
                    <td>{color.colorCode || "—"}</td>
                    <td>{color.colorName || "—"}</td>
                    <td>{color.erpCount}</td>
                    <td>{this.renderStatus(color)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {this.renderExtras()}
        <div className="lookup-actions">
          <span className="lookup-hint">
            Cores com foto já cadastrada devem ser alteradas pelo "Editar" da
            galeria.
          </span>
          <Button
            text={`Buscar fotos de ${selectedKeys.length} ${selectedKeys.length === 1 ? "cor" : "cores"}`}
            icon="fa fa-download"
            className="lookup-apply-button"
            onClick={this.apply}
            disabled={selectedKeys.length === 0}
          />
        </div>
      </>
    );
  }

  render() {
    const { isOpen, onClose } = this.props;
    return (
      <PopUp isOpen={isOpen} onClose={onClose} width="760px" height="560px">
        <div className="popup-manufacturer-lookup">
          <h2>Assistente de cadastro</h2>
          {this.renderContent()}
        </div>
      </PopUp>
    );
  }
}

export default PopUpManufacturerLookup;
