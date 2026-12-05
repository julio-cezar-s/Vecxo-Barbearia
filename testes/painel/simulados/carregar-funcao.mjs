/* Carrega o index.ts REAL da função de borda em Node: troca o import "npm:@supabase/supabase-js@2" pelo simulado,
   fornece um "Deno" de mentira e devolve o tratador de pedidos que a função registra com Deno.serve. */
import { register } from "node:module";
import { pathToFileURL } from "node:url";

export async function carregarFuncao(caminhoIndex, caminhoSimulado) {
  const simulado = pathToFileURL(caminhoSimulado).href;
  register("data:text/javascript," + encodeURIComponent(
    `export async function resolve(esp, ctx, prox){ if (esp === "npm:@supabase/supabase-js@2") return { url: ${JSON.stringify(simulado)}, shortCircuit: true }; return prox(esp, ctx); }`
  ), import.meta.url);
  const env = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "chave-servico", SUPABASE_ANON_KEY: "chave-anon" };
  let tratador = null;
  globalThis.Deno = { env: { get: (k) => env[k] }, serve: (f) => { tratador = f; } };
  await import(pathToFileURL(caminhoIndex).href + "?v=" + Date.now());
  return tratador;
}
