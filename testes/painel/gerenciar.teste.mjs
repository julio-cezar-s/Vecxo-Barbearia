/* Função de borda "gerenciar-profissional": validação do pedido e o index.ts REAL rodando com o Supabase simulado.
   Prova: só administrador entra; criar/trocar senha/remover fazem o certo; falhas desfazem; admin nunca é tocado;
   nada técnico vaza na resposta. (Em produção o mesmo arquivo roda no Deno do Supabase.) */
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { carregarFuncao } from "./simulados/carregar-funcao.mjs";
import { validarPedido, SENHA_MAX } from "../../supabase/funcoes/gerenciar-profissional/logica.js";

const aqui = dirname(fileURLToPath(import.meta.url));
let ok = 0, falhas = 0;
function chk(nome, c, d) { if (c) { ok++; console.log("PASS | " + nome); } else { falhas++; console.log("FAIL | " + nome + (d ? " -> " + String(d).slice(0, 220) : "")); } }

/* ---------- validação ---------- */
const v = (o) => validarPedido(o);
chk("pedido: corpo vazio, lista ou texto são recusados", v(null).erro && v([]).erro && v("x").erro && v(undefined).erro);
chk("pedido: ação desconhecida é recusada", v({ acao: "apagar-tudo", barbeiro_id: "a" }).erro);
chk("pedido: id de profissional com caracteres perigosos é recusado", ["", "A B", "a;drop", "../x", "x".repeat(61), "MAIÚSCULA", 5].every((b) => v({ acao: "remover", barbeiro_id: b }).erro));
chk("pedido: remover só precisa do profissional", v({ acao: "remover", barbeiro_id: "julio-cezar" }).barbeiroId === "julio-cezar");
chk("pedido criar: e-mail inválido recusado", ["", "sem-arroba", "a@b", "a b@c.com", "a@b.c", "<x>@y.com", 5, "a".repeat(250) + "@x.com"].every((e) => v({ acao: "criar", barbeiro_id: "a", email: e, senha: "senha1234" }).erro));
chk("pedido criar: e-mail é aparado e vira minúsculo", v({ acao: "criar", barbeiro_id: "a", email: "  Julio@Exemplo.COM ", senha: "senha1234" }).email === "julio@exemplo.com");
chk("pedido: senha curta, longa demais ou igual ao e-mail são recusadas", v({ acao: "criar", barbeiro_id: "a", email: "a@b.com", senha: "1234567" }).erro && v({ acao: "trocar_senha", barbeiro_id: "a", senha: "x".repeat(SENHA_MAX + 1) }).erro && v({ acao: "criar", barbeiro_id: "a", email: "abc@b.com", senha: "ABC@b.com" }).erro);
chk("pedido: senha de 8 e de 72 caracteres passam (e não é alterada)", v({ acao: "trocar_senha", barbeiro_id: "a", senha: "  oito 8 " }).senha === "  oito 8 " && !v({ acao: "trocar_senha", barbeiro_id: "a", senha: "x".repeat(SENHA_MAX) }).erro);
chk("pedido: senha que não é texto é recusada", v({ acao: "trocar_senha", barbeiro_id: "a", senha: 12345678 }).erro);

/* ---------- função de verdade ---------- */
const tratar = await carregarFuncao(resolve(aqui, "../../supabase/funcoes/gerenciar-profissional/index.ts"), join(aqui, "simulados/supabase-js-funcao.mjs"));
chk("função: registra o tratador de pedidos", typeof tratar === "function");

