/* Worker da Cloudflare: consulta o Supabase a cada 2 dias para o projeto não pausar.
   Não responde a requisições da internet, só ao agendamento (cron). */
export default {
  async scheduled(evento, env, ctx) {
    ctx.waitUntil(consultar(env));
  }
};

async function consultar(env) {
  const resposta = await fetch(env.SUPABASE_URL + "/rest/v1/configuracao?select=id&limit=1", {
    headers: {
      apikey: env.SUPABASE_ANON_KEY,
      Authorization: "Bearer " + env.SUPABASE_ANON_KEY
    }
  });
  if (!resposta.ok) {
    /* O erro aparece nos logs do Worker na Cloudflare. */
    throw new Error("Supabase respondeu " + resposta.status);
  }
}
