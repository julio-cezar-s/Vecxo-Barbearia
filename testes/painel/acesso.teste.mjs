/* Botões "Acesso do profissional" da aba Equipe: o componente de verdade (React + jsdom) com a função de borda simulada.
   A função em si (permissões, desfazer em falha, nunca tocar em admin) é testada em gerenciar.teste.mjs. */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { carregarPacote } from "./ajuda-pacote.mjs";

const aqui = dirname(fileURLToPath(import.meta.url));
let ok = 0, falhas = 0;
function chk(nome, c, d) { if (c) { ok++; console.log("PASS | " + nome); } else { falhas++; console.log("FAIL | " + nome + (d ? " -> " + String(d).slice(0, 220) : "")); } }

const { modulo, dom, esperar, clicar, botao, texto, act } = await carregarPacote(join(aqui, "acesso.entrada.jsx"));
const { createRoot, AcessoProfissional, ProvedorAviso, React } = modulo;
const barbeiro = { id: "cayna", nome: "Caynã" };

async function montar(props, funcao) {
  globalThis.__sb = { funcao };
  document.body.innerHTML = '<div id="raiz"></div>';
  const raiz = createRoot(document.getElementById("raiz"));
  await act(async () => raiz.render(React.createElement(ProvedorAviso, null, React.createElement(AcessoProfissional, { barbeiro, ...props }))));
  await esperar();
  return raiz;
}
async function digitar(id, valor) {
  const el = document.getElementById(id);
  const set = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value").set;
  await act(async () => { set.call(el, valor); el.dispatchEvent(new dom.window.Event("input", { bubbles: true })); });
}
const enviar = async () => { await act(async () => { document.querySelector("form").dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true })); }); for (let i = 0; i < 5; i++) await esperar(); };
const erroTela = () => document.querySelector(".adm-foto-erro")?.textContent || "";
const resp = (status, mensagem) => ({ data: { ok: false, mensagem }, error: { context: { json: async () => ({ ok: false, mensagem }) }, status } });

