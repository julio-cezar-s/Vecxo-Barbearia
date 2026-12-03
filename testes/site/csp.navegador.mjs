/* Teste no navegador de verdade (Chromium): aplica o Content-Security-Policy do arquivo _headers
   (em modo que BLOQUEIA, mais rígido que o Report-Only publicado) e percorre o site e o painel.
   Qualquer violação (script, estilo, imagem, fonte, conexão bloqueados) reprova.
   Antes: npm run build */
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, resolve, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const dist = join(raiz, "dist");
let chromium;
try { chromium = createRequire(import.meta.url)("playwright").chromium; }
catch { console.log("PULADO | Playwright não está instalado"); process.exit(0); }
if (!existsSync(join(dist, "index.html"))) { console.log("FAIL | pasta dist não existe: rode npm run build antes"); process.exit(1); }

let ok = 0, falhas = 0;
function chk(nome, condicao, detalhe) {
  if (condicao) { ok++; console.log("PASS | " + nome); }
  else { falhas++; console.log("FAIL | " + nome + (detalhe ? " -> " + detalhe : "")); }
}

/* a política vem do _headers de verdade (o que está no arquivo é o que se testa) */
const cabecalhos = readFileSync(join(raiz, "_headers"), "utf8");
const csp = (/^\s*Content-Security-Policy(?:-Report-Only)?:\s*(.+)$/m.exec(cabecalhos) || [])[1];
const permissoes = (/^\s*Permissions-Policy:\s*(.+)$/m.exec(cabecalhos) || [])[1];
chk("_headers define Content-Security-Policy", Boolean(csp));
chk("_headers define Permissions-Policy", Boolean(permissoes));
chk("CSP não libera script inline nem eval", csp && !/script-src[^;]*'unsafe-(inline|eval)'/.test(csp), csp);
chk("CSP fecha object-src, base-uri e frame-ancestors", csp && /object-src 'none'/.test(csp) && /base-uri 'self'/.test(csp) && /frame-ancestors 'none'/.test(csp));

const tipos = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".woff2": "font/woff2", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json", ".json": "application/json" };
const servidor = createServer((req, res) => {
  let caminho = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (caminho.endsWith("/")) caminho += "index.html";
  const arquivo = normalize(join(dist, caminho));
  if (!arquivo.startsWith(dist) || !existsSync(arquivo) || statSync(arquivo).isDirectory()) { res.writeHead(404); res.end("nao encontrado"); return; }
  const cab = { "Content-Type": tipos[extname(arquivo)] || "application/octet-stream", "Content-Security-Policy": csp, "Permissions-Policy": permissoes };
  res.writeHead(200, cab); res.end(readFileSync(arquivo));
});
await new Promise((r) => servidor.listen(0, "127.0.0.1", r));
const base = "http://127.0.0.1:" + servidor.address().port;
const navegador = await chromium.launch();

async function percorrer(nome, caminho, passos, preparar) {
  const contexto = await navegador.newContext();
  const pagina = await contexto.newPage();
  const violacoes = [], erros = [];
  await pagina.addInitScript(() => {
    window.__csp = [];
    document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(e.violatedDirective + " " + (e.blockedURI || "") + " @" + (e.sourceFile || "") + ":" + e.lineNumber));
  });
  pagina.on("console", (m) => { if (/Content Security Policy|Refused to/i.test(m.text())) violacoes.push(m.text().slice(0, 200)); });
  pagina.on("pageerror", (e) => erros.push(e.message));
  await pagina.route("**/*", (rota) => rota.request().url().startsWith(base) ? rota.continue() : rota.abort());
  if (preparar) await preparar(pagina, contexto);
  await pagina.goto(base + caminho, { waitUntil: "load" });
  await pagina.waitForTimeout(600);
  const url = pagina.url();
  if (passos) await passos(pagina);
  await pagina.waitForTimeout(300);
  const vistas = await pagina.evaluate(() => window.__csp);
  const classe = await pagina.evaluate(() => document.documentElement.className + "|" + document.documentElement.getAttribute("data-tela"));
  await contexto.close();
  chk(nome + ": nenhuma violação de CSP", vistas.length === 0 && violacoes.length === 0, vistas.concat(violacoes).join(" ; "));
  chk(nome + ": sem erro de script", erros.length === 0, erros.join(" ; "));
  return { classe, url };
}

