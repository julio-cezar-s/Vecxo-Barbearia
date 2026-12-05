/* Testes do formulário de agendamento (scripts/secoes/agendamento.js) num navegador simulado (jsdom),
   com um Supabase falso. Rodar: npm install && npm run teste */
import { JSDOM } from "jsdom";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const resultados = [];
const chk = (nome, cond, extra = "") => resultados.push({ nome, ok: !!cond, extra });
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/* Cópia do site com URL/chave falsas (o supabase-config.js verdadeiro fica vazio no repositório). */
const site = fs.mkdtempSync(path.join(os.tmpdir(), "vecxo-site-"));
for (const item of ["index.html", "estilos", "scripts", "imagens"]) fs.cpSync(path.join(raiz, item), path.join(site, item), { recursive: true });
fs.writeFileSync(path.join(site, "scripts/dados/supabase-config.js"),
  'window.Navalha = window.Navalha || {}; Navalha.supabase = { url: "https://falso.supabase.co", chave: "chave-falsa" };');

const SERVICOS = [{ id: "corte", nome: "Corte", categoria: "cabelo", descricao: "", duracao_min: 40, preco: 45, ordem: 1 }];
const BARBEIROS = [
  { id: "julio-cezar", nome: "Julio Cezar", funcao: "Barbeiro", bio: "", especialidades: [], dias: "Seg a sáb", ordem: 1 },
  { id: "cayna", nome: "Caynã Alves", funcao: "Barbeiro", bio: "", especialidades: [], dias: "Seg a sáb", ordem: 2 }
];
const HORARIOS = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dia_semana: d, abre: d === 0 ? null : 9, fecha: d === 0 ? null : 19 }));
const TABELAS = {
  configuracao: [{ id: 1, email: "", instagram: "", endereco: "", referencia: "", fuso_horario: "America/Porto_Velho" }],
  contatos: [], horarios: HORARIOS, categorias: [{ id: "cabelo", nome: "Cabelo", ordem: 1 }], servicos: SERVICOS, barbeiros: BARBEIROS
};

function proximoDiaUtil() {
  const d = new Date(); d.setDate(d.getDate() + 10);
  while (d.getDay() === 0) d.setDate(d.getDate() + 1);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

/* Abre o site com um Supabase falso. opc.tabelas: troca dados; opc.rpc(nome, corpo, n): decide a resposta. */
async function abrir(opc = {}) {
  const chamadas = [];
  const errosScript = [];
  let nFicha = 0;
  const resposta = (status, corpo) => ({ ok: status >= 200 && status < 300, status, text: async () => (typeof corpo === "string" ? corpo : JSON.stringify(corpo)) });

  const dom = new JSDOM(fs.readFileSync(path.join(site, "index.html"), "utf8"), {
    url: "file://" + site + "/index.html" + (opc.hash || ""), runScripts: "dangerously", resources: "usable", pretendToBeVisual: true,
    beforeParse(win) {
      win.addEventListener("error", (e) => errosScript.push(String(e.message)));
      win.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
      win.matchMedia = win.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
      win.scrollTo = () => {}; win.Element.prototype.scrollIntoView = () => {};
      if (opc.antes) opc.antes(win);
      if (opc.agora) { // congela "agora" (para testar o fuso)
        const Real = win.Date; const t0 = new Real(opc.agora).getTime();
        win.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(t0); } static now() { return t0; } };
      }
      win.fetch = async (url, init = {}) => {
        const u = String(url);
        const rpc = u.match(/\/rest\/v1\/rpc\/(\w+)/);
        if (rpc) {
          const corpo = init.body ? JSON.parse(init.body) : {};
          chamadas.push({ nome: rpc[1], corpo, t: Date.now() });
          if (rpc[1] === "horarios_ocupados") return resposta(200, opc.ocupados ? opc.ocupados(corpo) : []);
          if (rpc[1] === "iniciar_agendamento") return resposta(200, JSON.stringify("ficha-" + ++nFicha));
          if (rpc[1] === "resumo_avaliacoes") {
            if (opc.resumo === undefined || opc.resumo === "FALHA") return resposta(opc.resumo ? 500 : 404, { message: opc.resumo ? "boom" : "not found" });
            return resposta(200, opc.resumo);
          }
          if (rpc[1] === "enviar_avaliacao") {
            const r = opc.avaliar ? await opc.avaliar(corpo) : { status: 200, corpo: { ok: true } };
            if (r === "REDE") throw new TypeError("Failed to fetch");
            return resposta(r.status, r.corpo);
          }
          if (rpc[1] === "criar_agendamento") {
            const n = chamadas.filter((c) => c.nome === "criar_agendamento").length;
            const r = opc.criar ? await opc.criar(corpo, n) : { status: 200, corpo: { ok: true, id: "abc" } };
            if (r === "REDE") throw new TypeError("Failed to fetch");
            return resposta(r.status, r.corpo);
          }
        }
        const tab = u.match(/\/rest\/v1\/(\w+)\?/);
        if (tab) {
          if (opc.tabelasFalham || opc.falhaTabela === tab[1]) return resposta(500, { message: "boom" });
          const dados = (opc.tabelas || {})[tab[1]] ?? TABELAS[tab[1]];
          return resposta(200, dados);
        }
        return resposta(404, "");
      };
    }
  });
  const win = dom.window; const doc = win.document;
  for (let i = 0; i < 200 && !(win.Navalha && win.Navalha.agendamento); i++) await dormir(25);
  if (!(win.Navalha && win.Navalha.agendamento)) throw new Error("página não montou o agendamento");
  return { win, doc, chamadas, errosScript, $: (id) => doc.getElementById(id) };
}

/* Preenche o formulário como um cliente. */
async function preencher(p, { nome = "Maria Silva", fone = "(69) 99273-6701", dia = proximoDiaUtil(), barbeiro = "qualquer", isca = "", aceite = true } = {}) {
  const ev = (el, t) => el.dispatchEvent(new p.win.Event(t, { bubbles: true }));
  p.$("fService").value = "corte"; ev(p.$("fService"), "change");
  p.$("fBarber").value = barbeiro; ev(p.$("fBarber"), "change");
  p.$("fDate").value = dia; ev(p.$("fDate"), "change");
  for (let i = 0; i < 100 && p.$("fTime").options.length < 2; i++) await dormir(20);
  p.$("fTime").value = p.$("fTime").options[1].value; ev(p.$("fTime"), "change");
  p.$("fName").value = nome; p.$("fPhone").value = fone; p.$("fSite").value = isca;
  ev(p.$("fName"), "input"); ev(p.$("fPhone"), "input");
  p.$("fAceite").checked = aceite;
}
const enviar = (p) => p.$("bookForm").dispatchEvent(new p.win.Event("submit", { cancelable: true, bubbles: true }));
async function esperar(cond, ms = 15000) { const t = Date.now(); while (Date.now() - t < ms) { if (cond()) return true; await dormir(30); } return false; }
const ocupado = (p) => p.$("bookBtn").disabled;
const termina = (p) => esperar(() => p.$("bookDone").hidden === false || (p.$("formWarn").textContent && p.$("formWarn").textContent !== "Enviando…"));
const criacoes = (p) => p.chamadas.filter((c) => c.nome === "criar_agendamento");
const RAW = /null value|violates|constraint|relation|syntax|sqlstate|duplicate key|PGRST|JWT|permission denied|TypeError|Failed to fetch|boom|Error/i;

