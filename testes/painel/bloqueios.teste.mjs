/* Bloqueio de horários no painel: regras do formulário (puras) e a tela de verdade (React + jsdom) com o banco simulado.
   O que o servidor faz com o bloqueio (recusar pedido, esconder horário) está provado em testes/banco (Q) e testes/site (S138+). */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { carregarPacote } from "./ajuda-pacote.mjs";
import { validarBloqueio, montarBloqueio, descreverBloqueio, bloqueiosVigentes, agendamentosAfetados, FORM_VAZIO, MOTIVO_MAX } from "../../painel/src/utilitarios/bloqueios.js";

const aqui = dirname(fileURLToPath(import.meta.url));
let ok = 0, falhas = 0;
function chk(nome, c, d) { if (c) { ok++; console.log("PASS | " + nome); } else { falhas++; console.log("FAIL | " + nome + (d ? " -> " + String(d).slice(0, 240) : "")); } }
const FUSO = "America/Porto_Velho";

/* ---------- validação ---------- */
const HOJE = "2026-12-05";
const base = { ...FORM_VAZIO, data: "2026-12-08" };
const v = (o) => validarBloqueio({ ...base, ...o }, HOJE);
chk("validar: dia inteiro simples é válido", Object.keys(v({})).length === 0);
chk("validar: sem data / data inventada / data passada", v({ data: "" }).data && v({ data: "2026-02-30" }).data && v({ data: "2026-12-04" }).data && !v({ data: HOJE }).data);
chk("validar: período termina antes de começar", v({ dataFim: "2026-12-07" }).dataFim && !v({ dataFim: "2026-12-08" }).dataFim && !v({ dataFim: "2026-12-20" }).dataFim);
chk("validar: faixa — fim precisa ser depois do início (e não pode ser igual)", v({ modo: "faixa", inicio: "15:00", fim: "12:00" }).fim && v({ modo: "faixa", inicio: "12:00", fim: "12:00" }).fim && !Object.keys(v({ modo: "faixa", inicio: "12:00", fim: "19:00" })).length);
chk("validar: faixa — horário vazio ou inválido", v({ modo: "faixa", inicio: "" }).inicio && v({ modo: "faixa", fim: "25:00" }).fim && v({ modo: "faixa", inicio: "7:5" }).inicio);
chk("validar: data final ignorada no modo faixa (faixa vale para um dia só)", !v({ modo: "faixa", dataFim: "2026-12-01" }).dataFim);
chk("validar: motivo longo demais", v({ motivo: "x".repeat(MOTIVO_MAX + 1) }).motivo && !v({ motivo: "x".repeat(MOTIVO_MAX) }).motivo);

/* ---------- montar a linha do banco ---------- */
chk("montar: dia inteiro → sem horas, sem data final", JSON.stringify(montarBloqueio({ ...base, motivo: "  Feriado " })) === JSON.stringify({ data: "2026-12-08", data_fim: null, inicio: null, fim: null, barbeiro_id: null, motivo: "Feriado" }));
chk("montar: vários dias → data_fim; mesma data final não vira período", montarBloqueio({ ...base, dataFim: "2026-12-10" }).data_fim === "2026-12-10" && montarBloqueio({ ...base, dataFim: "2026-12-08" }).data_fim === null);
chk("montar: faixa → horas, e nunca data_fim (o banco recusaria vários dias com horas)", (() => { const l = montarBloqueio({ ...base, modo: "faixa", inicio: "12:00", fim: "19:00", dataFim: "2026-12-10", barbeiro: "cayna" }); return l.inicio === "12:00" && l.fim === "19:00" && l.data_fim === null && l.barbeiro_id === "cayna"; })());

/* ---------- textos e filtros ---------- */
const barbeiros = [{ id: "cayna", nome: "Caynã", ativo: true }, { id: "julio-cezar", nome: "Julio Cezar", ativo: true }];
chk("descrever: faixa de um profissional", JSON.stringify(descreverBloqueio({ data: "2026-12-08", inicio: "12:00:00", fim: "19:00:00", barbeiro_id: "cayna" }, barbeiros)) === JSON.stringify({ quando: "Ter 08/12 · das 12:00 às 19:00", quem: "Caynã" }));
chk("descrever: período de dias inteiros para todos", JSON.stringify(descreverBloqueio({ data: "2026-12-22", data_fim: "2026-12-31", inicio: null, barbeiro_id: null }, barbeiros)) === JSON.stringify({ quando: "Ter 22/12 a Qui 31/12 · dia inteiro", quem: "Todos os profissionais" }));
chk("descrever: profissional que não existe mais não quebra", descreverBloqueio({ data: "2026-12-08", barbeiro_id: "sumiu" }, barbeiros).quem === "Profissional removido");
chk("vigentes: esconde os que já terminaram, mantém período em andamento, ordena por data", JSON.stringify(bloqueiosVigentes([{ id: 3, data: "2026-12-20" }, { id: 1, data: "2026-12-01" }, { id: 2, data: "2026-12-01", data_fim: "2026-12-06" }, { id: 4, data: "2026-12-05" }], HOJE).map((b) => b.id)) === "[2,4,3]");