const site = await percorrer("site", "/", async (p) => {
  for (const rota of ["servicos", "profissionais", "agendar", "onde", "contato", "avaliacoes", "vagas", "termos"]) {
    await p.evaluate((r) => { location.hash = "#/" + r; }, rota);
    await p.waitForTimeout(150);
  }
  await p.evaluate(() => { location.hash = "#/agendar"; });
  await p.waitForTimeout(200);
  await p.selectOption("#fService", { index: 1 }).catch(() => {});
  await p.fill("#fName", "Teste").catch(() => {});
  const idioma = await p.$("[data-idioma], .idioma-btn, #idiomaBtn");
  if (idioma) { await idioma.click().catch(() => {}); await p.waitForTimeout(300); }
});
chk("site: o script que ficou fora do HTML ativou as telas (js-telas + data-tela)", /js-telas/.test(site.classe) && /\|(inicio|agendar|onde|contato|servicos)/.test(site.classe), site.classe);
await percorrer("painel (tela de login)", "/administrador/");

/* Painel LOGADO: sessão falsa no localStorage e Supabase simulado (REST, auth e Realtime), só para o painel
   montar de verdade e o navegador aplicar o CSP em tudo: abas, selo, formulários, ícones, estilos. */
const SUPABASE = "https://ekirbhaxxeazroelljdr.supabase.co";
const sessaoFalsa = JSON.stringify({
  access_token: "a.b.c", refresh_token: "r", token_type: "bearer", expires_in: 36000, expires_at: Math.floor(Date.now() / 1000) + 36000,
  user: { id: "11111111-1111-1111-1111-111111111111", aud: "authenticated", role: "authenticated", email: "adm@teste.com" }
});
const consultasFeitas = [];
const painelLogado = await percorrer("painel logado", "/administrador/", async (p) => {
  await p.waitForSelector(".adm-conteudo", { timeout: 8000 }).catch(() => {});
  const abas = await p.$$("nav button, .adm-abas button, [role=tab]");
  for (let i = 0; i < abas.length; i++) {
    const todas = await p.$$("nav button, .adm-abas button, [role=tab]");
    if (todas[i]) await todas[i].click().catch(() => {});
    await p.waitForTimeout(150);
  }
  const rotulos = await p.evaluate(() => document.body.innerText);
  chk("painel logado: o painel montou de verdade (abas e conteúdo)", abas.length >= 5 && /agendamentos/i.test(rotulos), "abas=" + abas.length + " texto=" + rotulos.slice(0, 120));
  chk("painel logado: o selo de pendentes mostrou 2", await p.evaluate(() => [...document.querySelectorAll(".adm-contagem")].some((e) => e.textContent.trim() === "2")), await p.evaluate(() => document.body.innerText.slice(0, 160)));
}, async (p, contexto) => {
  await contexto.addInitScript(([chave, valor]) => { try { localStorage.setItem(chave, valor); } catch (e) { /* sem storage */ } }, ["sb-ekirbhaxxeazroelljdr-auth-token", sessaoFalsa]);
  await p.route(SUPABASE + "/**", (rota) => {
    const req = rota.request(), url = new URL(req.url());
    const cors = { "access-control-allow-origin": base, "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "content-range" };
    if (req.method() === "OPTIONS") return rota.fulfill({ status: 204, headers: cors });
    consultasFeitas.push(req.method() + " " + url.pathname);
    const json = (corpo, extra = {}) => rota.fulfill({ status: 200, contentType: "application/json", headers: { ...cors, ...extra }, body: JSON.stringify(corpo) });
    if (url.pathname.startsWith("/auth/v1/user")) return json(JSON.parse(sessaoFalsa).user);
    if (url.pathname === "/rest/v1/administradores") return json({ user_id: "11111111-1111-1111-1111-111111111111" });
    if (url.pathname === "/rest/v1/agendamentos" && req.method() === "HEAD") return rota.fulfill({ status: 200, headers: { ...cors, "content-range": "0-0/2" } });
    if (url.pathname === "/rest/v1/agendamentos" && /count/.test(req.headers()["prefer"] || "")) return json([], { "content-range": "*/2" });
    const objeto = /vnd\.pgrst\.object/.test(req.headers()["accept"] || "");
    return json(objeto ? {} : []);
  });
  await p.routeWebSocket(/supabase\.co\/realtime/, () => { /* Realtime simulado: aceita e não manda nada */ });
});
chk("painel logado: falou com o Supabase simulado (admin e dados)", consultasFeitas.some((c) => /administradores/.test(c)) && consultasFeitas.some((c) => /configuracao/.test(c)), consultasFeitas.slice(0, 6).join(", "));

/* navegação direta por endereço: o script do <head> precisa ler o # antes de tudo */
const direto = await percorrer("site abrindo direto em #/contato", "/#/contato");
chk("site em #/contato: data-tela = contato", /\|contato$/.test(direto.classe), direto.classe);

await navegador.close();
servidor.close();
console.log("\n" + ok + " passaram, " + falhas + " falharam");
process.exit(falhas ? 1 : 0);
