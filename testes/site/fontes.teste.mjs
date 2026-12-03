/* Fontes hospedadas no próprio site: nada pode ser pedido ao Google Fonts.
   Cada visita ao Google Fonts envia o IP do visitante ao Google, e a Política de Privacidade não cita isso.
   Este teste confere arquivos, referências, pesos usados e cache. (O teste no navegador de verdade
   está em fontes.navegador.mjs.) */
import { existsSync, readFileSync, readdirSync, statSync, openSync, readSync, closeSync } from "node:fs";
import { dirname, join, resolve, extname } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const lerTexto = (rel) => readFileSync(join(raiz, rel), "utf8");
let ok = 0, falhas = 0;
function chk(nome, condicao, detalhe) {
  if (condicao) { ok++; console.log("PASS | " + nome); }
  else { falhas++; console.log("FAIL | " + nome + (detalhe ? " -> " + detalhe : "")); }
}

function arquivos(pasta, extensoes, acumulado = []) {
  for (const nome of readdirSync(pasta)) {
    if (nome === "node_modules" || nome === "dist") continue;
    const caminho = join(pasta, nome);
    if (statSync(caminho).isDirectory()) arquivos(caminho, extensoes, acumulado);
    else if (extensoes.includes(extname(nome))) acumulado.push(caminho);
  }
  return acumulado;
}

/* 1) Nenhum arquivo do site ou do painel fala com o Google Fonts */
const doSite = [
  join(raiz, "index.html"), join(raiz, "manifest.webmanifest"), join(raiz, "_headers"), join(raiz, "painel/index.html"),
  ...arquivos(join(raiz, "estilos"), [".css", ".js", ".html"]),
  ...arquivos(join(raiz, "scripts"), [".js"]),
  ...arquivos(join(raiz, "painel/src"), [".js", ".jsx", ".css"]),
  ...arquivos(join(raiz, "painel/public"), [".js", ".css", ".html", ".webmanifest"])
];
const comGoogle = doSite.filter((f) => /fonts\.googleapis\.com|fonts\.gstatic\.com/i.test(readFileSync(f, "utf8")));
chk("nenhum arquivo do site/painel usa fonts.googleapis.com ou fonts.gstatic.com", comGoogle.length === 0, comGoogle.map((f) => f.replace(raiz, "")).join(", "));
chk("não sobrou o carregador antigo (scripts/nucleo/fontes.js)", !existsSync(join(raiz, "scripts/nucleo/fontes.js")));
chk("index.html não chama o carregador antigo", !/nucleo\/fontes\.js/.test(lerTexto("index.html")));

/* 2) As páginas usam o CSS local, com pré-carga dos arquivos latin */
for (const [nome, rel, prefixo] of [["site", "index.html", ""], ["painel", "painel/index.html", "/"]]) {
  const html = lerTexto(rel);
  chk(nome + ": carrega estilos/fontes/fontes.css", html.includes(`href="${prefixo}estilos/fontes/fontes.css"`));
  for (const arq of ["cinzel-latin-wght-normal.woff2", "manrope-latin-wght-normal.woff2"]) {
    chk(nome + ": pré-carrega " + arq, new RegExp(`<link rel="preload" href="${prefixo}estilos/fontes/${arq}" as="font" type="font/woff2" crossorigin>`).test(html));
    chk(nome + ": arquivo pré-carregado existe: " + arq, existsSync(join(raiz, "estilos/fontes", arq)));
  }
}

/* 3) fontes.css: arquivos existem, são woff2 de verdade, nomes e pesos certos */
const css = lerTexto("estilos/fontes/fontes.css");
const blocos = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1]);
chk("fontes.css tem 4 blocos (Cinzel e Manrope, latin e latin-ext)", blocos.length === 4, String(blocos.length));
const familias = new Set(blocos.map((b) => /font-family:\s*'([^']+)'/.exec(b)?.[1]));
chk("famílias se chamam Cinzel e Manrope (iguais às usadas no CSS do site)", familias.size === 2 && familias.has("Cinzel") && familias.has("Manrope"), [...familias].join());
chk("todos os blocos usam font-display: swap (texto aparece na hora)", blocos.every((b) => /font-display:\s*swap/.test(b)));
for (const b of blocos) {
  const arq = /url\('([^']+)'\)/.exec(b)?.[1];
  const caminho = join(raiz, "estilos/fontes", arq || "_");
  let magia = "";
  if (arq && existsSync(caminho)) { const fd = openSync(caminho, "r"); const buf = Buffer.alloc(4); readSync(fd, buf, 0, 4, 0); closeSync(fd); magia = buf.toString("latin1"); }
  chk("arquivo existe e é woff2: " + arq, magia === "wOF2", magia || "não existe");
  chk("só caminho local (sem http) em " + arq, !/https?:/.test(b));
}

/* 4) Os pesos usados no CSS estão dentro do que as fontes cobrem */
const faixa = (familia) => { const b = blocos.find((x) => x.includes(`'${familia}'`)); const m = /font-weight:\s*(\d+)\s+(\d+)/.exec(b); return [Number(m[1]), Number(m[2])]; };
const [cMin, cMax] = faixa("Cinzel"), [mMin, mMax] = faixa("Manrope");
chk("Cinzel cobre 500 a 800 (pesos que o site já pedia)", cMin <= 500 && cMax >= 800, cMin + "-" + cMax);
chk("Manrope cobre 400 a 800 (pesos que o site já pedia)", mMin <= 400 && mMax >= 800, mMin + "-" + mMax);
const pesosUsados = new Set();
for (const f of [...arquivos(join(raiz, "estilos"), [".css"]).filter((x) => !x.includes("/fontes/")), ...arquivos(join(raiz, "painel/src"), [".css"])]) {
  for (const m of readFileSync(f, "utf8").matchAll(/font-weight:\s*(\d{3})/g)) pesosUsados.add(Number(m[1]));
}
chk("todo peso usado nos CSS (" + [...pesosUsados].sort().join(",") + ") está dentro das faixas das fontes",
  [...pesosUsados].every((p) => p >= Math.min(cMin, mMin) && p <= Math.max(cMax, mMax)));

/* 5) Licença e cache */
const lic = lerTexto("estilos/fontes/LICENCAS.txt");
chk("LICENCAS.txt traz a SIL Open Font License das duas fontes", /SIL OPEN FONT LICENSE Version 1\.1/i.test(lic) && /Cinzel Project Authors/.test(lic) && /Manrope Project Authors/.test(lic));
chk("_headers dá cache longo às fontes", /\/estilos\/fontes\/\*\s*\n\s*Cache-Control:\s*public,\s*max-age=31536000,\s*immutable/.test(lerTexto("_headers")));
chk("o build copia a pasta estilos (onde ficam as fontes)", /"estilos"/.test(lerTexto("ferramentas/montar-site.mjs")));

console.log("\n" + ok + " passaram, " + falhas + " falharam");
process.exit(falhas ? 1 : 0);
