/* Troca de configuracao/supabase.js nos testes: sem rede.
   Realtime de mentira, mais login e consulta de administrador que o teste controla
   por globalThis.__sb = { sessao, getSession, administradores, barbeiros, upload, rpc }. */
export const configurado = true;

const sb = () => globalThis.__sb || {};

export const supabase = {
  channel() { const c = { on() { return c; }, subscribe() { return c; } }; return c; },
  removeChannel() {},
  auth: {
    getSession: () => (sb().getSession ? sb().getSession() : Promise.resolve({ data: { session: sb().sessao || null } })),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    signInWithPassword: async () => (sb().login ? sb().login() : { error: null }),
    signOut: async () => {}
  },
  storage: {
    from(balde) { return { upload: async (caminho, arquivo, opcoes) => (sb().upload ? sb().upload(balde, caminho, arquivo, opcoes) : { data: {}, error: null }) }; }
  },
  functions: { invoke: async (nome, opcoes) => (sb().funcao ? sb().funcao(nome, opcoes) : { data: { ok: true }, error: null }) },
  rpc: async (nome, args) => (sb().rpc ? sb().rpc(nome, args) : { data: null, error: null }),
  from(tabela) {
    const vazio = { data: null, error: null };
    const consulta = {
      select: () => consulta, eq: () => consulta, limit: () => consulta,
      maybeSingle: () => (tabela === "administradores" && sb().administradores ? sb().administradores() : Promise.resolve(vazio)),
      /* "await consulta" (sem maybeSingle): lista de barbeiros que o usuário enxerga */
      then: (ok, falha) => Promise.resolve(tabela === "barbeiros" && sb().barbeiros ? sb().barbeiros() : { data: [], error: null }).then(ok, falha)
    };
    return consulta;
  }
};
