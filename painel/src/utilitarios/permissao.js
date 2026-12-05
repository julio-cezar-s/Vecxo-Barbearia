/* Verificação de quem é administrador e mensagens do login.

   Regra importante: "não consegui verificar" NÃO é "não é administrador".
   Antes, qualquer erro de rede na consulta virava "esta conta não está na lista de
   administradores", e um admin de verdade com internet fraca ficava sem saída. */

const MENSAGEM_REDE = "Não foi possível verificar suas permissões agora. Confira a internet e tente de novo.";

/* Consulta a tabela "administradores".
   Devolve { admin: true|false, erro: "" } quando o banco respondeu,
   ou { admin: null, erro: "texto" } quando não foi possível saber. Nunca lança erro. */
export async function verificarAdmin(supabase, idUsuario) {
  try {
    const { data, error } = await supabase.from("administradores").select("user_id").eq("user_id", idUsuario).maybeSingle();
    if (error) return { admin: null, erro: MENSAGEM_REDE };
    return { admin: Boolean(data), erro: "" };
  } catch {
    return { admin: null, erro: MENSAGEM_REDE };
  }
}

/* Para quem NÃO é administrador: é um profissional com login próprio? Pelas regras do banco, ele só enxerga
   a própria linha em "barbeiros". Devolve { barbeiro: {id, nome, foto_url} | null, erro }; nunca lança erro. */
export async function verificarProfissional(supabase) {
  try {
    const { data, error } = await supabase.from("barbeiros").select("id,nome,foto_url").limit(2);
    if (error) return { barbeiro: null, erro: MENSAGEM_REDE };
    return { barbeiro: Array.isArray(data) && data.length === 1 ? data[0] : null, erro: "" };
  } catch {
    return { barbeiro: null, erro: MENSAGEM_REDE };
  }
}

/* Texto do erro de login. Só senha/e-mail errados viram "incorretos";
   falha de conexão ou do servidor diz que o problema não é a senha. */
export function mensagemDeLogin(erro) {
  const status = Number(erro?.status);
  const semConexao = erro?.name === "AuthRetryableFetchError" || status === 0 || status >= 500 || /failed to fetch|network|timeout/i.test(String(erro?.message || ""));
  if (semConexao) return "Não foi possível falar com o servidor. Confira a internet e tente de novo.";
  return "E-mail ou senha incorretos.";
}
