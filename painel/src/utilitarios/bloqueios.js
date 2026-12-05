/* Bloqueio de horários pela barbearia (feriado, folga, meio expediente): regras do formulário e textos. */
import { DIAS, diaNoFuso, formatarDataHora } from "./formatar.js";

export const MOTIVO_MAX = 120;
const RE_DIA = /^\d{4}-\d{2}-\d{2}$/;
const RE_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

export const FORM_VAZIO = { data: "", dataFim: "", modo: "dia", inicio: "12:00", fim: "19:00", barbeiro: "", motivo: "" };

const minutos = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const diaValido = (d) => RE_DIA.test(d) && !Number.isNaN(Date.parse(d + "T12:00:00Z")) && new Date(d + "T12:00:00Z").toISOString().slice(0, 10) === d;

/* Devolve { campo: "mensagem" } com o que está errado (vazio = pode salvar). hoje = "AAAA-MM-DD" no fuso da barbearia. */
export function validarBloqueio(f, hoje) {
  const e = {};
  if (!diaValido(f.data || "")) e.data = "Escolha a data.";
  else if (f.data < hoje) e.data = "Essa data já passou.";
  if (f.modo === "dia" && f.dataFim) {
    if (!diaValido(f.dataFim)) e.dataFim = "Data final inválida.";
    else if (!e.data && f.dataFim < f.data) e.dataFim = "A data final não pode ser antes da inicial.";
  }
  if (f.modo === "faixa") {
    if (!RE_HORA.test(f.inicio || "")) e.inicio = "Informe o horário inicial.";
    if (!RE_HORA.test(f.fim || "")) e.fim = "Informe o horário final.";
    if (!e.inicio && !e.fim && minutos(f.fim) <= minutos(f.inicio)) e.fim = "O horário final precisa ser depois do inicial.";
  }
  if ((f.motivo || "").trim().length > MOTIVO_MAX) e.motivo = `Use no máximo ${MOTIVO_MAX} caracteres.`;
  return e;
}

/* Linha para gravar em "bloqueios" (formulário já validado). */
export function montarBloqueio(f) {
  const faixa = f.modo === "faixa";
  return {
    data: f.data,
    data_fim: !faixa && f.dataFim && f.dataFim > f.data ? f.dataFim : null,
    inicio: faixa ? f.inicio : null,
    fim: faixa ? f.fim : null,
    barbeiro_id: f.barbeiro || null,
    motivo: (f.motivo || "").trim()
  };
}

const curto = (t) => String(t || "").slice(0, 5); // "12:00:00" -> "12:00"

function rotuloDia(dia) {
  const [a, m, d] = dia.split("-").map(Number);
  const sem = DIAS[new Date(Date.UTC(a, m - 1, d, 12)).getUTCDay()];
  return `${sem.slice(0, 3)} ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
}

/* { quando, quem } em texto: "Ter 08/12 · das 12:00 às 19:00" / "Seg 22/12 a Qua 31/12 · dia inteiro". */
export function descreverBloqueio(b, barbeiros) {
  const dias = b.data_fim && b.data_fim !== b.data ? `${rotuloDia(b.data)} a ${rotuloDia(b.data_fim)}` : rotuloDia(b.data);
  const horas = b.inicio ? `das ${curto(b.inicio)} às ${curto(b.fim)}` : "dia inteiro";
  const nome = b.barbeiro_id ? ((barbeiros || []).find((x) => x.id === b.barbeiro_id) || {}).nome || "Profissional removido" : "Todos os profissionais";
  return { quando: `${dias} · ${horas}`, quem: nome };
}

/* Só os que ainda valem (o período não terminou). */
export function bloqueiosVigentes(lista, hoje) {
  return (lista || []).filter((b) => (b.data_fim || b.data) >= hoje).sort((a, b) => (a.data + curto(a.inicio)).localeCompare(b.data + curto(b.inicio)));
}

function minutosNoFuso(iso, fuso) {
  const p = {};
  new Intl.DateTimeFormat("en-CA", { timeZone: fuso, hourCycle: "h23", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(iso)).forEach((x) => { p[x.type] = x.value; });
  return Number(p.hour) * 60 + Number(p.minute);
}

/* Agendamentos (pendentes/confirmados) que já existiam dentro do bloqueio: o bloqueio NÃO cancela, só avisa. */
export function agendamentosAfetados(agendamentos, b, fuso) {
  const fimDia = b.data_fim || b.data;
  return (agendamentos || []).filter((a) => {
    if (a.status !== "pendente" && a.status !== "confirmado") return false;
    if (b.barbeiro_id && a.barbeiro_id !== b.barbeiro_id) return false;
    const dia = diaNoFuso(a.inicio, fuso);
    if (dia < b.data || dia > fimDia) return false;
    if (!b.inicio) return true;
    return minutosNoFuso(a.inicio, fuso) < minutos(curto(b.fim)) && minutosNoFuso(a.fim, fuso) > minutos(curto(b.inicio));
  });
}

export function textoAfetado(a, fuso) {
  const { data, hora } = formatarDataHora(a.inicio, fuso);
  return `${a.nome} · ${data} às ${hora}`;
}
