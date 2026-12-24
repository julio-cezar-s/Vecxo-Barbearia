/* supabase-js de mentira para testar a função de borda "gerenciar-profissional" em Node.
   O teste controla tudo por globalThis.__bd (veja gerenciar.teste.mjs). */
const bd = () => globalThis.__bd;

export function createClient(url, chave, opcoes) {
  const eh_servico = chave === "chave-servico";
  const token = opcoes?.global?.headers?.Authorization;
  const registrar = (...a) => bd().log.push(a);
  function tabela(nome) {
    const filtros = {};
    const q = {
      select: () => q,
      eq: (c, v) => { filtros[c] = v; return q; },
      maybeSingle: async () => { registrar("select", nome, { ...filtros }); return bd().linhas(nome, filtros); },
      insert: async (linha) => { registrar("insert", nome, linha); return bd().inserir(nome, linha); }
    };
    return q;
  }
  return {
    from: tabela,
    rpc: async (nome) => {
      registrar("rpc", nome, token);
      if (nome === "eh_admin") return { data: bd().admin(token), error: null };
      if (nome === "limitar_tentativas_gerenciar_profissional") return bd().limitar();
      return { data: null, error: { message: "RPC desconhecida" } };
    },
    auth: {
      getUser: async (t) => ({ data: { user: bd().usuario(t) } }),
      admin: {
        createUser: async (a) => { registrar("createUser", a.email, a.password, a.email_confirm); return bd().criar(a); },
        updateUserById: async (id, a) => { registrar("updateUser", id, a.password); return bd().atualizar(id, a); },
        deleteUser: async (id) => { registrar("deleteUser", id); return bd().apagar(id); }
      }
    },
    _servico: eh_servico
  };
}
