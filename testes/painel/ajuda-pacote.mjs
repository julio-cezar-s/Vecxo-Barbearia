/* Ajuda dos testes que montam componentes do painel de verdade (React + jsdom).
   Empacota um arquivo de entrada com o Vite, trocando só o acesso ao banco por versões
   simuladas (testes/painel/simulados/), e carrega o resultado num navegador de mentira. */
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { JSDOM } from "jsdom";

const aqui = dirname(fileURLToPath(import.meta.url));
const painel = resolve(aqui, "../../painel");
const requirePainel = createRequire(join(painel, "package.json"));
const { build } = await import(pathToFileURL(requirePainel.resolve("vite")).href);

const SIMULADO_CONSULTAS = join(aqui, "simulados/consultas.js");
const SIMULADO_SUPABASE = join(aqui, "simulados/supabase.js");
const VIRTUAL_CONSULTAS = "\0consultas-simuladas";

/* dados/consultas.js é trocado por um módulo que exporta TODAS as funções reais:
   as que o simulado define valem; as outras viram funções vazias. Assim as páginas importam sem erro. */
function codigoConsultas() {
  const real = readFileSync(join(painel, "src/dados/consultas.js"), "utf8");
  const nomes = [...real.matchAll(/export\s+(?:async\s+)?function\s+(\w+)/g)].map((m) => m[1]);
  return `import * as o from ${JSON.stringify(SIMULADO_CONSULTAS)};
const semEfeito = async () => {};
${nomes.map((n) => `export const ${n} = o.${n} || semEfeito;`).join("\n")}\n`;
}

const trocarBanco = {
  name: "trocar-banco",
  enforce: "pre",
  resolveId(origem, importador, opcoes) {
    if (origem === VIRTUAL_CONSULTAS) return origem;
    if (!importador || !/\.\.?\//.test(origem)) return null;
    return this.resolve(origem, importador, { ...opcoes, skipSelf: true }).then((r) => {
      const id = r && r.id.replace(/\\/g, "/");
      if (!id || !id.includes("/painel/src/")) return null;
      if (id.endsWith("/dados/consultas.js")) return VIRTUAL_CONSULTAS;
      if (id.endsWith("/configuracao/supabase.js")) return SIMULADO_SUPABASE;
      return null;
    });
  },
  load(id) { return id === VIRTUAL_CONSULTAS ? codigoConsultas() : null; }
};

/* Empacota `entrada`, prepara o navegador de mentira e devolve { modulo, dom, act, clicar, esperar, botao, texto }. */
export async function carregarPacote(entrada) {
  const saida = await build({
    configFile: false,
    root: painel,
    logLevel: "silent",
    plugins: [trocarBanco],
    /* pacotes usados pelo arquivo de entrada (que fica fora do painel) saem do node_modules do painel */
    resolve: { alias: ["react", "react/jsx-runtime", "react/jsx-dev-runtime", "react-dom", "react-dom/client"].map((nome) => ({
      find: new RegExp("^" + nome.replace("/", "\\/") + "$"), replacement: requirePainel.resolve(nome)
    })) },
    define: { "process.env.NODE_ENV": '"development"', __SUPABASE_URL__: '"x"', __SUPABASE_CHAVE__: '"x"' },
    oxc: { jsx: { runtime: "automatic" } },
    build: { write: false, minify: false, lib: { entry: entrada, formats: ["es"], fileName: "pacote" } }
  });
  const pacote = [].concat(saida).flatMap((s) => s.output).find((o) => o.type === "chunk");
  const arquivo = join(mkdtempSync(join(tmpdir(), "pacote-")), "pacote.mjs");

  /* Navegador de mentira antes de carregar o React. */
  const dom = new JSDOM('<!doctype html><div id="raiz"></div>', { url: "http://localhost/administrador/", pretendToBeVisual: true });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
  for (const k of ["HTMLElement", "Node", "Event", "MouseEvent", "SVGElement"]) globalThis[k] = dom.window[k];
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  dom.window.scrollTo = () => {};

  writeFileSync(arquivo, pacote.code);
  const modulo = await import(pathToFileURL(arquivo).href);
  const act = modulo.act;
  const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  const clicar = (el) => act(async () => { el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })); });
  const botao = (rotulo) => [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === rotulo || b.textContent.trim() === rotulo);
  const texto = () => document.body.textContent;
  return { modulo, dom, act, esperar, clicar, botao, texto };
}
