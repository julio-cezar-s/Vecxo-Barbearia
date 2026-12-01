/* Testa o serviço de notificações do painel (painel/public/sw.js) sem navegador:
   carrega o arquivo num ambiente simulado e dispara os eventos "push" e "notificationclick". */
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const aqui = dirname(fileURLToPath(import.meta.url));
const codigo = readFileSync(join(aqui, "../../painel/public/sw.js"), "utf8");

let ok = 0, falhas = 0;
function chk(nome, condicao, detalhe) {
  if (condicao) { ok++; console.log("PASS | " + nome); }
  else { falhas++; console.log("FAIL | " + nome + (detalhe ? " -> " + detalhe : "")); }
}

function ambiente(janelas = []) {
  const ouvintes = {};
  const mostradas = [], abertas = [], foco = [];
  let pulou = false, assumiu = false;
  const self = {
    addEventListener: (tipo, fn) => { ouvintes[tipo] = fn; },
    skipWaiting: () => { pulou = true; },
    registration: {
      scope: "https://exemplo.test/administrador/",
      showNotification: (titulo, opcoes) => { mostradas.push({ titulo, opcoes }); return Promise.resolve(); }
    },
    clients: {
      claim: () => { assumiu = true; return Promise.resolve(); },
      matchAll: () => Promise.resolve(janelas.map((j) => ({ url: j, focus: () => { foco.push(j); return Promise.resolve(); } }))),
      openWindow: (url) => { abertas.push(url); return Promise.resolve(); }
    },
    URL
  };
  vm.runInNewContext(codigo, { self, URL });
  return { ouvintes, mostradas, abertas, foco, estado: () => ({ pulou, assumiu }) };
}

async function disparar(a, tipo, evento) {
  let promessa = Promise.resolve();
  a.ouvintes[tipo]({ ...evento, waitUntil: (p) => { promessa = p; } });
  await promessa;
}

// instalação e ativação
{
  const a = ambiente();
  await disparar(a, "install", {});
  await disparar(a, "activate", {});
  chk("SW1 instala e assume o controle na hora", a.estado().pulou && a.estado().assumiu);
}

// push com dados completos
{
  const a = ambiente();
  const dados = { titulo: "Novo agendamento", corpo: "Maria · Corte com Alves · qua 03/12 às 14:00", tag: "agendamento-1-novo", url: "./" };
  await disparar(a, "push", { data: { json: () => dados, text: () => JSON.stringify(dados) } });
  const n = a.mostradas[0];
  chk("SW2 push mostra a notificação com título e texto", a.mostradas.length === 1 && n.titulo === "Novo agendamento" && n.opcoes.body === dados.corpo, JSON.stringify(n));
  chk("SW3 push usa o ícone da barbearia e agrupa pela tag", n.opcoes.icon === "/imagens/icone-192.png" && n.opcoes.tag === "agendamento-1-novo" && n.opcoes.renotify === true);
}

// push sem dados ou com dados ilegíveis: mesmo assim precisa mostrar algo (regra do Chrome)
{
  const a = ambiente();
  await disparar(a, "push", { data: null });
  chk("SW4 push vazio ainda mostra uma notificação", a.mostradas.length === 1 && a.mostradas[0].titulo === "Vecxo Barbearia");
  const b = ambiente();
  await disparar(b, "push", { data: { json: () => { throw new Error("não é JSON"); }, text: () => "texto solto" } });
  chk("SW5 push com texto simples mostra o texto", b.mostradas.length === 1 && b.mostradas[0].opcoes.body === "texto solto");
}

// toque na notificação
{
  let fechou = false;
  const a = ambiente(["https://exemplo.test/administrador/", "https://exemplo.test/"]);
  await disparar(a, "notificationclick", { notification: { close: () => { fechou = true; }, data: { url: "./" } } });
  chk("SW6 toque fecha a notificação e volta ao painel que já está aberto", fechou && a.foco.length === 1 && a.foco[0] === "https://exemplo.test/administrador/" && a.abertas.length === 0, JSON.stringify({ foco: a.foco, abertas: a.abertas }));
  const b = ambiente(["https://exemplo.test/outro-site/"]);
  await disparar(b, "notificationclick", { notification: { close: () => {}, data: { url: "./" } } });
  chk("SW7 sem painel aberto, o toque abre o painel", b.abertas.length === 1 && b.abertas[0] === "https://exemplo.test/administrador/", JSON.stringify(b.abertas));
  const c = ambiente([]);
  await disparar(c, "notificationclick", { notification: { close: () => {}, data: null } });
  chk("SW8 toque sem endereço na notificação abre o painel mesmo assim", c.abertas.length === 1 && c.abertas[0] === "https://exemplo.test/administrador/", JSON.stringify(c.abertas));
}

console.log(`PASS: ${ok}   FAIL: ${falhas}`);
process.exit(falhas ? 1 : 0);
