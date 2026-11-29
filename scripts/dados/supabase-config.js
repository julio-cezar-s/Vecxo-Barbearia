/* ==========================================================
   LIGAÇÃO COM O SUPABASE
   Preencha com os dados do seu projeto (Project Settings > API).
   Só use a chave PÚBLICA (anon / publishable). Esta chave pode
   ficar no código; a segurança vem das regras (RLS) do banco.
   NUNCA coloque aqui a chave service_role (secret).
   Este mesmo arquivo é lido pelo site e pelo painel do administrador.
   Deixando vazio, o site funciona só com o configuracao.js.
   ========================================================== */
window.Navalha = window.Navalha || {};

Navalha.supabase = {
  url: "https://ekirbhaxxeazroelljdr.supabase.co",
  chave: "sb_publishable_uMsezDnH1Liid2gfBLQ44A_nlI-n4Vt"
};
