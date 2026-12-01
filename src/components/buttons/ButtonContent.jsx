import { Component } from "react";

import "../../styles/components/buttons/button-content.css";

class ButtonContent extends Component {
  render() {
    const { onClick, icon, className, title } = this.props;
    return (
      <button
        className={`button-content ${className || ""}`}
        onClick={onClick}
        title={title}
        aria-label={title}
        aria-pressed={className?.includes("active") || undefined}
      >
        <i className={icon}></i>
      </button>
    );
  }
}
export default ButtonContent;
