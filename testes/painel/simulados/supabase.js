/* Troca de configuracao/supabase.js nos testes: Realtime de mentira, sem rede. */
export const configurado = true;
export const supabase = {
  channel() { const c = { on() { return c; }, subscribe() { return c; } }; return c; },
  removeChannel() {}
};
