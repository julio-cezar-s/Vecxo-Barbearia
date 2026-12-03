/* Regressão: respostas antigas não podem sobrescrever as novas.
   Monta de verdade o Financeiro e o useAgendamentos (React + jsdom), troca só o acesso ao banco
   e devolve as respostas FORA DE ORDEM, como acontece com internet lenta. */
import { createRequire } from "node:module";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { JSDOM } from "jsdom";

const aqui = dirname(fileURLToPath(import.meta.url));
const painel = resolve(aqui, "../../painel");
const requirePainel = createRequire(join(painel, "package.json"));
const { build } = await import(pathToFileURL(requirePainel.resolve("vite")).href);

let ok = 0, falhas = 0;
function chk(nome, condicao, detalhe) {
  if (condicao) { ok++; console.log("PASS | " + nome); }
  else { falhas++; console.log("FAIL | " + nome + (detalhe ? " -> " + detalhe : "")); }
}

/* Troca os módulos que falam com o Supabase pelos simulados. */
const simulados = {
  "/dados/consultas.js": join(aqui, "simulados/consultas.js"),
  "/configuracao/supabase.js": join(aqui, "simulados/supabase.js")
};
const trocarBanco = {
  name: "trocar-banco",
  enforce: "pre",
  async resolveId(origem, importador, opcoes) {
    if (!importador) return null;
    if (!/\.\.?\//.test(origem)) return null;
    const r = await this.resolve(origem, importador, { ...opcoes, skipSelf: true });
    const id = r && r.id.replace(/\\/g, "/");
    const chave = id && Object.keys(simulados).find((k) => id.endsWith(k) && id.includes("/painel/src/"));
    return chave ? simulados[chave] : null;
  }
};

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
  build: {
    write: false, minify: false,
    lib: { entry: join(aqui, "corrida.entrada.jsx"), formats: ["es"], fileName: "pacote" }
  }
});
const pacote = [].concat(saida).flatMap((s) => s.output).find((o) => o.type === "chunk");
const pasta = mkdtempSync(join(tmpdir(), "corrida-"));
const arquivo = join(pasta, "pacote.mjs");

/* Navegador de mentira antes de carregar o React. */
const dom = new JSDOM('<!doctype html><div id="raiz"></div>', { url: "http://localhost/administrador/", pretendToBeVisual: true });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
for (const k of ["HTMLElement", "Node", "Event", "MouseEvent", "SVGElement"]) globalThis[k] = dom.window[k];
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
dom.window.scrollTo = () => {};

writeFileSync(arquivo, pacote.code);
const { createRoot, Financeiro, ListaAgendamentos, filas, act, React } = await import(pathToFileURL(arquivo).href);

const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const clicar = (el) => act(async () => { el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })); });
const botao = (rotulo) => [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === rotulo || b.textContent.trim() === rotulo);

/* ---------- Financeiro: trocar de mês duas vezes e responder fora de ordem ---------- */
{
  const raiz = createRoot(document.getElementById("raiz"));
  await act(async () => raiz.render(React.createElement(Financeiro, { dados: { config: { fuso_horario: "America/Manaus" } } })));
  await esperar();
  await clicar(botao("Ganhos e gastos"));

  await clicar(botao("Mês anterior"));
  await clicar(botao("Mês anterior"));
  const [p0, p1, p2] = filas.lancamentos;
  chk("Financeiro: 3 consultas pendentes (mês atual, -1, -2)", filas.lancamentos.length === 3, String(filas.lancamentos.length));

  /* chega primeiro a do mês certo (-2); depois as antigas, atrasadas */
  await act(async () => { p2.responder(); await new Promise((r) => setTimeout(r, 0)); });
  await act(async () => { p1.responder(); await new Promise((r) => setTimeout(r, 0)); });
  await act(async () => { p0.responder(); await new Promise((r) => setTimeout(r, 0)); });

  const texto = document.body.textContent;
  chk("Financeiro: mostra os dados do mês aberto (" + p2.mesExibido + ")", texto.includes("CAT:" + p2.mesExibido), texto.slice(0, 200));
  chk("Financeiro: resposta antiga do mês seguinte (" + p1.mesExibido + ") foi descartada", !texto.includes("CAT:" + p1.mesExibido));
  chk("Financeiro: resposta antiga do mês atual (" + p0.mesExibido + ") foi descartada", !texto.includes("CAT:" + p0.mesExibido));
  await act(async () => raiz.unmount());
  filas.lancamentos.length = 0;
}

/* ---------- useAgendamentos: trocar o período e responder fora de ordem ---------- */
{
  globalThis.__agendamentosPendentes = true;
  document.body.innerHTML = '<div id="raiz"></div>';
  let trocar;
  const raiz = createRoot(document.getElementById("raiz"));
  await act(async () => raiz.render(React.createElement(ListaAgendamentos, { expor: (f) => { trocar = f; } })));
  await esperar();
  await act(async () => trocar([new Date(2026, 5, 1), new Date(2026, 6, 1)]));
  await esperar();
  const [velha, nova] = filas.agendamentos.slice(0, 2);
  chk("useAgendamentos: 2 buscas pendentes (período antigo e novo)", filas.agendamentos.length >= 2 && velha && nova, String(filas.agendamentos.length));

  await act(async () => { nova.responder(); await new Promise((r) => setTimeout(r, 0)); });
  await act(async () => { velha.responder(); await new Promise((r) => setTimeout(r, 0)); });

  const itens = [...document.querySelectorAll("li")].map((l) => l.textContent);
  chk("useAgendamentos: fica a lista do período novo", itens.join() === "a-" + nova.de.getTime(), itens.join());
  await act(async () => raiz.unmount());
}

console.log("\n" + ok + " passaram, " + falhas + " falharam");
process.exit(falhas ? 1 : 0);
