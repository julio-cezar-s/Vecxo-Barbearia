import { createClient } from "@supabase/supabase-js";

/* Os valores vêm de scripts/dados/supabase-config.js (veja vite.config.js). */
export const configurado = Boolean(__SUPABASE_URL__ && __SUPABASE_CHAVE__);

export const supabase = configurado ? createClient(__SUPABASE_URL__, __SUPABASE_CHAVE__) : null;
