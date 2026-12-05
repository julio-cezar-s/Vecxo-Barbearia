/* Criar, trocar a senha e remover o login de um profissional: tudo pela função "gerenciar-profissional" (supabase/funcoes),
   que só aceita administradores. A chave de servidor fica lá; o painel só manda o pedido. */
import { supabase } from "../configuracao/supabase.js";

const MSG_FALHA = "Não foi possível concluir agora. Confira a internet e tente de novo.";

/* Devolve a mensagem de erro (texto) ou "" quando deu certo. Nunca lança erro. */
export async function gerenciarAcesso(pedido) {
  try {
    const { data, error } = await supabase.functions.invoke("gerenciar-profissional", { body: pedido });
    if (!error && data && data.ok === true) return "";
    /* resposta de erro da função (400, 403, 409…): o texto pronto vem no corpo */
    let corpo = data;
    if (error && error.context && typeof error.context.json === "function") {
      try { corpo = await error.context.json(); } catch { /* sem corpo legível */ }
    }
    if (corpo && typeof corpo.mensagem === "string" && corpo.mensagem) return corpo.mensagem;
    return MSG_FALHA;
  } catch {
    return MSG_FALHA;
  }
}