function cenario(o = {}) {
  const c = {
    log: [],
    adminToken: "token-admin", comumToken: "token-comum",
    barbeiros: new Set(["julio-cezar", "cayna"]),
    vinculos: { ...(o.vinculos || {}) },       // barbeiro_id -> user_id
    admins: new Set(o.admins || []),
    falhaCriar: o.falhaCriar || null, falhaInserir: o.falhaInserir || false, falhaApagar: o.falhaApagar || false, falhaSenha: o.falhaSenha || false,
    limiteNegado: o.limiteNegado || false, falhaLimite: o.falhaLimite || false, limites: 0,
    limitar() { c.limites++; return c.falhaLimite ? { data: null, error: { message: "falha interna" } } : { data: !c.limiteNegado, error: null }; },
    usuario: (t) => (t === "token-admin" ? { id: "adm-1" } : t === "token-comum" ? { id: "comum-1" } : null),
    admin: (auth) => auth === "Bearer token-admin",
    linhas(nome, f) {
      if (nome === "barbeiros") return { data: c.barbeiros.has(f.id) ? { id: f.id } : null, error: null };
      if (nome === "profissionais_usuarios") return { data: c.vinculos[f.barbeiro_id] ? { user_id: c.vinculos[f.barbeiro_id] } : null, error: null };
      if (nome === "administradores") return { data: c.admins.has(f.user_id) ? { user_id: f.user_id } : null, error: null };
      return { data: null, error: null };
    },
    inserir(nome, l) { if (c.falhaInserir) return { error: { message: "duplicate key value violates unique constraint (segredo-interno)" } }; c.vinculos[l.barbeiro_id] = l.user_id; c.ultimoVinculo = l; return { error: null }; },
    criar(a) { if (c.falhaCriar) return { data: null, error: { message: c.falhaCriar } }; return { data: { user: { id: "novo-user-1" } }, error: null }; },
    atualizar() { return c.falhaSenha ? { error: { message: "boom interno" } } : { error: null }; },
    apagar(id) { if (c.falhaApagar) return { error: { message: "boom interno" } }; for (const k of Object.keys(c.vinculos)) if (c.vinculos[k] === id) delete c.vinculos[k]; return { error: null }; }
  };
  globalThis.__bd = c;
  return c;
}
const chamar = async (corpo, token = "token-admin", metodo = "POST") => {
  const r = await tratar(new Request("https://x/f", { method: metodo, headers: token ? { Authorization: "Bearer " + token, "Content-Type": "application/json" } : {}, body: metodo === "POST" ? (typeof corpo === "string" ? corpo : JSON.stringify(corpo)) : undefined }));
  let j = null; try { j = await r.json(); } catch { /* sem corpo */ }
  return { status: r.status, j, retryAfter: r.headers.get("Retry-After") };
};
const fez = (c, tipo) => c.log.filter((l) => l[0] === tipo);
const criarOk = { acao: "criar", barbeiro_id: "julio-cezar", email: "Julio@Exemplo.com", senha: "senha-forte-1" };

