/* Sair da conta tem que descadastrar o aparelho das notificações, na ordem certa:
   1) apagar a linha do aparelho (só dá com a sessão ativa), 2) cancelar a inscrição do navegador, 3) sair.
   E nada disso pode impedir a pessoa de sair. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { descadastrarAparelho, encerrarSessao } from "../../painel/src/utilitarios/sessao.js";

const aqui = dirname(fileURLToPath(import.meta.url));
let ok = 0, falhas = 0;
function chk(nome, condicao, detalhe) {
  if (condicao) { ok++; console.log("PASS | " + nome); }
  else { falhas++; console.log("FAIL | " + nome + (detalhe ? " -> " + detalhe : "")); }
}

/* Cenário simulado. `opcoes` muda o que falha. */
function cenario(opcoes = {}) {
  const log = [];
  const inscricao = opcoes.semInscricao ? null : {
    endpoint: "https://push.exemplo.test/abc",
    unsubscribe: async () => { log.push("cancelar-inscricao"); }
  };
  const navegador = opcoes.semServiceWorker ? {} : {
    serviceWorker: {
      getRegistration: async () => {
        if (opcoes.registroFalha) throw new Error("sem registro");
        return { pushManager: { getSubscription: async () => inscricao } };
      }
    }
  };
  const janela = opcoes.semPush ? {} : { PushManager: function () {} };
  const supabase = {
    from(tabela) {
      return { delete: () => ({ eq: async (coluna, valor) => {
        log.push(`apagar:${tabela}:${coluna}=${valor}`);
        if (opcoes.apagarTrava) return new Promise(() => {}); /* rede que nunca responde */
        if (opcoes.apagarLanca) throw new Error("rede caiu");
        if (opcoes.apagarErro) return { error: { message: "RLS" } };
        return { error: null };
      } }) };
    },
    auth: { signOut: async () => { log.push("sair"); } }
  };
  return { log, navegador, janela, supabase };
}

{
  const c = cenario();
  await encerrarSessao(c);
  chk("ordem: apaga a linha, cancela a inscrição, depois sai", c.log.join(" > ") === "apagar:dispositivos_notificacao:endpoint=https://push.exemplo.test/abc > cancelar-inscricao > sair", c.log.join(" > "));
}
{
  const c = cenario();
  chk("descadastrarAparelho devolve true quando havia inscrição", await descadastrarAparelho(c) === true);
}
{
  const c = cenario({ semInscricao: true });
  await encerrarSessao(c);
  chk("sem inscrição: só sai", c.log.join() === "sair", c.log.join());
  chk("sem inscrição: descadastrarAparelho devolve false", await descadastrarAparelho(cenario({ semInscricao: true })) === false);
}
{
  const c = cenario({ semPush: true });
  await encerrarSessao(c);
  chk("navegador sem push: só sai", c.log.join() === "sair", c.log.join());
}
{
  const c = cenario({ semServiceWorker: true });
  await encerrarSessao(c);
  chk("navegador sem service worker: só sai", c.log.join() === "sair", c.log.join());
}
{
  const c = cenario({ registroFalha: true });
  await encerrarSessao(c);
  chk("erro ao ler o registro: ainda sai", c.log.join() === "sair", c.log.join());
}
{
  const c = cenario({ apagarLanca: true });
  await encerrarSessao(c);
  chk("apagar a linha lança erro: cancela a inscrição e sai", c.log.slice(1).join(" > ") === "cancelar-inscricao > sair", c.log.join(" > "));
}
{
  const c = cenario({ apagarErro: true });
  await encerrarSessao(c);
  chk("banco devolve erro ao apagar: cancela a inscrição e sai", c.log.slice(1).join(" > ") === "cancelar-inscricao > sair", c.log.join(" > "));
}
{
  const c = cenario({ apagarTrava: true });
  const inicio = Date.now();
  await encerrarSessao({ ...c, limiteMs: 40 });
  chk("rede travada: sai mesmo assim, dentro do limite", c.log.at(-1) === "sair" && Date.now() - inicio < 1500, c.log.join(" > ") + " em " + (Date.now() - inicio) + "ms");
}
{
  const c = cenario({ semInscricao: true });
  c.supabase.auth.signOut = async () => { throw new Error("falha ao sair"); };
  let erro = null;
  try { await encerrarSessao(c); } catch (e) { erro = e; }
  chk("falha do próprio signOut continua aparecendo (não é engolida)", erro && erro.message === "falha ao sair");
}

/* O botão Sair do painel tem que usar essa função (e não só signOut). */
{
  const fonte = readFileSync(join(aqui, "../../painel/src/contexto/Autenticacao.jsx"), "utf8");
  const sair = fonte.slice(fonte.indexOf("async function sair()"), fonte.indexOf("return (", fonte.indexOf("async function sair()")));
  chk("Autenticacao.sair usa encerrarSessao", /encerrarSessao\(\{\s*supabase\s*\}\)/.test(sair), sair);
  chk("Autenticacao.sair não chama signOut direto", !/signOut\(/.test(sair));
}
{
  const fonte = readFileSync(join(aqui, "../../painel/src/componentes/Notificacoes.jsx"), "utf8");
  const desativar = fonte.slice(fonte.indexOf("async function desativar()"), fonte.indexOf("async function testar()"));
  chk("botão Desativar confere o erro do delete antes de cancelar a inscrição", /const \{ error \} = await supabase\.from\("dispositivos_notificacao"\)\.delete/.test(desativar) && desativar.indexOf("if (error) throw error") < desativar.indexOf("unsubscribe()"));
}

console.log("\n" + ok + " passaram, " + falhas + " falharam");
process.exit(falhas ? 1 : 0);
