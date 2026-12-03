/* Encerrar a sessão sem deixar o aparelho recebendo avisos de agendamento.

   Cada aparelho que ativa as notificações fica cadastrado em "dispositivos_notificacao" e
   a função de borda envia para todos os cadastrados. Só sair da conta não descadastra:
   um celular compartilhado ou de ex-colaborador continuaria recebendo os avisos.

   Ordem importa: a linha só pode ser apagada ENQUANTO a sessão está ativa (a regra de
   acesso do banco exige administrador logado), então primeiro descadastra, depois sai. */

const LIMITE_PADRAO_MS = 4000;

function suportaPush(navegador, janela) {
  return Boolean(navegador && "serviceWorker" in navegador && janela && "PushManager" in janela);
}

/* Apaga a linha do aparelho no banco e cancela a inscrição de notificações do navegador.
   Nunca lança erro: falhar aqui não pode impedir a pessoa de sair. */
export async function descadastrarAparelho({ supabase, navegador = globalThis.navigator, janela = globalThis.window } = {}) {
  try {
    if (!suportaPush(navegador, janela)) return false;
    const registro = await navegador.serviceWorker.getRegistration("./");
    const inscricao = registro ? await registro.pushManager.getSubscription() : null;
    if (!inscricao) return false;
    const endpoint = inscricao.endpoint;
    try {
      await supabase.from("dispositivos_notificacao").delete().eq("endpoint", endpoint);
    } catch { /* sem rede: o envio remove sozinho o aparelho que não responde mais */ }
    await inscricao.unsubscribe();
    return true;
  } catch {
    return false;
  }
}

/* Descadastra o aparelho (com limite de tempo, para uma rede lenta não prender o botão Sair)
   e só então encerra a sessão. */
export async function encerrarSessao({ supabase, navegador, janela, limiteMs = LIMITE_PADRAO_MS } = {}) {
  let timer;
  const limite = new Promise((resolver) => { timer = setTimeout(resolver, limiteMs); });
  try {
    await Promise.race([descadastrarAparelho({ supabase, navegador, janela }), limite]);
  } finally {
    clearTimeout(timer);
  }
  await supabase.auth.signOut();
}
