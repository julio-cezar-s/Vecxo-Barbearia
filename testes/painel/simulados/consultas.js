/* Troca de dados/consultas.js nos testes: nenhuma chamada de rede.
   Cada consulta fica "pendente" numa fila e o teste decide quando e em que ordem responder. */
import { somarMeses } from "../../../painel/src/utilitarios/financeiro.js";

export const filas = { lancamentos: [], agendamentos: [], pendentes: [] };

/* Lançamentos: devolve uma linha dentro do mês exibido, marcada com "CAT:AAAA-MM",
   para o teste saber de qual mês é a resposta que ficou na tela. */
export function listarLancamentos(de, ate) {
  const mesExibido = somarMeses(ate.slice(0, 7), -1);
  return new Promise((resolve) => {
    filas.lancamentos.push({ de, ate, mesExibido, responder: () => resolve({
      ok: true,
      linhas: [{ id: "l-" + mesExibido, data: mesExibido + "-01", tipo: "ganho", categoria: "CAT:" + mesExibido, descricao: "", valor: 10, forma: "" }]
    }) });
  });
}

export async function listarConsumo() { return { ok: true, linhas: [] }; }
export async function listarAgendamentos(de, ate) {
  if (globalThis.__bq && globalThis.__bq.agendamentos) return globalThis.__bq.agendamentos(de, ate);
  if (!globalThis.__agendamentosPendentes) return [];
  return new Promise((resolve) => {
    filas.agendamentos.push({ de, ate, responder: () => resolve([{ id: "a-" + (de ? de.getTime() : 0) }]) });
  });
}

export function contarPendentes() {
  return new Promise((resolve, reject) => {
    filas.pendentes.push({ responder: (n) => resolve(n), falhar: () => reject(new Error("rede")) });
  });
}

/* O painel só chega a pedir os dados depois de confirmar que é admin; aqui nunca responde. */
export const carregarTudo = () => new Promise(() => {});

const nada = async () => {};
export const salvarLancamento = nada, excluirLancamento = nada, salvarConsumo = nada, excluirConsumo = nada;

/* Bloqueios de horário: o teste controla tudo por globalThis.__bq */
export const listarBloqueios = () => globalThis.__bq.listar();
export const criarBloqueio = (linha) => globalThis.__bq.criar(linha);
export const apagarBloqueio = (id) => globalThis.__bq.apagar(id);
