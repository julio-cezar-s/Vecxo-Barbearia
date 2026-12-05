import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./estilos/base.css";
import "./estilos/topo.css";
import "./estilos/abas.css";
import "./estilos/campos.css";
import "./estilos/itens.css";
import "./estilos/tabelas.css";
import "./estilos/agenda.css";
import "./estilos/financeiro.css";
import "./estilos/foto.css";

createRoot(document.getElementById("raiz")).render(<App />);
