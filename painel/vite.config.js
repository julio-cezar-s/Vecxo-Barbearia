import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const aqui = path.dirname(fileURLToPath(import.meta.url));

/* Lê a URL e a chave do mesmo arquivo usado pelo site, para só preencher em um lugar:
   scripts/dados/supabase-config.js */
function lerConfiguracaoSupabase() {
  const arquivo = path.resolve(aqui, "../scripts/dados/supabase-config.js");
  const contexto = {};
  contexto.window = contexto;
  vm.createContext(contexto);
  try {
    vm.runInContext(fs.readFileSync(arquivo, "utf8"), contexto);
  } catch (erro) {
    console.warn("Não consegui ler scripts/dados/supabase-config.js:", erro.message);
  }
  const c = (contexto.Navalha && contexto.Navalha.supabase) || {};
  return { url: c.url || "", chave: c.chave || "" };
}

const supabase = lerConfiguracaoSupabase();

export default defineConfig({
  base: "./",
  plugins: [react()],
  define: {
    __SUPABASE_URL__: JSON.stringify(supabase.url),
    __SUPABASE_CHAVE__: JSON.stringify(supabase.chave)
  }
});
