/* Regressão: respostas antigas não podem sobrescrever as novas.
   Monta de verdade o Financeiro e o useAgendamentos (React + jsdom), troca só o acesso ao banco
   e devolve as respostas FORA DE ORDEM, como acontece com internet lenta. */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { carregarPacote } from "./ajuda-pacote.mjs";

const aqui = dirname(fileURLToPath(import.meta.url));

let ok = 0, falhas = 0;
function chk(nome, condicao, detalhe) {
  if (condicao) { ok++; console.log("PASS | " + nome); }
  else { falhas++; console.log("FAIL | " + nome + (detalhe ? " -> " + detalhe : "")); }
}

const { modulo, dom, act, esperar, clicar, botao } = await carregarPacote(join(aqui, "corrida.entrada.jsx"));
const { createRoot, Financeiro, ListaAgendamentos, SeloPendentes, filas, React } = modulo;

/* ---------- Financeiro: trocar de mês duas vezes e responder fora de ordem ---------- */
{
  const raiz = createRoot(document.getElementById("raiz"));
  await act(async () => raiz.render(React.createElement(Financeiro, { dados: { config: { fuso_horario: "America/Manaus" } } })));
  await esperar();
  await clicar(botao("Ganhos e gastos"));

  await clicar(botao("Mês anterior"));
  await clicar(botao("Mês anterior"));
  const [p0, p1, p2] = filas.lancamentos;
  chk("Financeiro: 3 consultas pendentes (mês atual, -1, -2)", filas.lancamentos.length === 3, String(filas.lancamentos.length));

  /* chega primeiro a do mês certo (-2); depois as antigas, atrasadas */
  await act(async () => { p2.responder(); await new Promise((r) => setTimeout(r, 0)); });
  await act(async () => { p1.responder(); await new Promise((r) => setTimeout(r, 0)); });
  await act(async () => { p0.responder(); await new Promise((r) => setTimeout(r, 0)); });

  const texto = document.body.textContent;
  chk("Financeiro: mostra os dados do mês aberto (" + p2.mesExibido + ")", texto.includes("CAT:" + p2.mesExibido), texto.slice(0, 200));
  chk("Financeiro: resposta antiga do mês seguinte (" + p1.mesExibido + ") foi descartada", !texto.includes("CAT:" + p1.mesExibido));
  chk("Financeiro: resposta antiga do mês atual (" + p0.mesExibido + ") foi descartada", !texto.includes("CAT:" + p0.mesExibido));
  await act(async () => raiz.unmount());
  filas.lancamentos.length = 0;
}

/* ---------- useAgendamentos: trocar o período e responder fora de ordem ---------- */
{
  globalThis.__agendamentosPendentes = true;
  document.body.innerHTML = '<div id="raiz"></div>';
  let trocar;
  const raiz = createRoot(document.getElementById("raiz"));
  await act(async () => raiz.render(React.createElement(ListaAgendamentos, { expor: (f) => { trocar = f; } })));
  await esperar();
  await act(async () => trocar([new Date(2026, 5, 1), new Date(2026, 6, 1)]));
  await esperar();
  const [velha, nova] = filas.agendamentos.slice(0, 2);
  chk("useAgendamentos: 2 buscas pendentes (período antigo e novo)", filas.agendamentos.length >= 2 && velha && nova, String(filas.agendamentos.length));

  await act(async () => { nova.responder(); await new Promise((r) => setTimeout(r, 0)); });
  await act(async () => { velha.responder(); await new Promise((r) => setTimeout(r, 0)); });

  const itens = [...document.querySelectorAll("li")].map((l) => l.textContent);
  chk("useAgendamentos: fica a lista do período novo", itens.join() === "a-" + nova.de.getTime(), itens.join());
  await act(async () => raiz.unmount());
}

/* ---------- usePendentes: selo da aba Agendamentos ---------- */
{
  document.body.innerHTML = '<div id="raiz"></div>';
  let atualizar;
  const selo = () => document.getElementById("selo").textContent;
  const raiz = createRoot(document.getElementById("raiz"));
  await act(async () => raiz.render(React.createElement(SeloPendentes, { expor: (f) => { atualizar = f; } })));
  await esperar();
  chk("usePendentes: pede a contagem ao abrir", filas.pendentes.length === 1, String(filas.pendentes.length));
  await act(async () => { filas.pendentes[0].responder(3); await new Promise((r) => setTimeout(r, 0)); });
  chk("usePendentes: mostra 3 pendentes", selo() === "3", selo());

  /* depois de confirmar um pedido: duas consultas em voo, a antiga responde por último */
  await act(async () => { atualizar(); atualizar(); });
  const [velha, nova] = filas.pendentes.slice(1, 3);
  await act(async () => { nova.responder(1); await new Promise((r) => setTimeout(r, 0)); });
  await act(async () => { velha.responder(3); await new Promise((r) => setTimeout(r, 0)); });
  chk("usePendentes: resposta antiga não volta o número para 3", selo() === "1", selo());

  /* falha de rede mantém o número */
  await act(async () => { atualizar(); });
  await act(async () => { filas.pendentes[3].falhar(); await new Promise((r) => setTimeout(r, 0)); });
  chk("usePendentes: falha de rede mantém o selo anterior", selo() === "1", selo());
  await act(async () => raiz.unmount());
}

console.log("\n" + ok + " passaram, " + falhas + " falharam");
process.exit(falhas ? 1 : 0);