{ const c = cenario(); const r = await tratar(new Request("https://x/f", { method: "OPTIONS", headers: { Origin: "https://vecxo-barbearia.juliocezar.workers.dev" } }));
  chk("CORS: origem oficial recebe autorização exata no preflight", r.status === 200 && r.headers.get("Access-Control-Allow-Origin") === "https://vecxo-barbearia.juliocezar.workers.dev" && r.headers.get("Access-Control-Allow-Headers").includes("authorization") && r.headers.get("Vary") === "Origin"); }
{ const c = cenario(); const r = await tratar(new Request("https://x/f", { method: "OPTIONS", headers: { Origin: "https://site-malicioso.example" } }));
  chk("CORS: origem externa não recebe Access-Control-Allow-Origin", r.status === 200 && r.headers.get("Access-Control-Allow-Origin") === null); }
{ const c = cenario(); const r = await tratar(new Request("https://x/f", { method: "POST", headers: { Origin: "https://vecxo-barbearia.juliocezar.workers.dev", Authorization: "Bearer token-admin", "Content-Type": "application/json" }, body: JSON.stringify(criarOk) }));
  chk("CORS: resposta POST da origem oficial mantém autorização", r.status === 200 && r.headers.get("Access-Control-Allow-Origin") === "https://vecxo-barbearia.juliocezar.workers.dev"); }
{ const c = cenario(); const r = await tratar(new Request("https://x/f", { method: "POST", headers: { Origin: "https://site-malicioso.example", Authorization: "Bearer token-admin", "Content-Type": "application/json" }, body: JSON.stringify(criarOk) }));
  chk("CORS: resposta POST de origem externa não autoriza leitura pelo navegador", r.status === 200 && r.headers.get("Access-Control-Allow-Origin") === null); }
{ const c = cenario(); const r = await chamar(null, "token-admin", "GET");
  chk("método GET é recusado (405) e não toca em nada", r.status === 405 && c.log.length === 0); }
{ const c = cenario(); const r = await chamar(criarOk, null);
  chk("sem login: 403 e NADA é criado", r.status === 403 && r.j.ok === false && fez(c, "createUser").length === 0 && fez(c, "select").length === 0); }
{ const c = cenario(); const r = await chamar(criarOk, "token-invalido");
  chk("login inválido: 403 e nada é criado", r.status === 403 && fez(c, "createUser").length === 0); }
{ const c = cenario(); const r = await chamar(criarOk, "token-comum");
  chk("usuário logado que NÃO é admin (ex.: outro profissional): 403 e nada é criado, trocado nem removido", r.status === 403
    && ["createUser", "updateUser", "deleteUser", "insert"].every((t) => fez(c, t).length === 0));
  const r2 = await chamar({ acao: "remover", barbeiro_id: "cayna" }, "token-comum");
  const r3 = await chamar({ acao: "trocar_senha", barbeiro_id: "cayna", senha: "outra-senha-1" }, "token-comum");
  chk("não-admin também não remove nem troca senha", r2.status === 403 && r3.status === 403 && fez(c, "deleteUser").length === 0 && fez(c, "updateUser").length === 0); }
{ const c = cenario(); const r = await chamar("isto não é json");
  chk("corpo que não é JSON: 400 limpo", r.status === 400 && r.j.ok === false && fez(c, "createUser").length === 0); }
{ const c = cenario(); const r = await chamar({ ...criarOk, email: "x" });
  chk("pedido inválido (e-mail): 400 com mensagem e nada criado", r.status === 400 && /e-mail/i.test(r.j.mensagem) && fez(c, "createUser").length === 0); }
{ const c = cenario(); const r = await chamar({ ...criarOk, barbeiro_id: "nao-existe" });
  chk("profissional inexistente: 404 e nada criado", r.status === 404 && fez(c, "createUser").length === 0); }
{ const c = cenario();
  const r = await chamar(criarOk);
  const nomes = c.log.filter((l) => l[0] === "rpc").map((l) => l[1]);
  chk("limite: administrador autorizado consulta o controle antes de qualquer operação", r.status === 200 && nomes.indexOf("limitar_tentativas_gerenciar_profissional") > nomes.indexOf("eh_admin") && c.log.findIndex((l) => l[0] === "rpc" && l[1] === "limitar_tentativas_gerenciar_profissional") < c.log.findIndex((l) => l[0] === "createUser"));
  const cu = fez(c, "createUser")[0];
  chk("criar: conta com e-mail em minúsculo, senha enviada e já confirmada (sem e-mail de confirmação)", r.status === 200 && r.j.ok === true && cu[1] === "julio@exemplo.com" && cu[2] === "senha-forte-1" && cu[3] === true);
  chk("criar: vincula o login ao profissional certo e guarda o e-mail (nunca a senha)", c.ultimoVinculo.user_id === "novo-user-1" && c.ultimoVinculo.barbeiro_id === "julio-cezar" && c.ultimoVinculo.email === "julio@exemplo.com" && !JSON.stringify(c.ultimoVinculo).includes("senha-forte-1"));
  chk("criar: a resposta não devolve senha nem id", JSON.stringify(r.j) === '{"ok":true}'); }
{ const c = cenario({ vinculos: { "julio-cezar": "u-antigo" } }); const r = await chamar(criarOk);
  chk("criar: profissional que já tem acesso -> 409 e nenhuma conta nova", r.status === 409 && fez(c, "createUser").length === 0); }
{ const c = cenario({ falhaCriar: "A user with this email address has already been registered" }); const r = await chamar(criarOk);
  chk("criar: e-mail já usado (inclusive de admin) -> 409 amigável e nada é vinculado", r.status === 409 && /já tem uma conta/.test(r.j.mensagem) && fez(c, "insert").length === 0); }
{ const c = cenario({ falhaCriar: "connection refused 10.0.0.5:5432" }); const r = await chamar(criarOk);
  chk("criar: falha técnica -> 500 genérico, sem vazar detalhe", r.status === 500 && !JSON.stringify(r.j).includes("10.0.0.5") && fez(c, "insert").length === 0); }
{ const c = cenario({ falhaInserir: true }); const r = await chamar(criarOk);
  chk("criar: se não conseguir vincular, APAGA a conta recém-criada (nada de conta solta) e não vaza detalhe", r.status === 500 && fez(c, "deleteUser").length === 1 && fez(c, "deleteUser")[0][1] === "novo-user-1" && !JSON.stringify(r.j).includes("segredo-interno")); }
{ const c = cenario({ vinculos: { cayna: "u-cayna" } }); const r = await chamar({ acao: "trocar_senha", barbeiro_id: "cayna", senha: "nova-senha-123" });
  const up = fez(c, "updateUser")[0];
  chk("trocar senha: muda só a conta vinculada àquele profissional", r.status === 200 && up[1] === "u-cayna" && up[2] === "nova-senha-123" && fez(c, "createUser").length === 0 && fez(c, "deleteUser").length === 0); }
{ const c = cenario(); const r = await chamar({ acao: "trocar_senha", barbeiro_id: "cayna", senha: "nova-senha-123" });
  chk("trocar senha de quem não tem acesso: 404", r.status === 404 && fez(c, "updateUser").length === 0); }
{ const c = cenario({ vinculos: { cayna: "u-cayna" }, falhaSenha: true }); const r = await chamar({ acao: "trocar_senha", barbeiro_id: "cayna", senha: "nova-senha-123" });
  chk("trocar senha: falha técnica -> 500 genérico", r.status === 500 && !JSON.stringify(r.j).includes("boom")); }
{ const c = cenario({ vinculos: { cayna: "u-cayna" } }); const r = await chamar({ acao: "remover", barbeiro_id: "cayna" });
  chk("remover: apaga o login do profissional (o vínculo some por cascata no banco)", r.status === 200 && fez(c, "deleteUser")[0][1] === "u-cayna" && !c.vinculos.cayna); }
{ const c = cenario({ vinculos: { cayna: "adm-9" }, admins: ["adm-9"] });
  const r1 = await chamar({ acao: "remover", barbeiro_id: "cayna" });
  const r2 = await chamar({ acao: "trocar_senha", barbeiro_id: "cayna", senha: "nova-senha-123" });
  chk("conta de ADMINISTRADOR vinculada por engano: nunca é removida nem tem a senha trocada por aqui", r1.status === 409 && r2.status === 409 && fez(c, "deleteUser").length === 0 && fez(c, "updateUser").length === 0); }
{ const c = cenario({ vinculos: { cayna: "u-cayna" }, falhaApagar: true }); const r = await chamar({ acao: "remover", barbeiro_id: "cayna" });
  chk("remover: falha técnica -> 500 genérico e o vínculo continua", r.status === 500 && !JSON.stringify(r.j).includes("boom") && c.vinculos.cayna === "u-cayna"); }
{ const c = cenario({ limiteNegado: true }); const r = await chamar(criarOk);
  chk("limite: excesso retorna 429 e Retry-After, sem consultar nem alterar contas", r.status === 429 && r.retryAfter === "600" && fez(c, "select").length === 0 && fez(c, "createUser").length === 0 && fez(c, "updateUser").length === 0 && fez(c, "deleteUser").length === 0); }
{ const c = cenario({ falhaLimite: true }); const r = await chamar(criarOk);
  chk("limite: falha do controle bloqueia a operação (503), sem executar ações", r.status === 503 && fez(c, "select").length === 0 && fez(c, "createUser").length === 0 && fez(c, "updateUser").length === 0 && fez(c, "deleteUser").length === 0); }
{ const c = cenario(); globalThis.__bd.admin = () => { throw new Error("banco fora do ar 10.1.1.1"); };
  const r = await chamar(criarOk);
  chk("erro inesperado na checagem do admin: 500 genérico, sem vazar e sem criar nada", r.status === 500 && !JSON.stringify(r.j).includes("10.1.1.1") && fez(c, "createUser").length === 0); }

console.log("\n" + ok + " passaram, " + falhas + " falharam");
process.exit(falhas ? 1 : 0);
