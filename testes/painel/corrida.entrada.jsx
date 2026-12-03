/* Ponto de entrada do teste de corrida: reúne o que o teste precisa num único pacote. */
import * as React from "react";
import { createRoot } from "react-dom/client";
import Financeiro from "../../painel/src/paginas/Financeiro.jsx";
import { useAgendamentos } from "../../painel/src/dados/useAgendamentos.js";
import { usePendentes } from "../../painel/src/dados/usePendentes.js";
import { filas } from "./simulados/consultas.js";

function ListaAgendamentos({ expor }) {
  const [periodo, setPeriodo] = React.useState(() => [new Date(2026, 0, 1), new Date(2026, 1, 1)]);
  expor(setPeriodo);
  const { linhas } = useAgendamentos(periodo[0], periodo[1]);
  return <ul>{linhas.map((l) => <li key={l.id}>{l.id}</li>)}</ul>;
}

function SeloPendentes({ expor }) {
  const { pendentes, atualizar } = usePendentes();
  expor(atualizar);
  return <b id="selo">{pendentes}</b>;
}

export { SeloPendentes, React, createRoot, Financeiro, ListaAgendamentos, filas };
export const act = React.act;
