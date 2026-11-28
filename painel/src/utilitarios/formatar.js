/* Formatação de telefone, dinheiro e datas (sempre no fuso da barbearia). */

export function formatarFone(numero) {
  let d = String(numero || "").replace(/\D/g, "");
  if (/^55\d{10,11}$/.test(d)) d = d.slice(2);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return String(numero || "");
}

/* Link do WhatsApp para o telefone de um cliente (acrescenta o 55 quando falta). */
export function linkWhatsapp(telefone, mensagem) {
  let d = String(telefone || "").replace(/\D/g, "");
  if (d.length <= 11) d = "55" + d;
  return "https://wa.me/" + d + (mensagem ? "?text=" + encodeURIComponent(mensagem) : "");
}

export const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

function partes(data, fuso, opcoes) {
  const resultado = {};
  new Intl.DateTimeFormat("en-CA", { timeZone: fuso, hourCycle: "h23", ...opcoes })
    .formatToParts(data).forEach((p) => { resultado[p.type] = p.value; });
  return resultado;
}

/* "2026-12-01" do dia de hoje (ou de uma data) no fuso da barbearia. */
export function diaNoFuso(data, fuso) {
  const p = partes(new Date(data), fuso, { year: "numeric", month: "2-digit", day: "2-digit" });
  return `${p.year}-${p.month}-${p.day}`;
}

export function somarDias(dia, n) {
  const [a, m, d] = dia.split("-").map(Number);
  const data = new Date(Date.UTC(a, m - 1, d + n));
  return data.toISOString().slice(0, 10);
}

/* Instante em que o dia começa (00:00) no fuso da barbearia. */
export function inicioDoDia(dia, fuso) {
  const [a, m, d] = dia.split("-").map(Number);
  const palpite = Date.UTC(a, m - 1, d, 0, 0, 0);
  const p = partes(new Date(palpite), fuso, {
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit"
  });
  const comoUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return new Date(palpite - (comoUtc - palpite));
}

export function formatarDataHora(iso, fuso) {
  const dia = new Date(iso);
  const data = new Intl.DateTimeFormat("pt-BR", { timeZone: fuso, weekday: "short", day: "2-digit", month: "2-digit" }).format(dia);
  const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: fuso, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(dia);
  return { data, hora };
}
