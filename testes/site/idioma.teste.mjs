/* Testes do seletor de idioma (scripts/nucleo/idioma.js + scripts/idiomas/*.js) num navegador simulado (jsdom).
   Rodar: npm install && npm run teste:idioma */
import { JSDOM } from "jsdom";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const resultados = [];
const chk = (nome, cond, extra = "") => resultados.push({ nome, ok: !!cond, extra });
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
async function esperar(cond, ms = 8000) { const t = Date.now(); while (Date.now() - t < ms) { if (cond()) return true; await dormir(25); } return false; }
/* Espera a página parar de mudar (dados chegando de forma assíncrona): o HTML igual em 4 leituras seguidas.
   Sem isso, a "foto inicial" do teste podia ser tirada antes de contatos e equipe aparecerem (falhava só sob carga). */
async function estabilizar(p, ms = 10000) {
  const t = Date.now(); let ultimo = null, iguais = 0;
  while (Date.now() - t < ms) {
    const atual = p.doc.body.innerHTML;
    iguais = atual === ultimo ? iguais + 1 : 0; ultimo = atual;
    if (iguais >= 4) return true;
    await dormir(120);
  }
  return false;
}
const norm = (s) => String(s).replace(/\s+/g, " ").trim();

const site = fs.mkdtempSync(path.join(os.tmpdir(), "vecxo-idioma-"));
for (const item of ["index.html", "estilos", "scripts", "imagens"]) fs.cpSync(path.join(raiz, item), path.join(site, item), { recursive: true });
fs.writeFileSync(path.join(site, "scripts/dados/supabase-config.js"),
  'window.Navalha = window.Navalha || {}; Navalha.supabase = { url: "https://falso.supabase.co", chave: "chave-falsa" };');

const SERVICOS = [
  { id: "corte", nome: "Corte masculino", categoria: "cabelo", descricao: "Tesoura e máquina, com acabamento na navalha.", duracao_min: 40, preco: 45, ordem: 1 },
  { id: "novo", nome: "Hidratação Xpto", categoria: "cabelo", descricao: "Serviço novo, ainda sem tradução.", duracao_min: 20, preco: 30, ordem: 2 }
];
const BARBEIROS = [
  { id: "julio-cezar", nome: "Julio Cezar", funcao: "Barbeiro", bio: "Atendimento com hora marcada e cuidado em cada detalhe, do corte ao acabamento.", especialidades: ["Corte", "Barba"], dias: "Seg a sáb", ordem: 1 }
];
const TABELAS = {
  configuracao: [{ id: 1, email: "", instagram: "", endereco: "", referencia: "", fuso_horario: "America/Porto_Velho" }],
  contatos: [{ rotulo: "Julio Cezar", tipo: "whatsapp", numero: "5569992736701", exibicao: "(69) 99273-6701", principal: true }],
  horarios: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dia_semana: d, abre: d === 0 ? null : 9, fecha: d === 0 ? null : 19 })),
  categorias: [{ id: "cabelo", nome: "Cabelo", ordem: 1 }], servicos: SERVICOS, barbeiros: BARBEIROS
};