{ /* sem acesso -> criar */
  const pedidos = [];
  const raiz = await montar({}, async (nome, op) => { pedidos.push({ nome, corpo: op.body }); return { data: { ok: true }, error: null }; });
  chk("sem acesso: explica e oferece 'Criar acesso' (sem trocar senha nem remover)", texto().includes("Sem acesso") && Boolean(botao("Criar acesso")) && !botao("Trocar senha") && !botao("Remover acesso"));
  await clicar(botao("Criar acesso"));
  chk("criar: abre o formulário com e-mail e senha provisória (campo de senha mascarado)", Boolean(document.getElementById("acesso-cayna-email")) && document.getElementById("acesso-cayna-senha").type === "password");
  await digitar("acesso-cayna-email", "  Cayna@Exemplo.com ");
  await digitar("acesso-cayna-senha", "provisoria-123");
  await enviar();
  chk("criar: manda o pedido certo à função (ação, profissional, e-mail e senha)", pedidos.length === 1 && pedidos[0].nome === "gerenciar-profissional" && pedidos[0].corpo.acao === "criar" && pedidos[0].corpo.barbeiro_id === "cayna" && pedidos[0].corpo.senha === "provisoria-123" && pedidos[0].corpo.email.trim().toLowerCase() === "cayna@exemplo.com", JSON.stringify(pedidos));
  chk("criar: depois do sucesso mostra o e-mail e os botões 'Trocar senha'/'Remover acesso', sem guardar a senha na tela", texto().includes("cayna@exemplo.com") && Boolean(botao("Trocar senha")) && Boolean(botao("Remover acesso")) && !document.querySelector("input") && !texto().includes("provisoria-123"), texto());
  chk("criar: avisa 'Acesso criado.'", texto().includes("Acesso criado."));
  await act(async () => raiz.unmount());
}
{ /* erros mostrados com a mensagem da função */
  let n = 0;
  const raiz = await montar({}, async () => (n++ === 0 ? resp(409, "Esse e-mail já tem uma conta.") : resp(400, "A senha precisa ter pelo menos 8 caracteres.")));
  await clicar(botao("Criar acesso"));
  await digitar("acesso-cayna-email", "x@y.com"); await digitar("acesso-cayna-senha", "12345678");
  await enviar();
  chk("e-mail já usado: mostra a mensagem da função e continua sem acesso, com o formulário aberto", erroTela() === "Esse e-mail já tem uma conta." && texto().includes("Sem acesso") && Boolean(document.getElementById("acesso-cayna-email")), texto());
  await enviar();
  chk("segunda tentativa com outro erro: troca a mensagem (não acumula)", erroTela() === "A senha precisa ter pelo menos 8 caracteres.");
  await clicar(botao("Cancelar"));
  chk("cancelar: fecha o formulário e limpa o erro", !document.querySelector("form") && erroTela() === "" && Boolean(botao("Criar acesso")));
  await act(async () => raiz.unmount());
}
{ /* rede cai */
  const raiz = await montar({}, async () => { throw new TypeError("Failed to fetch"); });
  await clicar(botao("Criar acesso"));
  await digitar("acesso-cayna-email", "x@y.com"); await digitar("acesso-cayna-senha", "12345678");
  await enviar();
  chk("sem internet: mensagem amigável, nada de erro técnico, botão liberado", /internet/.test(erroTela()) && !document.querySelector('button[type="submit"]').disabled);
  await act(async () => raiz.unmount());
}
{ /* resposta estranha */
  const raiz = await montar({}, async () => ({ data: null, error: { message: "FunctionsFetchError" } }));
  await clicar(botao("Criar acesso"));
  await digitar("acesso-cayna-email", "x@y.com"); await digitar("acesso-cayna-senha", "12345678");
  await enviar();
  chk("erro sem corpo legível: mensagem genérica (não vaza texto do SDK)", /Não foi possível concluir/.test(erroTela()) && !erroTela().includes("FunctionsFetchError"));
  await act(async () => raiz.unmount());
}
{ /* já tem acesso: trocar senha */
  const pedidos = [];
  const raiz = await montar({ emailInicial: "cayna@exemplo.com" }, async (n, op) => { pedidos.push(op.body); return { data: { ok: true }, error: null }; });
  chk("com acesso: mostra o e-mail, 'Trocar senha' e 'Remover acesso' (sem 'Criar acesso')", texto().includes("cayna@exemplo.com") && Boolean(botao("Trocar senha")) && Boolean(botao("Remover acesso")) && !botao("Criar acesso"));
  await clicar(botao("Trocar senha"));
  chk("trocar senha: só pede a nova senha (sem e-mail)", Boolean(document.getElementById("acesso-cayna-senha")) && !document.getElementById("acesso-cayna-email"));
  await digitar("acesso-cayna-senha", "nova-senha-456");
  await enviar();
  chk("trocar senha: pedido certo e a tela volta ao normal com aviso", pedidos.length === 1 && pedidos[0].acao === "trocar_senha" && pedidos[0].senha === "nova-senha-456" && pedidos[0].barbeiro_id === "cayna" && !("email" in pedidos[0]) && texto().includes("Senha trocada.") && !document.querySelector("input"), JSON.stringify(pedidos));
  await act(async () => raiz.unmount());
}
{ /* remover: pede confirmação e só então chama */
  const pedidos = [];
  const raiz = await montar({ emailInicial: "cayna@exemplo.com" }, async (n, op) => { pedidos.push(op.body); return { data: { ok: true }, error: null }; });
  await clicar(botao("Remover acesso"));
  chk("remover: primeiro pede confirmação (nada é chamado ainda)", pedidos.length === 0 && Boolean(botao("Sim, remover acesso")) && texto().includes("Caynã"));
  await clicar(botao("Cancelar"));
  chk("remover: cancelar não chama a função", pedidos.length === 0 && texto().includes("cayna@exemplo.com"));
  await clicar(botao("Remover acesso"));
  await clicar(botao("Sim, remover acesso")); for (let i = 0; i < 5; i++) await esperar();
  chk("remover: confirmado -> chama 'remover' do profissional certo e volta a 'Sem acesso'", pedidos.length === 1 && pedidos[0].acao === "remover" && pedidos[0].barbeiro_id === "cayna" && texto().includes("Sem acesso") && Boolean(botao("Criar acesso")) && texto().includes("Acesso removido."), JSON.stringify(pedidos));
  await act(async () => raiz.unmount());
}
{ /* remover falha: continua com acesso */
  const raiz = await montar({ emailInicial: "cayna@exemplo.com" }, async () => resp(409, "Esta conta é de administrador e não pode ser alterada aqui."));
  await clicar(botao("Remover acesso")); await clicar(botao("Sim, remover acesso")); for (let i = 0; i < 5; i++) await esperar();
  chk("remover recusado: mostra o motivo e continua constando o acesso", /administrador/.test(erroTela()) && texto().includes("cayna@exemplo.com"));
  await act(async () => raiz.unmount());
}
{ /* clique duplo não manda dois pedidos */
  let chamadas = 0; let liberar;
  const raiz = await montar({}, () => { chamadas++; return new Promise((r) => { liberar = () => r({ data: { ok: true }, error: null }); }); });
  await clicar(botao("Criar acesso"));
  await digitar("acesso-cayna-email", "x@y.com"); await digitar("acesso-cayna-senha", "12345678");
  await act(async () => { document.querySelector("form").dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true })); });
  await act(async () => { document.querySelector("form").dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true })); });
  chk("envio em andamento: segundo envio é ignorado e o botão mostra 'Criando…'", chamadas === 1 && texto().includes("Criando…"));
  await act(async () => { liberar(); }); for (let i = 0; i < 4; i++) await esperar();
  await act(async () => raiz.unmount());
}

console.log("\n" + ok + " passaram, " + falhas + " falharam");
process.exit(falhas ? 1 : 0);
