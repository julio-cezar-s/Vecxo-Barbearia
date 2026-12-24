// Função de borda "gerenciar-profissional" (Supabase Edge Function).
// Só administradores: cria, troca a senha ou remove o login de um profissional (supabase/15).
// O painel chama pelo botão "Acesso do profissional" na aba Equipe; ninguém precisa mexer no Supabase na mão.
//
// Segurança:
//   - exige o login de um administrador (cabeçalho Authorization) e confere com public.eh_admin();
//   - a chave de servidor (SUPABASE_SERVICE_ROLE_KEY) só existe aqui dentro, nunca vai ao navegador;
//   - nunca remove nem mexe em conta de administrador; nunca devolve senha, id ou detalhe técnico.
// Publicada com verify_jwt desligado porque ela mesma confere o administrador (como a notificar-agendamento).

import { createClient } from "npm:@supabase/supabase-js@2";
import { validarPedido } from "./logica.js";

const URL_SUPABASE = Deno.env.get("SUPABASE_URL")!;
const CHAVE_SERVICO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CHAVE_ANON = Deno.env.get("SUPABASE_ANON_KEY")!;

const servico = createClient(URL_SUPABASE, CHAVE_SERVICO, { auth: { persistSession: false } });

const ORIGENS_PERMITIDAS = new Set([
  "https://vecxo-barbearia.juliocezar.workers.dev",
  "http://localhost:5173",
  "http://localhost:4173",
]);

function cors(req: Request) {
  const headers = new Headers({
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  });
  const origem = req.headers.get("Origin");
  if (origem && ORIGENS_PERMITIDAS.has(origem)) {
    headers.set("Access-Control-Allow-Origin", origem);
  }
  return headers;
}

function json(req: Request, corpo: unknown, status = 200) {
  const headers = cors(req);
  headers.set("Content-Type", "application/json");
  return new Response(JSON.stringify(corpo), { status, headers });
}

/* Retorna o cliente vinculado ao JWT somente se o usuário for administrador. */
async function clienteAdmin(req: Request) {
  const m = (req.headers.get("Authorization") ?? "").match(/^Bearer (.+)$/i);
  if (!m) return null;
  const cliente = createClient(URL_SUPABASE, CHAVE_ANON, {
    global: { headers: { Authorization: `Bearer ${m[1]}` } },
    auth: { persistSession: false },
  });
  const { data: u, error: erroUsuario } = await cliente.auth.getUser(m[1]);
  if (erroUsuario || !u?.user) return null;
  const { data, error } = await cliente.rpc("eh_admin");
  if (error || data !== true) return null;
  return cliente;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  if (req.method !== "POST") return json(req, { ok: false, mensagem: "Método não permitido." }, 405);

  try {
    const cliente = await clienteAdmin(req);
    if (!cliente) return json(req, { ok: false, mensagem: "Sem permissão." }, 403);

    // Limite atômico no banco, por administrador. Falha fechada se o controle não responder.
    const { data: permitido, error: erroLimite } = await cliente.rpc("limitar_tentativas_gerenciar_profissional");
    if (erroLimite) {
      console.error("limite administrativo:", erroLimite.message);
      return json(req, { ok: false, mensagem: "Não foi possível validar a operação agora. Tente novamente." }, 503);
    }
    if (permitido !== true) {
      const resposta = json(req, { ok: false, mensagem: "Muitas operações administrativas em pouco tempo. Aguarde alguns minutos." }, 429);
      resposta.headers.set("Retry-After", "600");
      return resposta;
    }

    let corpo: unknown = null;
    try { corpo = await req.json(); } catch { /* corpo inválido */ }
    const p = validarPedido(corpo);
    if ("erro" in p) return json(req, { ok: false, mensagem: p.erro }, 400);

    const { data: barbeiro } = await servico.from("barbeiros").select("id").eq("id", p.barbeiroId).maybeSingle();
    if (!barbeiro) return json(req, { ok: false, mensagem: "Profissional não encontrado." }, 404);

    const { data: vinculo } = await servico.from("profissionais_usuarios").select("user_id").eq("barbeiro_id", p.barbeiroId).maybeSingle();

    if (p.acao === "criar") {
      if (vinculo) return json(req, { ok: false, mensagem: "Este profissional já tem acesso." }, 409);
      const { data: novo, error } = await servico.auth.admin.createUser({ email: p.email, password: p.senha, email_confirm: true });
      if (error || !novo?.user) {
        const jaExiste = /already|registered|exists/i.test(error?.message ?? "");
        if (!jaExiste) console.error("criar usuário:", error?.message);
        return json(req, { ok: false, mensagem: jaExiste ? "Esse e-mail já tem uma conta." : "Não foi possível criar o acesso." }, jaExiste ? 409 : 500);
      }
      const { error: e2 } = await servico.from("profissionais_usuarios").insert({ user_id: novo.user.id, barbeiro_id: p.barbeiroId, email: p.email });
      if (e2) {
        console.error("vincular:", e2.message);
        await servico.auth.admin.deleteUser(novo.user.id); // não deixa conta solta sem vínculo
        return json(req, { ok: false, mensagem: "Não foi possível criar o acesso." }, 500);
      }
      return json(req, { ok: true });
    }

    if (!vinculo) return json(req, { ok: false, mensagem: "Este profissional ainda não tem acesso." }, 404);
    // conta de administrador nunca é alterada por aqui
    const { data: adm } = await servico.from("administradores").select("user_id").eq("user_id", vinculo.user_id).maybeSingle();
    if (adm) return json(req, { ok: false, mensagem: "Esta conta é de administrador e não pode ser alterada aqui." }, 409);

    if (p.acao === "trocar_senha") {
      const { error } = await servico.auth.admin.updateUserById(vinculo.user_id, { password: p.senha });
      if (error) { console.error("trocar senha:", error.message); return json(req, { ok: false, mensagem: "Não foi possível trocar a senha." }, 500); }
      return json(req, { ok: true });
    }

    // remover: apagar o login também apaga o vínculo (cascata) e a pessoa perde o acesso
    const { error } = await servico.auth.admin.deleteUser(vinculo.user_id);
    if (error) { console.error("remover:", error.message); return json(req, { ok: false, mensagem: "Não foi possível remover o acesso." }, 500); }
    return json(req, { ok: true });
  } catch (e) {
    console.error("gerenciar-profissional:", e instanceof Error ? e.message : e);
    return json(req, { ok: false, mensagem: "Não foi possível concluir agora. Tente de novo." }, 500);
  }
});
