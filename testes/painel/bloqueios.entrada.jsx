/* Ponto de entrada do teste dos bloqueios de horário: o componente de verdade, com o banco simulado. */
import * as React from "react";
import { createRoot } from "react-dom/client";
import Bloqueios from "../../painel/src/componentes/Bloqueios.jsx";
import { ProvedorAviso } from "../../painel/src/componentes/Aviso.jsx";

export { React, createRoot, Bloqueios, ProvedorAviso };
export const act = React.act;