function proximoDia(domingo = false) {
  const d = new Date(); d.setDate(d.getDate() + 10);
  while ((d.getDay() === 0) !== domingo) d.setDate(d.getDate() + 1);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

async function abrir(opc = {}) {
  const erros = [];
  const resposta = (status, corpo) => ({ ok: status >= 200 && status < 300, status, text: async () => (typeof corpo === "string" ? corpo : JSON.stringify(corpo)) });
  const dom = new JSDOM(fs.readFileSync(path.join(site, "index.html"), "utf8"), {
    url: "file://" + site + "/index.html", runScripts: "dangerously", resources: "usable", pretendToBeVisual: true,
    beforeParse(win) {
      win.addEventListener("error", (e) => erros.push(String(e.message)));
      win.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
      win.matchMedia = win.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
      win.scrollTo = () => {}; win.Element.prototype.scrollIntoView = () => {};
      /* jsdom não oferece localStorage em file://: usa um armazenamento de mentira, em memória */
      const guardado = {};
      if (opc.idioma) guardado["vecxo-idioma"] = opc.idioma;
      Object.defineProperty(win, "localStorage", { configurable: true, value: {
        getItem: (k) => (k in guardado ? guardado[k] : null), setItem: (k, v) => { guardado[k] = String(v); }, removeItem: (k) => { delete guardado[k]; }
      } });
      win.fetch = async (url, init = {}) => {
        const u = String(url);
        const rpc = u.match(/\/rest\/v1\/rpc\/(\w+)/);
        if (rpc) {
          if (rpc[1] === "horarios_ocupados") return resposta(200, []);
          if (rpc[1] === "iniciar_agendamento") return resposta(200, JSON.stringify("ficha-1"));
          if (rpc[1] === "criar_agendamento") return resposta(200, opc.criar || { ok: true, id: "abc" });
        }
        const tab = u.match(/\/rest\/v1\/(\w+)\?/);
        if (tab) return resposta(200, TABELAS[tab[1]] ?? []);
        return resposta(404, "");
      };
    }
  });
  const win = dom.window, doc = win.document;
  for (let i = 0; i < 300 && !(win.Navalha && win.Navalha.agendamento && win.Navalha.idioma); i++) await dormir(25);
  if (!(win.Navalha && win.Navalha.agendamento)) throw new Error("página não montou");
  return { win, doc, erros, $: (id) => doc.getElementById(id), texto: () => norm(doc.body.textContent) };
}

/* Dicionários carregados direto do arquivo (para conferir cobertura sem navegador). */
function dicionario(arquivo) {
  const ctx = { window: {} }; ctx.window.Navalha = {}; ctx.Navalha = ctx.window.Navalha;
  vm.runInNewContext(fs.readFileSync(path.join(raiz, "scripts/idiomas", arquivo), "utf8"), ctx);
  return Object.values(ctx.Navalha.idiomas)[0];
}
const DICS = { en: dicionario("en.js"), es: dicionario("es.js"), "pt-PT": dicionario("pt-pt.js") };

/* Todos os textos fixos do index.html que precisam de tradução. */
function chavesDoHtml() {
  const doc = new JSDOM(fs.readFileSync(path.join(raiz, "index.html"), "utf8")).window.document;
  const SEL = 'script,style,noscript,option,select,textarea,[translate="no"]';
  const achados = new Set();
  (function v(el) {
    if (el.nodeType === 3) { const k = norm(el.data); if (k) achados.add(k); return; }
    if (el.nodeType !== 1 || el.matches(SEL)) return;
    for (const a of ["placeholder", "aria-label", "title", "alt"]) if (el.hasAttribute(a)) achados.add(norm(el.getAttribute(a)));
    if (el.hasAttribute("data-i18n-bloco")) { achados.add(norm(el.innerHTML)); return; }
    el.childNodes.forEach(v);
  })(doc.documentElement);
  return [...achados].filter((k) => k && /[A-Za-zÀ-ú]{2,}/.test(k) && k !== "Vecxo Barbearia" && k !== "Instagram" && !/^R\$/.test(k));
}

const cenarios = [
  ["Cobertura dos dicionários", async () => {
    const chaves = chavesDoHtml();
    for (const [cod, d] of Object.entries(DICS)) {
      const falta = chaves.filter((k) => !Object.prototype.hasOwnProperty.call(d.textos, k));
      chk(`I1 ${cod}: todo texto do index.html tem tradução`, falta.length === 0, falta.slice(0, 3).join(" | "));
      const vazios = Object.entries(d.textos).filter(([, v]) => !String(v).trim());
      chk(`I2 ${cod}: nenhuma tradução vazia`, vazios.length === 0);
    }
    const base = Object.keys(DICS.en.textos).sort().join("\n");
    chk("I3 os três dicionários têm exatamente as mesmas frases", Object.values(DICS).every((d) => Object.keys(d.textos).sort().join("\n") === base));
    // textos criados pelos scripts (precisam estar nos dicionários)
    const dinamicos = ["Sem preferência", "Escolha o horário", "Carregando horários…", "Manhã", "Tarde", "Noite", "Enviando…", "Escolha serviço, data e horário.",
      "Informe seu nome.", "Marque que leu e aceita os termos para agendar.", "Agendamento recebido.", "Não foi possível agendar agora. Tente de novo ou envie pelo WhatsApp.",
      "Obrigado pela avaliação! Ela aparece no site depois de aprovada pela barbearia.", "Link copiado", "Copiado", "Quero me candidatar", "Chamar no WhatsApp", "Aluguel de cadeira",
      "Horário indisponível. Escolha outro.", "Você já avaliou o seu último atendimento. Obrigado!"];
    for (const [cod, d] of Object.entries(DICS)) {
      const falta = dinamicos.filter((k) => !d.textos[k]);
      chk(`I4 ${cod}: mensagens criadas pelos scripts estão traduzidas`, falta.length === 0, falta.join(" | "));
    }
    // marcas HTML das traduções de blocos: mesmos links que o original
    const doc = new JSDOM(fs.readFileSync(path.join(raiz, "index.html"), "utf8")).window.document;
    const blocos = [...doc.querySelectorAll("[data-i18n-bloco]")].map((e) => norm(e.innerHTML));
    for (const [cod, d] of Object.entries(DICS)) {
      const ruim = blocos.filter((b) => {
        const h = (b.match(/href="[^"]+"/g) || []).join(); const t = (d.textos[b] || "").match(/href="[^"]+"/g) || [];
        const tags = (s) => (s.match(/<\/?(strong|em|a)\b/g) || []).sort().join();
        return h !== t.join() || tags(b) !== tags(d.textos[b] || "");
      });
      chk(`I5 ${cod}: blocos traduzidos mantêm negrito, ênfase e links`, ruim.length === 0, ruim.slice(0, 1).join("").slice(0, 80));
    }
  }],

  ["Trocar para inglês e voltar", async () => {
    const p = await abrir();
    const limpo = (h) => h.replace(/ class=""/g, ""); /* o menu deixa class="" depois de marcar o idioma ativo */
    chk("I9 a página termina de carregar os dados antes da comparação", await estabilizar(p));
    const antes = p.texto(), htmlAntes = limpo(p.doc.body.innerHTML);
    chk("I10 botão de idioma aparece (com JavaScript)", p.$("idiomaBtn").hidden === false);
    chk("I11 abre em português do Brasil", p.doc.documentElement.lang === "pt-BR" && p.$("idiomaBtn").getAttribute("aria-label") === "Escolher idioma");
    await p.win.Navalha.idioma.definir("en");
    chk("I12 lang da página vira en", p.doc.documentElement.lang === "en");
    chk("I13 abertura traduzida (bloco com <em>)", /Sharp cuts, razor-finished/.test(p.doc.querySelector("h1").textContent) && !!p.doc.querySelector("h1 em"), p.doc.querySelector("h1").innerHTML);
    chk("I14 menu traduzido", [...p.doc.querySelectorAll("#nav a")].map((a) => norm(a.textContent)).join(",").startsWith("Services,Barbers,Book,Information"), [...p.doc.querySelectorAll("#nav a")].map((a) => a.textContent).join(","));
    chk("I15 serviços criados pelos scripts foram traduzidos", /Men's haircut/.test(p.$("priceList").textContent) && /Scissors and clippers/.test(p.$("priceList").textContent));
    chk("I16 serviço sem tradução continua em português (nunca some)", /Hidratação Xpto/.test(p.$("priceList").textContent) && /Serviço novo, ainda sem tradução\./.test(p.$("priceList").textContent));
    chk("I17 equipe traduzida (bio, função, 'Atende:' e botão)", /Available: Mon to Sat/.test(p.$("team").textContent) && /Book with Julio/.test(p.$("team").textContent) && /Appointment-only service/.test(p.$("team").textContent), p.$("team").textContent.slice(0, 200));
    chk("I18 atributos traduzidos (placeholder e aria-label)", p.$("fName").getAttribute("placeholder") === "What should we call you?" && p.$("shareBtn").getAttribute("aria-label") === "Share the barbershop website");
    chk("I19 botão do seletor de serviço mostra o nome em inglês", /Choose|Men's haircut|No preference|Sem|Corte/.test(p.$("fService").parentNode.textContent) && /No preference/.test(p.$("fBarber").parentNode.textContent), p.$("fBarber").parentNode.textContent.slice(0, 120));
    chk("I19b botão do seletor: descrição e duração juntas ('descrição · 40 min') também traduzidas", /Scissors and clippers, finished with a razor\. · 40 min/.test(p.$("fService").parentNode.textContent), p.$("fService").parentNode.textContent.slice(0, 200));
    chk("I18b placeholder do comentário da avaliação (textarea) traduzido", p.$("avComentario").getAttribute("placeholder") === "Tell us how your visit went", p.$("avComentario").getAttribute("placeholder"));
    chk("I20 termos: frase com negrito no meio ficou inteira", /<strong>2 hours in advance<\/strong>/.test(p.$("termos").innerHTML));
    chk("I21 link dentro do bloco continua funcionando", p.doc.querySelector('.aceite a').getAttribute("href") === "#/termos" && /Terms of use/.test(p.doc.querySelector(".aceite a").textContent));
    await p.win.Navalha.idioma.definir("pt-BR");
    chk("I22 voltar ao português restaura o texto exatamente", p.texto() === antes, "diferença em: " + (() => { const a = p.texto(); let i = 0; while (i < a.length && a[i] === antes[i]) i++; return a.slice(i - 30, i + 40) + " <> " + antes.slice(i - 30, i + 40); })());
    chk("I23 voltar ao português restaura o HTML dos blocos", p.doc.querySelector("h1").innerHTML === "Corte na régua, barba na <em>navalha</em>");
    chk("I24 sem erros de script", p.erros.length === 0, p.erros.join("|"));
    chk("I25 HTML idêntico no início e depois da volta", limpo(p.doc.body.innerHTML) === htmlAntes, (() => { const a = limpo(p.doc.body.innerHTML); let i = 0; while (i < a.length && a[i] === htmlAntes[i]) i++; return a.slice(i - 40, i + 60) + " <> " + htmlAntes.slice(i - 40, i + 60); })());
  }],

  ["Espanhol e português de Portugal", async () => {
    const p = await abrir();
    await p.win.Navalha.idioma.definir("es");
    chk("I30 espanhol: lang es e textos", p.doc.documentElement.lang === "es" && /Servicios/.test(p.$("nav").textContent) && /Reserva tu hora/.test(p.$("agendar").textContent));
    await p.win.Navalha.idioma.definir("pt-PT");
    chk("I31 Portugal: lang pt-PT e vocabulário próprio", p.doc.documentElement.lang === "pt-PT" && /Marcar hora/.test(p.doc.querySelector(".header-cta").textContent) && /telemóvel/.test(p.$("agendar").textContent) && /Contacto/.test(p.$("nav").textContent));
    chk("I32 Portugal: serviços traduzidos (Degradé, bálsamo)", /Tesoura e máquina, com acabamento à navalha/.test(p.$("priceList").textContent));
    chk("I33 sem erros de script", p.erros.length === 0, p.erros.join("|"));
  }],

  ["Escolha lembrada", async () => {
    const p = await abrir({ idioma: "en" });
    const ok = await esperar(() => /Services/.test(p.$("nav").textContent) && /Men's haircut/.test(p.$("priceList").textContent));
    chk("I40 abre já no idioma escolhido da visita anterior", ok && p.doc.documentElement.lang === "en", p.$("nav").textContent);
    p.$("idiomaBtn").click();
    chk("I41 menu abre e marca o idioma atual", !p.$("idiomaMenu").hidden && p.$("idiomaMenu").querySelector('[data-idioma="en"]').getAttribute("aria-pressed") === "true");
    p.$("idiomaMenu").querySelector('[data-idioma="es"]').click();
    await esperar(() => p.doc.documentElement.lang === "es");
    chk("I42 escolher no menu troca o idioma, fecha o menu e guarda", p.doc.documentElement.lang === "es" && p.$("idiomaMenu").hidden && p.win.localStorage.getItem("vecxo-idioma") === "es");
    const q = await abrir({ idioma: "klingon" });
    chk("I43 idioma guardado inválido volta ao português", q.doc.documentElement.lang === "pt-BR");
  }],

  ["Textos criados depois (formulário e mensagens)", async () => {
    const p = await abrir();
    await p.win.Navalha.idioma.definir("en");
    const ev = (el, t) => el.dispatchEvent(new p.win.Event(t, { bubbles: true }));
    p.$("fService").value = "corte"; ev(p.$("fService"), "change");
    p.$("fDate").value = proximoDia(true); ev(p.$("fDate"), "change");
    await esperar(() => /closed on Sunday/.test(p.$("formWarn").textContent));
    chk("I50 aviso de dia fechado em inglês", /The barbershop is closed on Sunday\. Choose another day\./.test(p.$("formWarn").textContent), p.$("formWarn").textContent);
    p.$("fDate").value = proximoDia(); ev(p.$("fDate"), "change");
    await esperar(() => p.$("fTime").options.length > 1);
    chk("I51 data do resumo em inglês (ex.: Mon, Dec 1)", /^(Mon|Tue|Wed|Thu|Fri|Sat), [A-Z][a-z]{2} \d{1,2}$/.test(p.$("sDate").textContent), p.$("sDate").textContent);
    chk("I52 resumo: 'Sem preferência' em inglês", p.$("sBarber").textContent === "No preference", p.$("sBarber").textContent);
    p.$("fTime").value = p.$("fTime").options[1].value; ev(p.$("fTime"), "change");
    p.$("fName").value = "Maria Silva"; ev(p.$("fName"), "input");
    p.$("fPhone").value = "(69) 99273-6701"; ev(p.$("fPhone"), "input");
    const hrefAntes = p.$("waBtn").getAttribute("href");
    chk("I53 a mensagem do WhatsApp para a barbearia continua em português", /text=Ol%C3%A1!/.test(hrefAntes) && /agendar/.test(decodeURIComponent(hrefAntes)), hrefAntes.slice(0, 120));
    p.$("fAceite").checked = true;
    p.$("bookForm").dispatchEvent(new p.win.Event("submit", { cancelable: true, bubbles: true }));
    const fim = await esperar(() => !p.$("bookDone").hidden, 12000);
    chk("I54 mensagem de sucesso em inglês, com data e hora", fim && /^Request sent for .+ at \d{2}:\d{2}\. The barbershop will confirm with you on WhatsApp\.$/.test(p.$("bookDone").textContent), p.$("bookDone").textContent);
    p.$("fName").value = ""; p.$("bookForm").dispatchEvent(new p.win.Event("submit", { cancelable: true, bubbles: true }));
    await esperar(() => /Choose a service|Enter your name/.test(p.$("formWarn").textContent));
    chk("I55 erro de validação em inglês", /Enter your name\.|Choose a service, date and time\./.test(p.$("formWarn").textContent), p.$("formWarn").textContent);
    await p.win.Navalha.idioma.definir("pt-BR");
    chk("I56 ao voltar, as mensagens criadas pelos scripts voltam ao português", /Informe seu nome\.|Escolha serviço/.test(p.$("formWarn").textContent) && p.$("sBarber").textContent === "Sem preferência", p.$("formWarn").textContent + " / " + p.$("sBarber").textContent);
    chk("I57 sem erros de script", p.erros.length === 0, p.erros.join("|"));
  }],

  ["Botão sem dicionário (falha de rede)", async () => {
    const p = await abrir();
    fs.rmSync(path.join(site, "scripts/idiomas/es.js"));
    await p.win.Navalha.idioma.definir("es");
    chk("I60 se o dicionário não carregar, o site continua em português", p.doc.documentElement.lang === "pt-BR" && /Serviços/.test(p.$("nav").textContent) && p.win.localStorage.getItem("vecxo-idioma") === null);
  }]
];

for (const [nome, fn] of cenarios) { /* em fila: o último cenário apaga um dicionário da cópia do site */
  try { await fn(); } catch (e) { chk(nome + ": o cenário quebrou: " + e.message, false, e.stack); }
}
resultados.sort((a, b) => parseInt(a.nome.slice(1)) - parseInt(b.nome.slice(1)));
for (const r of resultados) console.log((r.ok ? "PASS" : "FAIL") + " | " + r.nome + (r.ok || !r.extra ? "" : " [" + r.extra + "]"));
const f = resultados.filter((r) => !r.ok).length;
console.log(`PASS: ${resultados.length - f}   FAIL: ${f}`);
process.exit(f ? 1 : 0);