/* ---------- agendamentos que já existiam ---------- */
const ag = (id, inicioLocal, fimLocal, extra = {}) => ({ id, nome: "Cliente " + id, status: "pendente", barbeiro_id: "cayna", inicio: inicioLocal + "-04:00", fim: fimLocal + "-04:00", ...extra });
const lista = [
  ag("a", "2026-12-08T10:00:00", "2026-12-08T10:40:00"), ag("b", "2026-12-08T11:30:00", "2026-12-08T12:10:00"), ag("c", "2026-12-08T13:00:00", "2026-12-08T13:40:00"),
  ag("d", "2026-12-08T13:00:00", "2026-12-08T13:40:00", { barbeiro_id: "julio-cezar" }), ag("e", "2026-12-08T14:00:00", "2026-12-08T14:40:00", { status: "cancelado" }),
  ag("f", "2026-12-09T14:00:00", "2026-12-09T14:40:00"), ag("g", "2026-12-08T19:00:00", "2026-12-08T19:40:00")
];
const ids = (b) => agendamentosAfetados(lista, b, FUSO).map((a) => a.id).join("");
chk("afetados: faixa de todos pega os que encostam (inclusive o que começa antes e invade), ignora cancelado e outro dia", ids({ data: "2026-12-08", inicio: "12:00", fim: "19:00", barbeiro_id: null }) === "bcd", ids({ data: "2026-12-08", inicio: "12:00", fim: "19:00", barbeiro_id: null }));
chk("afetados: só do profissional bloqueado", ids({ data: "2026-12-08", inicio: "12:00", fim: "19:00", barbeiro_id: "cayna" }) === "bc");
chk("afetados: horário que só encosta na borda (termina às 12:00 / começa às 19:00) não conta", ids({ data: "2026-12-08", inicio: "12:10", fim: "13:00", barbeiro_id: null }) === "" && ids({ data: "2026-12-08", inicio: "12:09", fim: "13:01", barbeiro_id: null }) === "bcd" && ids({ data: "2026-12-08", inicio: "10:40", fim: "11:30", barbeiro_id: null }) === "");
chk("afetados: dia inteiro e período de dias", ids({ data: "2026-12-08", inicio: null, barbeiro_id: null }) === "abcdg" && ids({ data: "2026-12-08", data_fim: "2026-12-09", inicio: null, barbeiro_id: "cayna" }) === "abcfg");

/* ---------- tela de verdade ---------- */
const { modulo, dom, esperar, clicar, botao, texto, act } = await carregarPacote(join(aqui, "bloqueios.entrada.jsx"));
const { createRoot, Bloqueios, ProvedorAviso, React } = modulo;

function banco(o = {}) {
  const b = { lista: o.lista || [], criadas: [], apagadas: [], consultas: [], criar: null };
  b.listar = async () => { if (o.falhaListar) throw new Error(o.falhaListar); return b.lista.map((x) => ({ ...x })); };
  b.criar = async (linha) => { b.criadas.push(linha); if (o.falhaCriar) throw new Error(o.falhaCriar); const nova = { id: "n" + b.criadas.length, ...linha }; b.lista.push(nova); return nova; };
  b.apagar = async (id) => { b.apagadas.push(id); if (o.falhaApagar) throw new Error(o.falhaApagar); b.lista = b.lista.filter((x) => x.id !== id); };
  b.agendamentos = async (de, ate) => { b.consultas.push([de, ate]); if (o.falhaAgendamentos) throw new Error("rede"); return o.agendamentos || []; };
  globalThis.__bq = b;
  return b;
}
async function montar(b) {
  document.body.innerHTML = '<div id="raiz"></div>';
  const raiz = createRoot(document.getElementById("raiz"));
  await act(async () => raiz.render(React.createElement(ProvedorAviso, null, React.createElement(Bloqueios, { barbeiros, fuso: FUSO }))));
  for (let i = 0; i < 4; i++) await esperar();
  return raiz;
}
async function digitar(id, valor) {
  const el = document.getElementById(id);
  const proto = el.tagName === "SELECT" ? dom.window.HTMLSelectElement.prototype : dom.window.HTMLInputElement.prototype;
  const set = Object.getOwnPropertyDescriptor(proto, "value").set;
  await act(async () => { set.call(el, valor); el.dispatchEvent(new dom.window.Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true })); });
}
const enviar = async () => { await act(async () => { document.querySelector("form").dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true })); }); for (let i = 0; i < 6; i++) await esperar(); };
const alertas = () => [...document.querySelectorAll('[role="alert"]')].map((x) => x.textContent).join(" | ");
const amanha = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);

