/* Troca de configuracao/supabase.js nos testes: sem rede.
   Realtime de mentira, mais login e consulta de administrador que o teste controla
   por globalThis.__sb = { sessao, getSession, administradores }. */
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
  from(tabela) {
    const consulta = { select: () => consulta, eq: () => consulta, maybeSingle: () => (tabela === "administradores" && sb().administradores ? sb().administradores() : Promise.resolve({ data: null, error: null })) };
    return consulta;
  }
};