const cenarios = [
  ["Fluxo normal", async () => {
    const p = await abrir(); await preencher(p); const t0 = Date.now(); enviar(p); await termina(p);
    const c = criacoes(p)[0];
    chk("S1 envia p_ficha emitida pelo servidor", c && /^ficha-\d+$/.test(c.corpo.p_ficha));
    chk("S2 envia os campos certos (serviço, nome, telefone só dígitos, p_site vazio)", c.corpo.p_servico === "corte" && c.corpo.p_nome === "Maria Silva" && c.corpo.p_telefone === "69992736701" && c.corpo.p_site === "");
    chk("S3 'sem preferência' vai como null", c.corpo.p_barbeiro === null);
    chk("S4 mostra mensagem de sucesso", !p.$("bookDone").hidden && /Pedido enviado/.test(p.$("bookDone").textContent));
    const emitida = p.chamadas.findIndex((x) => x.nome === "iniciar_agendamento");
    chk("S6 pediu a ficha ao abrir a página (antes do envio)", emitida >= 0 && emitida < p.chamadas.findIndex((x) => x.nome === "criar_agendamento"));
    await esperar(() => p.chamadas.filter((x) => x.nome === "iniciar_agendamento").length >= 2);
    chk("S7 pede ficha nova depois do envio (ficha é de uso único)", p.chamadas.filter((x) => x.nome === "iniciar_agendamento").length >= 2);
  }],
  ["Espera mínima", async () => {
    const p = await abrir(); await preencher(p); enviar(p); await esperar(() => criacoes(p).length === 1);
    const c = criacoes(p)[0];
    const emissao = p.chamadas.find((x) => x.nome === "iniciar_agendamento" && x.t).t; // ficha-1 foi a usada
    chk("S8 envio só sai >= 3,2 s depois de a ficha ter sido emitida (o servidor exige 3 s)", c.corpo.p_ficha === "ficha-1" && c.t - emissao >= 3200, (c.t - emissao) + " ms");
  }],
  ["Ficha recusada: repete sozinho", async () => {
    const p = await abrir({ criar: (c, n) => n === 1 ? { status: 200, corpo: { ok: false, codigo: "ficha", mensagem: "A página ficou aberta por muito tempo. Atualize e tente de novo." } } : { status: 200, corpo: { ok: true, id: "x" } } });
    await preencher(p); enviar(p); await termina(p);
    chk("S9 repete com ficha nova e dá certo, sem avisar o cliente", criacoes(p).length === 2 && criacoes(p)[0].corpo.p_ficha !== criacoes(p)[1].corpo.p_ficha && !p.$("bookDone").hidden && p.$("formWarn").textContent === "");
  }],
  ["Horário indisponível", async () => {
    const p = await abrir({ criar: () => ({ status: 200, corpo: { ok: false, codigo: "indisponivel", mensagem: "Horário indisponível. Escolha outro." } }) });
    await preencher(p); enviar(p); await termina(p);
    chk("S10 mostra a mensagem do servidor", p.$("formWarn").textContent === "Horário indisponível. Escolha outro.");
    chk("S11 não mostra sucesso", p.$("bookDone").hidden);
    chk("S12 recarrega horários ocupados do dia", p.chamadas.filter((c) => c.nome === "horarios_ocupados").length >= 2);
    chk("S13 botão volta a ficar disponível", !p.$("bookBtn").disabled);
  }],
  ["Limite de spam (mensagem do servidor)", async () => {
    const msg = "Muitas tentativas em pouco tempo. Aguarde alguns minutos ou chame a barbearia no WhatsApp.";
    const p = await abrir({ criar: () => ({ status: 200, corpo: { ok: false, codigo: "limite", mensagem: msg } }) });
    await preencher(p); enviar(p); await termina(p);
    chk("S14 mostra aviso de limite e manda para o WhatsApp", p.$("formWarn").textContent === msg);
  }],
  ["Erro técnico do banco (400 com texto cru)", async () => {
    const p = await abrir({ criar: () => ({ status: 400, corpo: { code: "23502", message: 'null value in column "inicio" of relation "agendamentos" violates not-null constraint' } }) });
    await preencher(p); enviar(p); await termina(p);
    const t = p.$("formWarn").textContent;
    chk("S15 400 com erro cru: cliente vê só o aviso genérico", t === "Não foi possível agendar agora. Tente de novo ou envie pelo WhatsApp." && !RAW.test(t), t);
  }],
  ["Erro 500", async () => {
    const p = await abrir({ criar: () => ({ status: 500, corpo: { message: "boom internal" } }) });
    await preencher(p); enviar(p); await termina(p);
    chk("S16 500: aviso genérico, sem texto técnico", /Não foi possível agendar agora/.test(p.$("formWarn").textContent) && !RAW.test(p.$("formWarn").textContent));
  }],
  ["Função inexistente (404 PGRST202)", async () => {
    const p = await abrir({ criar: () => ({ status: 404, corpo: { code: "PGRST202", message: "Could not find the function public.criar_agendamento" } }) });
    await preencher(p); enviar(p); await termina(p);
    chk("S17 404/PGRST: aviso genérico", /Não foi possível agendar agora/.test(p.$("formWarn").textContent) && !RAW.test(p.$("formWarn").textContent));
  }],
  ["Sem rede", async () => {
    const p = await abrir({ criar: () => "REDE" });
    await preencher(p); enviar(p); await termina(p);
    chk("S18 falha de rede: aviso genérico (sem 'Failed to fetch')", /Não foi possível agendar agora/.test(p.$("formWarn").textContent) && !RAW.test(p.$("formWarn").textContent));
    chk("S19 após falha o botão volta a funcionar", !p.$("bookBtn").disabled);
  }],
  ["Resposta estranha (200 com texto)", async () => {
    const p = await abrir({ criar: () => ({ status: 200, corpo: '"qualquer coisa"' }) });
    await preencher(p); enviar(p); await termina(p);
    chk("S20 resposta fora do formato: aviso genérico e sem sucesso falso", /Não foi possível agendar agora/.test(p.$("formWarn").textContent) && p.$("bookDone").hidden);
  }],
  ["Código 'erro' com texto técnico", async () => {
    const p = await abrir({ criar: () => ({ status: 200, corpo: { ok: false, codigo: "erro", mensagem: "ERROR: relation foo violates constraint" } }) });
    await preencher(p); enviar(p); await termina(p);
    chk("S21 mesmo que o servidor mande texto com 'erro', o cliente mostra o genérico", !RAW.test(p.$("formWarn").textContent) && /Não foi possível agendar agora/.test(p.$("formWarn").textContent));
  }],
  ["Duplo clique", async () => {
    const p = await abrir(); await preencher(p); enviar(p); enviar(p); enviar(p); await termina(p); await dormir(300);
    chk("S22 vários cliques = 1 só pedido", criacoes(p).length === 1);
  }],
  ["Campo-isca", async () => {
    const p = await abrir({ criar: (c) => ({ status: 200, corpo: { ok: true, id: null } }) });
    await preencher(p, { isca: "http://spam.example" }); enviar(p); await termina(p);
    chk("S23 isca preenchida vai ao servidor em p_site (para ele registrar o robô)", criacoes(p)[0] && criacoes(p)[0].corpo.p_site === "http://spam.example");
    chk("S24 robô vê 'recebido' e nada que o denuncie", /Agendamento recebido/.test(p.$("bookDone").textContent));
  }],
  ["Validação local", async () => {
    const p = await abrir(); await preencher(p, { nome: "A" }); enviar(p); await dormir(200);
    chk("S25 nome curto: não chama o servidor", criacoes(p).length === 0 && p.$("formWarn").textContent === "Informe seu nome.");
    await preencher(p, { fone: "123" }); enviar(p); await dormir(200);
    chk("S26 telefone curto: não chama o servidor e mostra 'número incorreto'", criacoes(p).length === 0 && !p.$("erroTelefone").hidden && /incorreto/.test(p.$("erroTelefone").textContent));
  }],
  ["Telefone: só número brasileiro real", async () => {
    const p = await abrir();
    const digitar = (v) => { p.$("fPhone").value = v; p.$("fPhone").dispatchEvent(new p.win.Event("input", { bubbles: true })); };
    const erro = () => !p.$("erroTelefone").hidden && /incorreto/.test(p.$("erroTelefone").textContent);
    const vermelho = () => p.$("fPhone").classList.contains("invalido") && p.$("fPhone").getAttribute("aria-invalid") === "true";

    digitar("69");
    chk("T1 enquanto digita o começo, não reclama ainda", p.$("erroTelefone").hidden);
    digitar("abc");
    chk("T2 letras: 'número incorreto' na hora, campo vermelho", erro() && vermelho());
    digitar("6999a273670");
    chk("T3 letra no meio do número: incorreto", erro());
    digitar("(00) 99273-6701");
    chk("T4 DDD que não existe: incorreto", erro());
    digitar("(69) 99999-9999");
    chk("T5 número repetido: incorreto", erro());
    digitar("(69) 12345-6789");
    chk("T6 celular sem 9 na frente: incorreto", erro());
    digitar("69 8415-9277");
    chk("T7 10 dígitos começando com 8 (celular antigo): incorreto", erro());
    digitar("(69) 99273-67012");
    chk("T8 dígito a mais: incorreto", erro());
    digitar("(69) 99273-6701");
    chk("T9 celular certo: some o erro e o vermelho", p.$("erroTelefone").hidden && !p.$("fPhone").classList.contains("invalido") && p.$("fPhone").getAttribute("aria-invalid") === "false");
    digitar("+55 (69) 99273-6701");
    chk("T10 com +55: aceito", p.$("erroTelefone").hidden);
    digitar("69 3441-2345");
    chk("T11 fixo com DDD: aceito", p.$("erroTelefone").hidden);
    digitar("+1 69 99273-6701");
    chk("T12 outro país: incorreto", erro());
    digitar("   ");
    chk("T13 vazio enquanto digita: não reclama", p.$("erroTelefone").hidden);

    await preencher(p, { fone: "abc" }); enviar(p); await dormir(200);
    chk("T14 enviar com letras: não chama o servidor e mostra o erro vermelho", criacoes(p).length === 0 && erro());
    await preencher(p, { fone: "" }); enviar(p); await dormir(200);
    chk("T15 enviar sem telefone: pede o telefone, não chama o servidor", criacoes(p).length === 0 && /telefone/.test(p.$("erroTelefone").textContent) && !p.$("erroTelefone").hidden);
    await preencher(p, { fone: "+55 69 99273-6701" }); enviar(p); await termina(p);
    chk("T16 +55 é enviado ao servidor só com DDD e número", criacoes(p).length === 1 && criacoes(p)[0].corpo.p_telefone === "69992736701");
  }],
  ["Compartilhar o site", async () => {
    const SITE = "https://vecxo-barbearia.juliocezar.workers.dev/";
    const def = (win, nome, valor) => Object.defineProperty(win.navigator, nome, { value: valor, configurable: true });
    const clicar = (p) => p.$("shareBtn").dispatchEvent(new p.win.Event("click", { bubbles: true }));
    const aviso = (p) => (p.doc.querySelector(".toast") || {}).textContent || "";

    let p = await abrir();
    chk("H1 botão de compartilhar existe no cabeçalho, com nome acessível", !!p.$("shareBtn") && /Compartilhar/.test(p.$("shareBtn").getAttribute("aria-label")));

    let dados = null;
    p = await abrir({ antes: (w) => def(w, "share", async (d) => { dados = d; }) });
    clicar(p); await dormir(50);
    chk("H2 com menu de compartilhar do aparelho: manda título, texto e o link público do site", dados && dados.url === SITE && /Vecxo/.test(dados.title) && /agende/.test(dados.text));

    let copiado = null;
    p = await abrir({ antes: (w) => def(w, "clipboard", { writeText: async (t) => { copiado = t; } }) });
    clicar(p); await dormir(50);
    chk("H3 sem menu de compartilhar (app/computador): copia o link e avisa 'Link copiado'", copiado === SITE && aviso(p) === "Link copiado");

    copiado = null;
    p = await abrir({ antes: (w) => { def(w, "share", async () => { const e = new Error("fechou"); e.name = "AbortError"; throw e; }); def(w, "clipboard", { writeText: async (t) => { copiado = t; } }); } });
    clicar(p); await dormir(50);
    chk("H4 pessoa fecha o menu de compartilhar: nada é copiado e nenhum aviso", copiado === null && aviso(p) === "");

    copiado = null;
    p = await abrir({ antes: (w) => { def(w, "share", async () => { throw new Error("não suportado"); }); def(w, "clipboard", { writeText: async (t) => { copiado = t; } }); } });
    clicar(p); await dormir(50);
    chk("H5 compartilhar falha de verdade: cai para copiar o link", copiado === SITE && aviso(p) === "Link copiado");

    p = await abrir({ antes: (w) => { def(w, "clipboard", undefined); w.document.execCommand = () => false; } });
    clicar(p); await dormir(50);
    chk("H6 nem copiar funciona: mostra o link na tela para a pessoa copiar", aviso(p).includes(SITE));

    p = await abrir({ antes: (w) => { def(w, "clipboard", undefined); w.document.execCommand = (c) => c === "copy"; } });
    clicar(p); await dormir(50);
    chk("H7 sem clipboard moderno: usa o comando antigo de copiar", aviso(p) === "Link copiado");
  }],
  ["Vagas (Trabalhe conosco)", async () => {
    const WHATS = [{ id: "w1", rotulo: "Julio", tipo: "whatsapp", numero: "5569992736701", exibicao: "(69) 99273-6701", principal: true, ordem: 1 }];
    const v = (id, titulo, modelo, extra = {}) => ({ id, titulo, modelo, modelo_texto: "", descricao: "", requisitos: "", ativo: true, ordem: 1, ...extra });
    const cartoes = (p) => [...p.doc.querySelectorAll("#listaVagas .vaga")];

    let p = await abrir({ tabelas: { contatos: WHATS } });
    chk("V1 sem vagas: seção, menu e rodapé escondidos", p.$("vagas").hidden && p.$("navVagas").hidden && p.$("rodapeVagas").hidden && cartoes(p).length === 0);

    p = await abrir({ tabelas: { contatos: WHATS, vagas: [
      v("a", "Barbeiro", "cadeira", { requisitos: "Experiência com degradê" }),
      v("b", "Auxiliar", "comissao"),
      v("c", "Barbeiro parceiro", "outro", { modelo_texto: "Parceria", descricao: "Combinamos a divisão." }),
      v("d", "Rascunho antigo", "fixo", { ativo: false })
    ] } });
    const txt = (el) => el.textContent;
    chk("V2 seção, menu e rodapé aparecem com vaga anunciada", !p.$("vagas").hidden && !p.$("navVagas").hidden && !p.$("rodapeVagas").hidden);
    chk("V3 mostra 3 vagas e ignora a desligada", cartoes(p).length === 3 && !p.$("listaVagas").textContent.includes("Rascunho antigo"));
    chk("V4 cadeira: nome do modelo e explicação da mensalidade, sem valor", /Aluguel de cadeira/.test(txt(cartoes(p)[0])) && /mensalidade/.test(txt(cartoes(p)[0])) && /a combinar/.test(txt(cartoes(p)[0])) && !/R\$/.test(txt(cartoes(p)[0])));
    chk("V5 comissão e 'outro' (nome escrito pelo admin + descrição)", /Comissão/.test(txt(cartoes(p)[1])) && /Parceria/.test(txt(cartoes(p)[2])) && /Combinamos a divisão/.test(txt(cartoes(p)[2])));
    chk("V6 requisitos aparecem em 'O que procuramos'", /O que procuramos: Experiência com degradê/.test(txt(cartoes(p)[0])));
    const link = cartoes(p)[0].querySelector("a.btn.primary");
    chk("V7 botão leva ao WhatsApp principal com a vaga na mensagem", link && link.href.startsWith("https://wa.me/5569992736701?text=") && decodeURIComponent(link.href.split("text=")[1]).includes("Barbeiro (Aluguel de cadeira)"));

    p = await abrir({ tabelas: { contatos: [{ ...WHATS[0], principal: false }], vagas: [v("a", "Barbeiro", "fixo")] } });
    chk("V8 sem WhatsApp principal: botão vira 'Ver contatos' (#contato)", cartoes(p).length === 1 && /Ver contatos/.test(txt(cartoes(p)[0])) && cartoes(p)[0].querySelector("a").getAttribute("href") === "#contato");

    p = await abrir({ tabelas: { contatos: WHATS, vagas: [v("a", "<img src=x onerror=alert(1)>Barbeiro", "comissao", { descricao: "<b>negrito</b>" })] } });
    chk("V9 texto com HTML vira texto, nunca elemento", cartoes(p).length === 1 && !p.$("listaVagas").querySelector("img, b") && /<img/.test(txt(cartoes(p)[0])));

    p = await abrir({ tabelas: { contatos: WHATS, vagas: [v("a", "Barbeiro", "outro", { modelo_texto: "" })] } });
    chk("V10 modelo 'outro' sem nome é ignorado e a seção continua escondida", p.$("vagas").hidden && cartoes(p).length === 0);

    p = await abrir({ falhaTabela: "vagas", tabelas: { contatos: WHATS } });
    chk("V11 consulta de vagas falha: site abre normal (serviços carregam) e seção escondida", p.$("fService").options.length >= 1 && p.$("vagas").hidden && p.errosScript.length === 0);

    p = await abrir({ tabelasFalham: true });
    chk("V12 banco fora do ar: site abre e seção de vagas escondida", p.$("vagas").hidden && p.errosScript.length === 0);
  }],
  ["Configuração ausente no banco (linha não existe)", async () => {
    const p = await abrir({ tabelas: { configuracao: [] } });
    chk("S27 site abre e monta o formulário sem configuração no banco", p.$("fService").options.length >= 1);
    chk("S28 data inicial preenchida", /^\d{4}-\d{2}-\d{2}$/.test(p.$("fDate").value));
    await preencher(p); enviar(p); await termina(p);
    chk("S29 agenda normalmente sem a linha de configuração", !p.$("bookDone").hidden);
  }],
  ["Fuso inválido na configuração", async () => {
    const p = await abrir({ tabelas: { configuracao: [{ id: 1, email: "", instagram: "", endereco: "", referencia: "", fuso_horario: "Lugar/Nenhum" }] }, ocupados: () => [{ barbeiro_id: "cayna", inicio: new Date().toISOString(), fim: new Date().toISOString() }] });
    chk("S30 fuso inválido não derruba a página", p.$("fService").options.length >= 1 && /^\d{4}-\d{2}-\d{2}$/.test(p.$("fDate").value));
    chk("S30b fuso inválido é trocado pelo padrão (America/Porto_Velho) em todas as seções", p.win.Navalha.config.fusoHorario === "America/Porto_Velho");
    chk("S30c bloco 'aberto agora' continuou funcionando", !!p.doc.querySelector("#horarios") && p.errosScript.length === 0, p.errosScript.join(" | "));
  }],
  ["Banco fora do ar na abertura", async () => {
    const p = await abrir({ tabelasFalham: true });
    chk("S31 sem banco, usa dados do configuracao.js e a página monta", p.$("fService").options.length >= 1);
  }],
  ["Avaliações", async () => {
    const APROV = [
      { barbeiro_id: "julio-cezar", servico_id: "corte", nome: "João", nota_barbeiro: 5, nota_servico: 4, comentario: "Corte perfeito <b>x</b>", criado_em: "2026-11-01T10:00:00Z" },
      { barbeiro_id: "julio-cezar", servico_id: "corte", nome: "Pedro", nota_barbeiro: 4, nota_servico: 5, comentario: "", criado_em: "2026-11-02T10:00:00Z" }
    ];
    const pronto = (p) => esperar(() => p.win.Navalha.avaliacoes !== undefined || p.$("avaliacoes"), 3000).then(() => dormir(150));
    const ev = (p, el, t) => el.dispatchEvent(new p.win.Event(t, { bubbles: true }));
    const form = async (p, fone, nb, ns, com = "") => {
      p.$("abrirAvaliar").click();
      p.$("avTel").value = fone; ev(p, p.$("avTel"), "input");
      if (nb) p.$("avBarbeiro").querySelectorAll(".estrela")[nb - 1].click();
      if (ns) p.$("avServico").querySelectorAll(".estrela")[ns - 1].click();
      p.$("avComentario").value = com;
      p.$("formAvaliar").dispatchEvent(new p.win.Event("submit", { cancelable: true, bubbles: true }));
      await dormir(200);
    };
    const sem = await abrir(); await pronto(sem);
    chk("S34 sem a tabela de avaliações, a seção fica escondida", sem.$("avaliacoes").hidden === true && sem.errosScript.length === 0, sem.errosScript.join("|"));
    const falha = await abrir({ falhaTabela: "avaliacoes" }); await pronto(falha);
    chk("S35 consulta de avaliações falhando não derruba o site", falha.$("avaliacoes").hidden === true && falha.$("fService").options.length >= 1);

    const p = await abrir({ tabelas: { avaliacoes: APROV } }); await pronto(p);
    chk("S36 com avaliações aprovadas a seção aparece e o link do rodapé também", !p.$("avaliacoes").hidden && !p.$("rodapeAvaliacoes").hidden);
    chk("S37 só avaliações com comentário viram depoimento", p.doc.querySelectorAll(".depoimento").length === 1);
    chk("S38 comentário é mostrado como texto (sem HTML)", p.doc.querySelector(".depoimento-texto").textContent.includes("<b>x</b>") && !p.doc.querySelector(".depoimento b"));
    const nota = p.doc.querySelector(".pro-nota");
    chk("S39 média do barbeiro aparece no cartão (4,5 · 2 avaliações)", nota && nota.textContent.includes("4,5") && nota.textContent.includes("2 avaliações"), nota && nota.textContent);
    chk("S40 barbeiro sem avaliação não mostra média", p.doc.querySelectorAll(".pro-nota").length === 1);

    await form(p, "123", 5, 5);
    chk("S41 telefone inválido: mensagem vermelha e nada é enviado", !p.$("avErroTel").hidden && p.chamadas.filter((c) => c.nome === "enviar_avaliacao").length === 0);
    const q = await abrir({ tabelas: { avaliacoes: APROV } }); await pronto(q);
    await form(q, "(69) 99273-6701", 0, 0);
    chk("S42 sem notas: pede as notas e não envia", !q.$("avErro").hidden && q.chamadas.filter((c) => c.nome === "enviar_avaliacao").length === 0);
    await form(p, "(69) 99273-6701", 5, 4, "Muito bom");
    const env = p.chamadas.filter((c) => c.nome === "enviar_avaliacao");
    chk("S43 envio correto chama o banco com dígitos e notas", env.length === 1 && env[0].corpo.p_telefone === "69992736701" && env[0].corpo.p_nota_barbeiro === 5 && env[0].corpo.p_nota_servico === 4 && env[0].corpo.p_comentario === "Muito bom", JSON.stringify(env[0] && env[0].corpo));
    chk("S44 sucesso mostra agradecimento e limpa o formulário", !p.$("avOk").hidden && p.$("avComentario").value === "" && !p.$("avEnviar").disabled);

    const r = await abrir({ tabelas: { avaliacoes: APROV }, avaliar: () => ({ status: 200, corpo: { ok: false, codigo: "sem_atendimento", mensagem: "Não encontramos um atendimento concluído com esse telefone." } }) }); await pronto(r);
    await form(r, "(69) 99273-6701", 5, 5);
    chk("S45 recusa do servidor mostra a mensagem dele", r.$("avErro").textContent.startsWith("Não encontramos"));
    const rd = await abrir({ tabelas: { avaliacoes: APROV }, avaliar: () => "REDE" }); await pronto(rd);
    await form(rd, "(69) 99273-6701", 5, 5);
    chk("S46 falha de rede mostra mensagem genérica, sem detalhe técnico", rd.$("avErro").textContent.length > 0 && !RAW.test(rd.$("avErro").textContent) && !rd.$("avEnviar").disabled, rd.$("avErro").textContent);
  }],
  ["Telas por cartão", async () => {
    const tela = (p) => p.doc.documentElement.getAttribute("data-tela");
    const ativa = (p, id) => p.$(id).classList.contains("tela-ativa");
    const irPara = async (p, h) => { p.win.location.hash = h; await dormir(120); };
    const pronto = async (p) => { await esperar(() => p.win.Navalha.telas, 3000); await dormir(250); };

    const p = await abrir({ tabelas: { avaliacoes: [{ barbeiro_id: "julio-cezar", servico_id: "corte", nome: "João", nota_barbeiro: 5, nota_servico: 5, comentario: "Bom", criado_em: "2026-11-01T10:00:00Z" }] } }); await pronto(p);
    chk("S47 abre no início, sem nenhuma seção de conteúdo ativa", tela(p) === "inicio" && !["servicos", "profissionais", "agendar", "contato", "horarios"].some((i) => ativa(p, i)));
    chk("S48 início tem os cartões principais", ["agendar", "servicos", "profissionais", "onde", "contato"].every((r) => p.doc.querySelector('.ficha[href="#/' + r + '"]')));
    chk("S49 cartão de avaliações aparece quando há avaliações aprovadas", p.$("fichaAvaliacoes").hidden === false);
    chk("S50 cartão de vagas fica escondido sem vaga anunciada", p.$("fichaVagas").hidden === true);
    await irPara(p, "#/servicos");
    chk("S51 cartão Serviços abre só a tela de serviços", tela(p) === "servicos" && ativa(p, "servicos") && !ativa(p, "agendar"));
    await irPara(p, "#/onde");
    chk("S52 cartão Informações abre a tela com as informações (sem horário e sem localização à mostra)", ativa(p, "horarios") && !ativa(p, "servicos") && p.$("localizacao").hidden === true);
    chk("S52b horário de funcionamento desligado: cartão do topo, cartão Funcionamento e localização escondidos", p.doc.querySelector(".hero-card").hidden === true && p.$("hoursTable").closest(".card").hidden === true && p.$("localizacao").hidden === true);
    chk("S52c rodapé não mostra horário de funcionamento", !/\d\s?h|fechad|Seg a/i.test(p.$("rodapeAtendimento").textContent), p.$("rodapeAtendimento").textContent);
    chk("S52d menu, cartão e rodapé dizem Informações (não mais Horários e local)", p.doc.querySelector('#nav a[href="#/onde"]').textContent === "Informações" && !/Hor[aá]rios e loc/i.test(p.doc.body.textContent));
    chk("S52f dúvidas frequentes explicam que endereço e horário são passados ao agendar", /Onde fica a barbearia/.test(p.$("contato").textContent) && /assim que agendar/.test(p.$("contato").textContent));
    chk("S52e cartão Informações continua com pagamento e tolerância de atraso", /Pix/.test(p.$("horarios").textContent) && /10 minutos/.test(p.$("horarios").textContent));
    await irPara(p, "#horarios");
    chk("S53 link antigo (#horarios) leva à tela nova e vira #/onde", tela(p) === "onde" && p.win.location.hash === "#/onde", p.win.location.hash);
    await irPara(p, "#/vagas"); await esperar(() => tela(p) === "inicio", 2000);
    chk("S54 tela sem conteúdo (vagas) volta ao início", tela(p) === "inicio");
    await irPara(p, "#/inventada"); await esperar(() => tela(p) === "inicio", 2000);
    chk("S55 endereço inválido cai no início", tela(p) === "inicio");
    p.win.Navalha.agendamento.escolher("corte", "cayna"); await dormir(120);
    chk("S56 botão Agendar de serviço/profissional leva à tela de agendamento com a escolha", tela(p) === "agendar" && p.$("fService").value === "corte" && p.$("fBarber").value === "cayna");
    p.$("voltarBtn").dispatchEvent(new p.win.MouseEvent("click", { bubbles: true, cancelable: true })); await dormir(250);
    chk("S57 botão Voltar leva ao início", tela(p) === "inicio", tela(p) + " " + p.win.location.hash);

    const d = await abrir({ hash: "#/agendar" }); await pronto(d);
    chk("S58 abrir direto em #/agendar mostra o agendamento", tela(d) === "agendar" && ativa(d, "agendar"));
    const v = await abrir({ hash: "#/vagas" }); await pronto(v);
    chk("S59 abrir direto em #/vagas sem vagas cai no início", tela(v) === "inicio");
    chk("S60 sem erros de script nas telas", p.errosScript.length === 0 && d.errosScript.length === 0, p.errosScript.concat(d.errosScript).join("|"));
  }],
  ["Fotos dos barbeiros", async () => {
    const pronto = async (p) => { await esperar(() => p.win.Navalha.telas, 3000); await dormir(250); };
    const B = (foto) => [
      { id: "julio-cezar", nome: "Julio Cezar", funcao: "Barbeiro", bio: "Bio", especialidades: ["Corte"], dias: "Seg a sáb", foto_url: foto, ordem: 1, ativo: true },
      { id: "cayna", nome: "Caynã Alves", funcao: "Barbeiro", bio: "Bio", especialidades: ["Corte"], dias: "Seg a sáb", foto_url: null, ordem: 2, ativo: true }
    ];
    const p = await abrir({ tabelas: { barbeiros: B("imagens/barbeiros/julio-cezar.webp") } }); await pronto(p);
    const cartoes = p.doc.querySelectorAll("#team .pro");
    const img = cartoes[0].querySelector(".avatar img");
    chk("S61 barbeiro com foto mostra a imagem no cartão", img && img.getAttribute("src") === "imagens/barbeiros/julio-cezar.webp" && img.loading === "lazy" && img.alt === "");
    chk("S62 barbeiro sem foto continua com a inicial", !cartoes[1].querySelector(".avatar img") && cartoes[1].querySelector(".avatar").textContent === "C");
    p.$("fBarberBotao").click(); await dormir(100);
    const itens = [...p.doc.querySelectorAll("#fBarberLista .seletor-item")];
    chk("S63 seletor do agendamento mostra foto/inicial de cada profissional", itens.length === 3 && itens.every((i) => i.querySelector(".seletor-foto")) && itens[1].querySelector(".seletor-foto img"), itens.length);
    chk("S64 'Sem preferência' tem marca própria, sem foto", !itens[0].querySelector("img") && itens[0].querySelector(".seletor-foto").textContent === "✦");
    itens[1].click(); await dormir(100);
    chk("S65 profissional escolhido mostra a foto no botão do seletor", p.$("fBarberBotao").querySelector(".seletor-foto img") && p.$("fBarber").value === "julio-cezar");
    img.dispatchEvent(new p.win.Event("error"));
    chk("S66 foto que não carrega some e fica a inicial", !cartoes[0].querySelector(".avatar img") && cartoes[0].querySelector(".avatar").textContent === "J");
    for (const ruim of ["javascript:alert(1)", "http://exemplo.com/a.jpg", "../segredo.png", "imagens/barbeiros/a b.jpg", "data:image/png;base64,AAAA"]) {
      const q = await abrir({ tabelas: { barbeiros: B(ruim) } }); await pronto(q);
      chk("S67 foto com endereço inseguro é ignorada: " + ruim, !q.doc.querySelector("#team .avatar img"));
    }
    const h = await abrir({ tabelas: { barbeiros: B("https://exemplo.com/fotos/a.jpg") } }); await pronto(h);
    chk("S68 endereço https é aceito", !!h.doc.querySelector("#team .avatar img"));
    chk("S69 sem erros de script", p.errosScript.length === 0 && h.errosScript.length === 0, p.errosScript.join("|"));
  }],
  ["Termos de uso e aceite", async () => {
    const pronto = async (p) => { await esperar(() => p.win.Navalha.telas, 3000); await dormir(250); };
    const p = await abrir(); await pronto(p);
    chk("S70 caixinha de aceite aparece com o banco ligado, com link para os termos", p.$("campoAceite").hidden === false && p.$("campoAceite").querySelector('a[href="#/termos"]'));
    await preencher(p, { aceite: false }); enviar(p); await dormir(300);
    chk("S71 sem aceitar os termos o pedido não é enviado e aparece o aviso", criacoes(p).length === 0 && !p.$("erroAceite").hidden && /termos/i.test(p.$("erroAceite").textContent), p.$("erroAceite").textContent);
    p.$("fAceite").checked = true; p.$("fAceite").dispatchEvent(new p.win.Event("change", { bubbles: true }));
    chk("S72 marcar a caixinha some com o aviso", p.$("erroAceite").hidden === true);
    enviar(p); await termina(p);
    chk("S73 aceitando os termos o pedido é enviado", criacoes(p).length === 1);
    p.win.location.hash = "#/termos"; await dormir(150);
    chk("S74 #/termos abre a tela de termos e privacidade", p.doc.documentElement.getAttribute("data-tela") === "termos" && p.$("termos").classList.contains("tela-ativa") && p.$("termos").textContent.includes("Privacidade"));
    chk("S75 termos explicam cancelamento com 2 horas de antecedência", /2 horas de antecedência/.test(p.$("termos").textContent));
    chk("S76 rodapé tem link para os termos", p.doc.querySelectorAll('.site-footer a[href="#/termos"]').length >= 1);
    p.win.location.hash = "#termos"; await dormir(150);
    chk("S77 sem erros de script", p.errosScript.length === 0, p.errosScript.join("|"));
  }],
  ["Botão do WhatsApp desativado", async () => {
    /* Desativado, o botão NÃO pode ser um link: com href/target, Tab + Enter abria uma 2ª aba do site
       (o aria-disabled sozinho não bloqueia teclado, e o leitor de tela anunciava um link ativo). */
    const WHATS_P = [{ id: "w1", rotulo: "Julio", tipo: "whatsapp", numero: "5569992736701", exibicao: "(69) 99273-6701", principal: true, ordem: 1 }];
    const pronto = async (p) => { await esperar(() => p.win.Navalha.telas, 3000); await dormir(250); };
    /* "Fora do Tab" de verdade: tentar focar o elemento (o que Tab faz) e ver se o foco chegou nele. */
    const focavel = (el) => { el.ownerDocument.activeElement && el.ownerDocument.activeElement.blur && el.ownerDocument.activeElement.blur(); el.focus(); return el.ownerDocument.activeElement === el; };
    /* Pela regra do HTML, <a> sem href e sem tabindex não recebe foco nem abre nada. */
    const desativado = (b) => b.getAttribute("aria-disabled") === "true" && !b.hasAttribute("href") && !b.hasAttribute("target") && !b.hasAttribute("tabindex");

    let p = await abrir({ tabelas: { contatos: WHATS_P } }); await pronto(p);
    chk("S80 sem escolher nada: botão desativado não é link (sem href, sem target, fora do Tab)", desativado(p.$("waBtn")), p.$("waBtn").outerHTML);
    chk("S80b desativado: tentar focar (o que o Tab faz) não funciona", !focavel(p.$("waBtn")));
    chk("S81 desativado mantém o texto e o aria-disabled para o leitor de tela", /WhatsApp/.test(p.$("waBtn").textContent) && p.$("waBtn").getAttribute("aria-disabled") === "true");
    const abertas = []; p.win.open = (...a) => abertas.push(a);
    p.$("waBtn").dispatchEvent(new p.win.MouseEvent("click", { bubbles: true, cancelable: true }));
    chk("S82 clicar no botão desativado não abre nada", abertas.length === 0);

    await preencher(p, { aceite: false }); await dormir(150);
    const b = p.$("waBtn");
    chk("S83 com serviço, data e hora: vira link para o wa.me do número principal", /^https:\/\/wa\.me\/5569992736701\?text=/.test(b.getAttribute("href") || ""), b.getAttribute("href"));
    chk("S84 pronto: abre em nova aba com rel noopener e entra no Tab", b.getAttribute("target") === "_blank" && /noopener/.test(b.getAttribute("rel") || "") && focavel(b) && b.getAttribute("aria-disabled") === "false", b.outerHTML.slice(0, 200));

    p.$("fTime").value = ""; p.$("fTime").dispatchEvent(new p.win.Event("change", { bubbles: true })); await dormir(150);
    chk("S85 tirando o horário, desativa de novo e perde href/target", desativado(p.$("waBtn")), p.$("waBtn").outerHTML.slice(0, 200));

    p = await abrir(); await pronto(p); await preencher(p, { aceite: false }); await dormir(150);
    chk("S86 sem WhatsApp principal cadastrado: segue desativado (sem link) mesmo com tudo preenchido", desativado(p.$("waBtn")) && !p.$("semWhatsapp").hidden, p.$("waBtn").outerHTML.slice(0, 200));
    chk("S87 sem erros de script", p.errosScript.length === 0, p.errosScript.join("|"));
  }],
  ["Navegação por teclado e leitor de tela", async () => {
    const pronto = async (p) => { await esperar(() => p.win.Navalha.telas, 3000); await dormir(250); };
    const ir = async (p, hash) => { p.win.location.hash = hash; await dormir(200); };
    const ativo = (p) => p.doc.activeElement;
    const visivel = (el) => el && !el.closest("[hidden]");
    const p = await abrir(); await pronto(p);

    const pular = p.doc.querySelector("body > a.pular-conteudo");
    chk("S90 o 1º elemento do body é o link 'Pular para o conteúdo' (WCAG 2.4.1)", !!pular && /Pular para o conteúdo/.test(pular.textContent) && p.doc.body.firstElementChild === pular, p.doc.body.firstElementChild && p.doc.body.firstElementChild.outerHTML.slice(0, 80));
    chk("S91 o link pode receber foco (aparece ao focar)", !!pular && (pular.focus(), ativo(p) === pular));

    pular.dispatchEvent(new p.win.MouseEvent("click", { bubbles: true, cancelable: true })); await dormir(120);
    chk("S92 na abertura, pular leva o foco ao título principal (h1)", ativo(p).tagName === "H1", ativo(p).outerHTML.slice(0, 80));
    chk("S93 pular não troca de tela (o endereço não vira #topo)", !/topo/.test(p.win.location.hash) && p.doc.documentElement.getAttribute("data-tela") === "inicio", p.win.location.hash + " / " + p.doc.documentElement.getAttribute("data-tela"));

    await ir(p, "#/onde");
    chk("S94 abrir 'Informações': o foco vai para um título h2 visível", ativo(p).tagName === "H2" && visivel(ativo(p)) && /Informações/.test(ativo(p).textContent), ativo(p).outerHTML.slice(0, 100));
    await ir(p, "#/contato");
    chk("S95 abrir 'Contato': o foco vai para o título h2", ativo(p).tagName === "H2" && /Contato/.test(ativo(p).textContent), ativo(p).outerHTML.slice(0, 100));
    pular.focus(); pular.dispatchEvent(new p.win.MouseEvent("click", { bubbles: true, cancelable: true })); await dormir(120);
    chk("S96 em 'Contato', pular leva ao título da tela e mantém a tela", ativo(p).tagName === "H2" && /Contato/.test(ativo(p).textContent) && p.win.location.hash === "#/contato", p.win.location.hash + " " + ativo(p).outerHTML.slice(0, 60));

    for (const [rota, id] of [["agendar", "agendar"], ["servicos", "servicos"], ["profissionais", "profissionais"], ["onde", "horarios"], ["contato", "contato"]]) {
      const h2 = [...p.doc.querySelectorAll("#" + id + " h2")].filter(visivel);
      chk("S97 tela " + rota + " tem título h2 visível (hierarquia h1 > h2)", h2.length >= 1, id);
    }
    chk("S98 nenhuma tela pula de h1 direto para h3 (sem h3 antes de um h2 nas telas Informações e Contato)",
      ["horarios", "contato"].every((id) => { const t = [...p.doc.querySelectorAll("#" + id + " h2, #" + id + " h3")]; return t.length === 0 || t[0].tagName === "H2"; }));
    chk("S99 sem erros de script", p.errosScript.length === 0, p.errosScript.join("|"));
  }],
  ["Título principal (nível 1) em todas as telas (leitor de tela)", async () => {
    const p = await abrir(); await esperar(() => p.win.Navalha.telas, 3000); await dormir(250);
    const ir = async (hash) => { p.win.location.hash = hash; await dormir(220); };
    /* visível como o leitor de tela enxerga: sem [hidden] e sem display:none (as telas são escondidas por CSS) em nenhum ancestral */
    const visivel = (el) => { for (let e = el; e && e.nodeType === 1; e = e.parentElement) { if (e.hidden || p.win.getComputedStyle(e).display === "none") return false; } return true; };
    const nivel1 = () => [...p.doc.querySelectorAll("h1, [role=heading][aria-level='1'], h2[aria-level='1'], h3[aria-level='1']")].filter(visivel);
    chk("S130 Início: um título de nível 1 visível (o h1 da abertura)", nivel1().length === 1 && nivel1()[0].tagName === "H1", nivel1().map((e) => e.outerHTML.slice(0, 60)).join("|"));
    for (const [hash, id] of [["#/servicos", "servicos"], ["#/profissionais", "profissionais"], ["#/agendar", "agendar"], ["#/onde", "horarios"], ["#/contato", "contato"], ["#/termos", "termos"]]) {
      await ir(hash);
      const n = nivel1();
      chk("S131 " + hash + ": exatamente um título de nível 1 visível, dentro da própria tela", n.length === 1 && !!n[0].closest("#" + id), hash + " -> " + n.map((e) => e.outerHTML.slice(0, 60)).join("|"));
    }
    await ir("#/contato");
    const n = nivel1()[0];
    chk("S132 o título de nível 1 é o primeiro da tela e os demais continuam h2", !!n && n === [...p.doc.querySelectorAll("#contato h2, #contato h3")].filter(visivel)[0] && [...p.doc.querySelectorAll("#contato h2")].filter(visivel).slice(1).every((h) => !h.hasAttribute("aria-level")));
    await ir("#/");
    chk("S133 voltando ao Início, sobra só o h1 (a marca de nível 1 é removida do título anterior)", nivel1().length === 1 && nivel1()[0].tagName === "H1" && p.doc.querySelectorAll("[aria-level]").length === 0, String(p.doc.querySelectorAll("[aria-level]").length));
    /* nível efetivo (o que o leitor de tela anuncia): aria-level, senão o número da tag */
    const nivelEfetivo = (h) => Number(h.getAttribute("aria-level")) || Number(h.tagName[1]);
    const semPulo = () => { const ns = [...p.doc.querySelectorAll("h1,h2,h3,h4,h5,h6")].filter(visivel).map(nivelEfetivo); return ns.every((n, i) => i === 0 ? n === 1 : n <= ns[i - 1] + 1) ? "" : ns.join(">"); };
    for (const hash of ["#/", "#/servicos", "#/profissionais", "#/agendar", "#/onde", "#/contato", "#/termos"]) {
      await ir(hash);
      const r = semPulo();
      chk("S135 " + hash + ": a sequência de títulos visíveis começa no 1 e nunca pula nível", r === "", r);
    }
    await ir("#/");
    chk("S136 no Início nenhum título recebe aria-level (só o que a tag já diz)", p.doc.querySelectorAll("[aria-level],[data-nivel-tela]").length === 0);
    /* abrindo direto numa tela cujo conteúdo é criado depois (equipe vem do banco): os títulos novos também descem de nível */
    const d = await abrir({ hash: "#/profissionais" }); await esperar(() => d.win.Navalha.telas && d.doc.querySelector("#team h3"), 4000); await dormir(400);
    const vis2 = (el) => { for (let e = el; e && e.nodeType === 1; e = e.parentElement) { if (e.hidden || d.win.getComputedStyle(e).display === "none") return false; } return true; };
    const ns = [...d.doc.querySelectorAll("h1,h2,h3,h4,h5,h6")].filter(vis2).map((h) => Number(h.getAttribute("aria-level")) || Number(h.tagName[1]));
    chk("S137 abrir direto em #/profissionais: títulos criados depois também não pulam nível", ns.length >= 3 && ns[0] === 1 && ns.every((n, i) => i === 0 || n <= ns[i - 1] + 1), ns.join(">"));
    chk("S134 sem erros de script", p.errosScript.length === 0, p.errosScript.join("|"));
  }],
  ["Nota média sobre TODAS as avaliações (não só as 200 recentes)", async () => {
    const APROV = [
      { barbeiro_id: "julio-cezar", servico_id: "corte", nome: "João", nota_barbeiro: 5, nota_servico: 4, comentario: "Ótimo", criado_em: "2026-11-01T10:00:00Z" },
      { barbeiro_id: "julio-cezar", servico_id: "corte", nome: "Pedro", nota_barbeiro: 5, nota_servico: 5, comentario: "", criado_em: "2026-11-02T10:00:00Z" }
    ];
    const pronto = (p) => esperar(() => p.$("avaliacoes"), 3000).then(() => dormir(250));
    const textoNota = (p) => [...p.doc.querySelectorAll(".pro-nota")].map((n) => n.textContent.trim());

    const a = await abrir({ tabelas: { avaliacoes: APROV }, resumo: [{ barbeiro_id: "julio-cezar", total: 300, media_barbeiro: 3.67, media_servico: 3.33 }] }); await pronto(a);
    chk("S120 média e total vêm do resumo do banco (3,7 · 300), não da lista de 200", textoNota(a).length === 1 && /3,7/.test(textoNota(a)[0]) && /300 avaliações/.test(textoNota(a)[0]), textoNota(a).join("|"));
    chk("S121 o resumo foi pedido ao banco uma vez", a.chamadas.filter((c) => c.nome === "resumo_avaliacoes").length === 1);
    chk("S122 aria-label usa o mesmo número", /3,7 de 5, em 300 avaliações/.test(a.doc.querySelector(".pro-nota").getAttribute("aria-label")), a.doc.querySelector(".pro-nota").getAttribute("aria-label"));

    const um = await abrir({ tabelas: { avaliacoes: APROV }, resumo: [{ barbeiro_id: "julio-cezar", total: 1, media_barbeiro: 5, media_servico: 5 }] }); await pronto(um);
    chk("S123 uma avaliação só: singular", /5,0 · 1 avaliação$/.test(textoNota(um)[0] || ""), textoNota(um).join("|"));

    const falha = await abrir({ tabelas: { avaliacoes: APROV }, resumo: "FALHA" }); await pronto(falha);
    chk("S124 resumo falhando: volta a calcular com a lista (5,0 · 2 avaliações)", /5,0 · 2 avaliações/.test(textoNota(falha)[0] || "") && falha.errosScript.length === 0, textoNota(falha).join("|"));

    const antiga = await abrir({ tabelas: { avaliacoes: APROV } }); await pronto(antiga);
    chk("S125 banco sem a função nova (404): continua mostrando a média pela lista", /5,0 · 2 avaliações/.test(textoNota(antiga)[0] || "") && antiga.errosScript.length === 0, textoNota(antiga).join("|"));

    const vazio = await abrir({ tabelas: { avaliacoes: APROV }, resumo: [] }); await pronto(vazio);
    chk("S126 banco diz que ninguém tem avaliação aprovada: sem nota nos cartões", textoNota(vazio).length === 0, textoNota(vazio).join("|"));
  }],
  ["Data digitada fora do intervalo permitido", async () => {
    const p = await abrir(); await dormir(250);
    const ev = (el, t) => el.dispatchEvent(new p.win.Event(t, { bubbles: true }));
    const horarios = () => [...p.$("fTime").options].filter((o) => o.value).length;
    const usar = async (dia) => { p.$("fDate").value = dia; ev(p.$("fDate"), "change"); await dormir(150); };

    await usar(proximoDiaUtil());
    chk("S110 data válida oferece horários", horarios() > 0, String(horarios()));
    await usar("2020-01-06");
    chk("S111 data no passado (digitada à mão) não oferece horários", horarios() === 0, String(horarios()));
    chk("S112 data no passado mostra aviso claro", /data|dia/i.test(p.$("formWarn").textContent) && p.$("formWarn").textContent.length > 5, p.$("formWarn").textContent);
    await usar("2099-01-05");
    chk("S113 data além dos 60 dias não oferece horários", horarios() === 0, String(horarios()));
    chk("S114 o botão de agendar fica desativado com data inválida", p.$("bookBtn") ? p.$("bookBtn").disabled : true);
    await usar(proximoDiaUtil());
    chk("S115 voltar a uma data válida volta a oferecer horários", horarios() > 0, String(horarios()));
  }],
  ["Bloqueios de horário (feriado, folga) feitos pelo administrador", async () => {
    // O banco devolve o bloqueio como "ocupado" em horarios_ocupados (supabase/17): o site só precisa deixar de oferecer o horário.
    const dia = proximoDiaUtil();
    const ISO = (h) => `${dia}T${h}:00-04:00`; // fuso da barbearia (Porto Velho)
    const bloqueio = (ids, ini, fim) => ids.map((id) => ({ barbeiro_id: id, inicio: ISO(ini), fim: ISO(fim) }));
    const TODOS = ["julio-cezar", "cayna"];
    const horas = (p) => [...p.$("fTime").options].filter((o) => o.value).map((o) => o.value);
    const ver = async (ocupados, barbeiro) => {
      const p = await abrir({ ocupados: (c) => (c.p_data === dia ? ocupados : []) });
      const ev = (el, t) => el.dispatchEvent(new p.win.Event(t, { bubbles: true }));
      await dormir(250);
      if (barbeiro) { p.$("fBarber").value = barbeiro; ev(p.$("fBarber"), "change"); }
      p.$("fDate").value = dia; ev(p.$("fDate"), "change"); await dormir(250);
      return { p, horas: horas(p) };
    };

    const livre = await ver([]);
    chk("S138 sem bloqueio, o dia tem horários de manhã e de tarde", livre.horas.some((h) => h < "12:00") && livre.horas.some((h) => h >= "13:00"), livre.horas.join(","));

    const meio = await ver(bloqueio(TODOS, "12:00", "19:00"));
    chk("S139 bloqueio de 12h às 19h: continua oferecendo a manhã", meio.horas.includes("09:00") && meio.horas.includes("11:00"), meio.horas.join(","));
    chk("S140 bloqueio de 12h às 19h: não oferece nenhum horário que comece ou invada o bloqueio", meio.horas.length > 0 && meio.horas.every((h) => h < "12:00") && !meio.horas.includes("11:30"), meio.horas.join(","));

    const inteiro = await ver(bloqueio(TODOS, "00:00", "23:59"));
    chk("S141 dia inteiro bloqueado: nenhum horário oferecido", inteiro.horas.length === 0, inteiro.horas.join(","));
    chk("S142 dia inteiro bloqueado: o botão de agendar fica desativado", inteiro.p.$("bookBtn").disabled === true);

    const so = bloqueio(["cayna"], "10:00", "12:00");
    const qualquer = await ver(so);
    chk("S143 só um profissional bloqueado: 'sem preferência' ainda oferece o horário (o outro atende)", qualquer.horas.includes("10:00"), qualquer.horas.join(","));
    const cayna = await ver(so, "cayna");
    chk("S144 só um profissional bloqueado: escolhendo ele, os horários do bloqueio somem", !cayna.horas.includes("10:00") && !cayna.horas.includes("11:00") && cayna.horas.includes("09:00") && cayna.horas.includes("12:00"), cayna.horas.join(","));
    const julio = await ver(so, "julio-cezar");
    chk("S145 só um profissional bloqueado: o outro profissional segue com o horário", julio.horas.includes("10:00"), julio.horas.join(","));
  }],
  ["Data de 'hoje' no fuso da barbearia", async () => {
    // 2026-12-01 02:30 UTC = 2026-11-30 22:30 em Porto Velho; o aparelho está em Tóquio (já dia 01/12 11:30)
    const p = await abrir({ agora: "2026-12-01T02:30:00Z" });
    chk("S32 data mínima = dia da barbearia (30/11), não o do aparelho", p.$("fDate").min === "2026-11-30" && p.$("fDate").value === "2026-11-30", p.$("fDate").min + " / " + p.$("fDate").value);
    chk("S33 data máxima = 60 dias depois do dia da barbearia", p.$("fDate").max === "2027-01-29", p.$("fDate").max);
  }]
];

await Promise.all(cenarios.map(async ([nome, fn]) => {
  try { await fn(); } catch (e) { chk(nome + ": o cenário quebrou: " + e.message, false); }
}));
resultados.sort((a, b) => parseInt(a.nome.slice(1)) - parseInt(b.nome.slice(1)));
for (const r of resultados) console.log((r.ok ? "PASS" : "FAIL") + " | " + r.nome + (r.ok || !r.extra ? "" : " [" + r.extra + "]"));
const f = resultados.filter((r) => !r.ok).length;
console.log(`PASS: ${resultados.length - f}   FAIL: ${f}`);
process.exit(f ? 1 : 0);