{ /* vazio */
  const b = banco(); const raiz = await montar(b);
  chk("tela: sem bloqueios explica que tudo está aberto", texto().includes("Nenhum bloqueio no momento"));
  chk("tela: formulário com data, modo, para quem e motivo (e 'Para quem' lista só profissionais ativos + todos)", Boolean(document.getElementById("bq-data")) && Boolean(document.getElementById("bq-quem")) && [...document.getElementById("bq-quem").options].map((o) => o.textContent).join("|") === "Todos os profissionais|Caynã|Julio Cezar");
  await act(async () => raiz.unmount());
}
{ /* lista existente: só vigentes, com descrição */
  const b = banco({ lista: [{ id: "x1", data: "2020-01-01", inicio: null, barbeiro_id: null, motivo: "velho" }, { id: "x2", data: "2099-12-08", inicio: "12:00:00", fim: "19:00:00", barbeiro_id: "cayna", motivo: "Feriado" }] });
  const raiz = await montar(b);
  chk("tela: lista só o vigente, com quando, quem e motivo", texto().includes("das 12:00 às 19:00") && texto().includes("Caynã · Feriado") && !texto().includes("velho"), texto());
  await act(async () => raiz.unmount());
}
{ /* criar meio expediente */
  const b = banco(); const raiz = await montar(b);
  await digitar("bq-data", amanha); await digitar("bq-modo", "faixa"); await digitar("bq-inicio", "12:00"); await digitar("bq-fim", "19:00"); await digitar("bq-motivo", " Feriado ");
  await enviar();
  chk("criar faixa: manda a linha certa ao banco (todos, 12:00–19:00, motivo aparado)", b.criadas.length === 1 && JSON.stringify(b.criadas[0]) === JSON.stringify({ data: amanha, data_fim: null, inicio: "12:00", fim: "19:00", barbeiro_id: null, motivo: "Feriado" }), JSON.stringify(b.criadas));
  chk("criar faixa: aparece na lista de ativos e avisa 'Horário bloqueado.'", texto().includes("das 12:00 às 19:00") && texto().includes("Horário bloqueado."), texto());
  chk("criar faixa: formulário volta ao estado inicial (sem repetir sem querer)", document.getElementById("bq-modo").value === "dia" && document.getElementById("bq-motivo").value === "");
  await act(async () => raiz.unmount());
}
{ /* validações bloqueiam antes do banco */
  const b = banco(); const raiz = await montar(b);
  await digitar("bq-data", amanha); await digitar("bq-modo", "faixa"); await digitar("bq-inicio", "15:00"); await digitar("bq-fim", "12:00");
  await enviar();
  chk("horas invertidas: mostra o erro e NÃO chama o banco", b.criadas.length === 0 && /depois do inicial/.test(alertas()), alertas());
  await digitar("bq-fim", "16:00");
  chk("corrigir o campo limpa o erro daquele campo", !/depois do inicial/.test(alertas()));
  await digitar("bq-modo", "dia"); await digitar("bq-data", "2020-01-01");
  await enviar();
  chk("data passada: recusada sem chamar o banco", b.criadas.length === 0 && /já passou/.test(alertas()));
  await act(async () => raiz.unmount());
}
{ /* dia inteiro, vários dias, um profissional */
  const b = banco(); const raiz = await montar(b);
  const fim = new Date(Date.now() + 6 * 864e5).toISOString().slice(0, 10);
  await digitar("bq-data", amanha); await digitar("bq-data-fim", fim); await digitar("bq-quem", "cayna");
  await enviar();
  chk("criar período de dias inteiros de um profissional", b.criadas.length === 1 && b.criadas[0].data_fim === fim && b.criadas[0].inicio === null && b.criadas[0].barbeiro_id === "cayna", JSON.stringify(b.criadas));
  await act(async () => raiz.unmount());
}
{ /* aviso de agendamentos que já existiam */
  const d = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
  const b = banco({ agendamentos: [{ id: "a1", nome: "Maria", status: "pendente", barbeiro_id: "cayna", inicio: d + "T14:00:00-04:00", fim: d + "T14:40:00-04:00" }, { id: "a2", nome: "Joana", status: "cancelado", barbeiro_id: "cayna", inicio: d + "T14:00:00-04:00", fim: d + "T14:40:00-04:00" }] });
  const raiz = await montar(b);
  await digitar("bq-data", d); await digitar("bq-modo", "faixa"); await digitar("bq-inicio", "12:00"); await digitar("bq-fim", "19:00");
  await enviar();
  chk("já havia agendamento no período: avisa quem é (e não conta o cancelado) e diz que não foi cancelado", /1 agendamento já existia/.test(texto()) && texto().includes("Maria") && !texto().includes("Joana") && /não foram cancelados/.test(texto()), texto());
  chk("o bloqueio foi criado mesmo assim", b.criadas.length === 1);
  await act(async () => raiz.unmount());
}
{ /* falha ao consultar os agendamentos não desfaz o bloqueio */
  const b = banco({ falhaAgendamentos: true }); const raiz = await montar(b);
  await digitar("bq-data", amanha); await enviar();
  chk("falha só no aviso de agendamentos: bloqueio criado, sem erro na tela", b.criadas.length === 1 && alertas() === "" && texto().includes("dia inteiro"), alertas());
  await act(async () => raiz.unmount());
}
{ /* erro do banco ao criar */
  const b = banco({ falhaCriar: "Sem permissão para esta operação." }); const raiz = await montar(b);
  await digitar("bq-data", amanha); await enviar();
  chk("erro ao criar: mostra a mensagem, não mostra sucesso, botão liberado", /Sem permissão/.test(alertas()) && !texto().includes("Horário bloqueado.") && !document.querySelector('button[type="submit"]').disabled);
  await act(async () => raiz.unmount());
}
{ /* envio duplo */
  const b = banco(); const raiz = await montar(b);
  await digitar("bq-data", amanha);
  await act(async () => { const f = document.querySelector("form"); f.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true })); f.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true })); });
  for (let i = 0; i < 6; i++) await esperar();
  chk("clique duplo cria um bloqueio só", b.criadas.length === 1, String(b.criadas.length));
  await act(async () => raiz.unmount());
}
{ /* remover */
  const b = banco({ lista: [{ id: "x2", data: "2099-12-08", inicio: null, barbeiro_id: null, motivo: "Férias" }] }); const raiz = await montar(b);
  await clicar(document.querySelector('button[aria-label^="Remover bloqueio"]'));
  chk("remover: pede confirmação antes (nada apagado ainda)", b.apagadas.length === 0 && Boolean(botao("Sim, remover")));
  await clicar(botao("Cancelar"));
  chk("remover: cancelar não apaga", b.apagadas.length === 0 && texto().includes("Férias"));
  await clicar(document.querySelector('button[aria-label^="Remover bloqueio"]')); await clicar(botao("Sim, remover")); for (let i = 0; i < 5; i++) await esperar();
  chk("remover: confirmado apaga no banco, some da lista e avisa que os horários voltam", JSON.stringify(b.apagadas) === '["x2"]' && !texto().includes("Férias") && /horários voltam/.test(texto()) && texto().includes("Nenhum bloqueio"), texto());
  await act(async () => raiz.unmount());
}
{ /* remover falha */
  const b = banco({ falhaApagar: "Não foi possível remover agora.", lista: [{ id: "x2", data: "2099-12-08", inicio: null, barbeiro_id: null, motivo: "Férias" }] }); const raiz = await montar(b);
  await clicar(document.querySelector('button[aria-label^="Remover bloqueio"]')); await clicar(botao("Sim, remover")); for (let i = 0; i < 5; i++) await esperar();
  chk("remover com erro: continua na lista e mostra o erro", texto().includes("Férias") && /Não foi possível remover/.test(alertas()));
  await act(async () => raiz.unmount());
}
{ /* tabela ainda não existe / rede */
  let b = banco({ falhaListar: 'relation "public.bloqueios" does not exist' }); let raiz = await montar(b);
  chk("sem a tabela no banco: explica o que fazer (migração 17), sem quebrar a tela", /supabase\/17-bloqueios\.sql/.test(alertas()) && Boolean(document.getElementById("bq-data")));
  await act(async () => raiz.unmount());
  b = banco({ falhaListar: "Failed to fetch" }); raiz = await montar(b);
  chk("sem internet ao listar: mensagem amigável (sem texto técnico)", /internet/.test(alertas()) && !alertas().includes("Failed to fetch"));
  await act(async () => raiz.unmount());
}

console.log("\n" + ok + " passaram, " + falhas + " falharam");
process.exit(falhas ? 1 : 0);
