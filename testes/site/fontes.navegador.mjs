/* Teste no navegador de verdade (Chromium): abre o site e o painel já montados (pasta dist) e confere que
   Cinzel e Manrope carregam do PRÓPRIO site e que nenhum pedido sai para o Google Fonts.
   Precisa do Playwright; se não estiver instalado, avisa e sai sem erro.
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
catch { console.log("PULADO | Playwright não está instalado (npm i -D playwright). Rode o teste estático: npm run teste"); process.exit(0); }
if (!existsSync(join(dist, "index.html"))) { console.log("FAIL | pasta dist não existe: rode npm run build antes"); process.exit(1); }

let ok = 0, falhas = 0;
function chk(nome, condicao, detalhe) {
  if (condicao) { ok++; console.log("PASS | " + nome); }
  else { falhas++; console.log("FAIL | " + nome + (detalhe ? " -> " + detalhe : "")); }
}

/* servidor estático mínimo, com os mesmos cabeçalhos de cache do _headers */
const tipos = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".woff2": "font/woff2", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json", ".json": "application/json" };
const servidor = createServer((req, res) => {
  let caminho = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (caminho.endsWith("/")) caminho += "index.html";
  const arquivo = normalize(join(dist, caminho));
  if (!arquivo.startsWith(dist) || !existsSync(arquivo) || statSync(arquivo).isDirectory()) { res.writeHead(404); res.end("nao encontrado"); return; }
  const cab = { "Content-Type": tipos[extname(arquivo)] || "application/octet-stream" };
  if (caminho.startsWith("/estilos/fontes/")) cab["Cache-Control"] = "public, max-age=31536000, immutable";
  res.writeHead(200, cab); res.end(readFileSync(arquivo));
});
await new Promise((r) => servidor.listen(0, "127.0.0.1", r));
const base = "http://127.0.0.1:" + servidor.address().port;

const navegador = await chromium.launch();
async function visitar(nome, caminho) {
  const contexto = await navegador.newContext();
  const pagina = await contexto.newPage();
  const fora = [], fontes = [];
  await pagina.route("**/*", (rota) => {
    const url = rota.request().url();
    if (url.startsWith(base)) { if (/\/estilos\/fontes\/.*\.woff2$/.test(url)) fontes.push(url.replace(base, "")); return rota.continue(); }
    fora.push(url); return rota.abort(); /* qualquer pedido para fora é bloqueado e anotado */
  });
  await pagina.goto(base + caminho, { waitUntil: "load" });
  await pagina.evaluate(() => document.fonts.ready);
  await pagina.waitForTimeout(500);
  const dados = await pagina.evaluate(async () => {
    const faces = [...document.fonts].map((f) => ({ familia: f.family.replace(/["']/g, ""), estado: f.status }));
    const titulo = document.querySelector("h1, h2, h3");
    return {
      faces,
      familiaTitulo: titulo ? getComputedStyle(titulo).fontFamily : "",
      cinzel: document.fonts.check("700 16px Cinzel", "Vecxo"),
      manrope: document.fonts.check("400 16px Manrope", "Vecxo"),
      escreveuTitulo: Boolean(titulo)
    };
  });
  await contexto.close();
  const google = fora.filter((u) => /fonts\.(googleapis|gstatic)\.com/.test(u));
  chk(nome + ": nenhum pedido ao Google Fonts", google.length === 0, google.join(", "));
  chk(nome + ": Cinzel carregou", dados.faces.some((f) => f.familia === "Cinzel" && f.estado === "loaded"), JSON.stringify(dados.faces));
  chk(nome + ": Manrope carregou", dados.faces.some((f) => f.familia === "Manrope" && f.estado === "loaded"), JSON.stringify(dados.faces));
  chk(nome + ": as fontes vieram de /estilos/fontes/ do próprio site", fontes.some((u) => /cinzel-latin-wght/.test(u)) && fontes.some((u) => /manrope-latin-wght/.test(u)), fontes.join(", "));
  chk(nome + ": o título usa Cinzel", /Cinzel/.test(dados.familiaTitulo), dados.familiaTitulo);
  chk(nome + ": latin-ext não foi baixado sem necessidade", !fontes.some((u) => /latin-ext/.test(u)), fontes.join(", "));
  return { fora: fora.filter((u) => !google.includes(u)), fontes };
}

const site = await visitar("site", "/");
const painel = await visitar("painel", "/administrador/");
await navegador.close();
servidor.close();
console.log("\n(informativo) outros pedidos para fora bloqueados no teste: " + [...new Set([...site.fora, ...painel.fora].map((u) => new URL(u).host))].join(", "));
console.log("\n" + ok + " passaram, " + falhas + " falharam");
process.exit(falhas ? 1 : 0);
