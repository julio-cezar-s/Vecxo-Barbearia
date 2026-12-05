/* Ponto de entrada do teste do acesso do profissional: o componente de verdade, com o banco simulado. */
import * as React from "react";
import { createRoot } from "react-dom/client";
import AcessoProfissional from "../../painel/src/componentes/AcessoProfissional.jsx";
import { ProvedorAviso } from "../../painel/src/componentes/Aviso.jsx";

export { React, createRoot, AcessoProfissional, ProvedorAviso };
export const act = React.act;
