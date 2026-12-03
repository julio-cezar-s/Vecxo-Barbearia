/* Falha ao verificar permissão NÃO pode virar "Sem permissão" nem prender a tela.
   Monta o App de verdade (React + jsdom) com o banco simulado e faz a consulta de administrador
   falhar de três jeitos: erro devolvido, erro lançado e leitura da sessão rejeitada. */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { carregarPacote } from "./ajuda-pacote.mjs";
import { mensagemDeLogin, verificarAdmin } from "../../painel/src/utilitarios/permissao.js";

const aqui = dirname(fileURLToPath(import.meta.url));
let ok = 0, falhas = 0;
function chk(nome, condicao, detalhe) {
  if (condicao) { ok++; console.log("PASS | " + nome); }
  else { falhas++; console.log("FAIL | " + nome + (detalhe ? " -> " + String(detalhe).slice(0, 160) : "")); }
}

/* ---------- verificarAdmin ---------- */
const banco = (resposta) => ({ from: () => { const c = { select: () => c, eq: () => c, maybeSingle: resposta }; return c; } });
{
  let r = await verificarAdmin(banco(async () => ({ data: { user_id: "u" }, error: null })), "u");
  chk("verificarAdmin: está na tabela -> admin true", r.admin === true && r.erro === "", JSON.stringify(r));
  r = await verificarAdmin(banco(async () => ({ data: null, error: null })), "u");
  chk("verificarAdmin: banco respondeu vazio -> admin false (sem erro)", r.admin === false && r.erro === "", JSON.stringify(r));
  r = await verificarAdmin(banco(async () => ({ data: null, error: { message: "Failed to fetch" } })), "u");
  chk("verificarAdmin: erro do banco -> não sabe (admin null, com mensagem)", r.admin === null && r.erro.length > 0, JSON.stringify(r));
  r = await verificarAdmin(banco(async () => { throw new TypeError("network"); }), "u");
  chk("verificarAdmin: consulta lança erro -> não sabe (admin null, com mensagem)", r.admin === null && r.erro.length > 0, JSON.stringify(r));
}

/* ---------- mensagemDeLogin ---------- */
chk("login: credenciais inválidas -> 'incorretos'", mensagemDeLogin({ status: 400, name: "AuthApiError", message: "Invalid login credentials" }) === "E-mail ou senha incorretos.");
chk("login: AuthRetryableFetchError -> fala de conexão", /internet/.test(mensagemDeLogin({ name: "AuthRetryableFetchError", status: 0, message: "Failed to fetch" })));
chk("login: erro 503 -> fala de conexão", /internet/.test(mensagemDeLogin({ status: 503, message: "indisponível" })));
chk("login: 'Failed to fetch' sem status -> fala de conexão", /internet/.test(mensagemDeLogin(new TypeError("Failed to fetch"))));
chk("login: erro sem detalhes -> 'incorretos'", mensagemDeLogin({}) === "E-mail ou senha incorretos." && mensagemDeLogin(null) === "E-mail ou senha incorretos.");

/* ---------- App de verdade ---------- */
const { modulo, esperar, clicar, botao, texto, act } = await carregarPacote(join(aqui, "permissao.entrada.jsx"));
const { createRoot, App, React } = modulo;
const sessao = { user: { id: "usuario-1" } };

async function montar(sb) {
  globalThis.__sb = sb;
  document.body.innerHTML = '<div id="raiz"></div>';
  const raiz = createRoot(document.getElementById("raiz"));
  await act(async () => raiz.render(React.createElement(App)));
  await esperar();
  await esperar();
  return raiz;
}

{ /* consulta devolve erro de rede */
  let falhar = true;
  const raiz = await montar({ sessao, administradores: async () => (falhar ? { data: null, error: { message: "Failed to fetch" } } : { data: { user_id: "usuario-1" }, error: null }) });
  chk("erro de rede na consulta: NÃO mostra 'Sem permissão'", !texto().includes("Sem permissão"), texto());
  chk("erro de rede na consulta: avisa que não foi possível verificar", texto().includes("Não foi possível verificar"), texto());
  chk("erro de rede na consulta: oferece Tentar de novo e Sair", Boolean(botao("Tentar de novo")) && Boolean(botao("Sair")));

  falhar = false; /* a internet voltou */
  await clicar(botao("Tentar de novo"));
  await esperar();
  chk("Tentar de novo com internet: sai da tela de erro", !texto().includes("Não foi possível verificar"), texto());
  chk("Tentar de novo com internet: segue para o painel (busca os dados)", texto().includes("Buscando os dados da barbearia"), texto());
  await act(async () => raiz.unmount());
}
{ /* consulta lança erro (antes: ficava preso em "Verificando suas permissões") */
  const raiz = await montar({ sessao, administradores: () => Promise.reject(new TypeError("network")) });
  chk("consulta lança erro: não fica preso em 'Verificando suas permissões'", !texto().includes("Verificando suas permissões"), texto());
  chk("consulta lança erro: mostra a tela de erro com Tentar de novo", texto().includes("Não foi possível verificar") && Boolean(botao("Tentar de novo")), texto());
  await act(async () => raiz.unmount());
}
{ /* quem de fato não é admin continua vendo "Sem permissão" */
  const raiz = await montar({ sessao, administradores: async () => ({ data: null, error: null }) });
  chk("não é admin (banco respondeu vazio): mostra 'Sem permissão'", texto().includes("Sem permissão"), texto());
  chk("não é admin: não oferece Tentar de novo", !botao("Tentar de novo"));
  await act(async () => raiz.unmount());
}
{ /* leitura da sessão falha (antes: ficava preso em "Carregando…") */
  const raiz = await montar({ getSession: () => Promise.reject(new Error("storage indisponível")) });
  chk("getSession falha: não fica preso em 'Verificando seu acesso'", !texto().includes("Verificando seu acesso"), texto());
  chk("getSession falha: cai na tela de login", Boolean(botao("Entrar")) || /e-?mail/i.test(texto()), texto());
  await act(async () => raiz.unmount());
}

console.log("\n" + ok + " passaram, " + falhas + " falharam");
process.exit(falhas ? 1 : 0);
