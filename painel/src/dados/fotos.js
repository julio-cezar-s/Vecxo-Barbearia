/* Envio da foto de perfil do profissional: arquivo no Storage + endereço gravado pelo banco (supabase/15). */
import { supabase } from "../configuracao/supabase.js";

export const BUCKET = "fotos-profissionais";

function traduzir(erro) {
  const t = `${erro?.message || ""}`;
  if (/row-level security|42501|permiss|Sem permiss/i.test(t) || erro?.statusCode === "403") return new Error("Sem permissão para trocar esta foto. Saia e entre de novo.");
  if (/exceeded|too large|413|maximum allowed size/i.test(t)) return new Error("A foto ficou grande demais. Tente outra imagem.");
  if (/fetch|network|timeout/i.test(t)) return new Error("Não foi possível enviar agora. Confira a internet e tente de novo.");
  return new Error(t || "Não foi possível enviar a foto.");
}

/* Envia o JPEG (sempre no mesmo arquivo "<id>.jpg": o espaço usado nunca cresce) e registra o endereço no barbeiro.
   Administrador informa de quem é a foto; profissional não (o banco usa o barbeiro do login dele).
   Devolve o endereço novo da foto. */
export async function enviarFoto(barbeiroId, blob, { admin = false } = {}) {
  const envio = await supabase.storage.from(BUCKET).upload(`${barbeiroId}.jpg`, blob, { upsert: true, contentType: "image/jpeg", cacheControl: "3600" });
  if (envio.error) throw traduzir(envio.error);
  const r = await supabase.rpc("definir_minha_foto", admin ? { p_barbeiro: barbeiroId } : {});
  if (r.error) throw traduzir(r.error);
  return r.data;
}
