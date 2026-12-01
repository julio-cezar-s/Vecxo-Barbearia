// Função de borda "notificar-agendamento" (Supabase Edge Function).
// Envia notificações push para os aparelhos dos administradores.
//
// Quem chama e como prova quem é:
//   - "novo" / "cancelado": o gatilho do banco (supabase/09-notificacoes.sql), com a senha
//     do servidor no cabeçalho x-notificacao-segredo.
//   - "chave" / "teste": o painel, com o login de um administrador (cabeçalho Authorization).
// A função é publicada com verify_jwt desligado porque ela mesma confere essas credenciais.
//
// As chaves de envio (VAPID) e a senha do gatilho ficam na tabela notificacao_config, que só o
// servidor lê. A chave de envio é criada sozinha na primeira vez que é preciso.

import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const URL_SUPABASE = Deno.env.get("SUPABASE_URL")!;
const CHAVE_SERVICO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CHAVE_ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const ASSUNTO_VAPID = "https://vecxo-barbearia.juliocezar.workers.dev/";
const FUSO_PADRAO = "America/Porto_Velho";

const servico = createClient(URL_SUPABASE, CHAVE_SERVICO, { auth: { persistSession: false } });

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

/* Compara textos sem revelar, pelo tempo de resposta, onde eles diferem. */
function iguais(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

async function lerConfig(chaves: string[]): Promise<Record<string, string>> {
  const { data, error } = await servico.from("notificacao_config").select("chave, valor").in("chave", chaves);
  if (error) throw new Error("config: " + error.message);
  const saida: Record<string, string> = {};
  for (const l of data ?? []) saida[l.chave] = l.valor;
  return saida;
}

/* Devolve as chaves de envio; cria o par na primeira vez (as duas linhas entram juntas, numa só instrução). */
async function chavesVapid() {
  let c = await lerConfig(["vapid_publica", "vapid_privada"]);
  if (!c.vapid_publica || !c.vapid_privada) {
    const nova = webpush.generateVAPIDKeys();
    const { error } = await servico.from("notificacao_config").upsert(
      [{ chave: "vapid_publica", valor: nova.publicKey }, { chave: "vapid_privada", valor: nova.privateKey }],
      { onConflict: "chave", ignoreDuplicates: true },
    );
    if (error) throw new Error("vapid: " + error.message);
    c = await lerConfig(["vapid_publica", "vapid_privada"]);
  }
  return { publica: c.vapid_publica, privada: c.vapid_privada };
}

/* Confere o login do painel: devolve o id do administrador ou null. */
async function administradorDaRequisicao(req: Request): Promise<string | null> {
  const m = (req.headers.get("Authorization") ?? "").match(/^Bearer (.+)$/i);
  if (!m) return null;
  const cliente = createClient(URL_SUPABASE, CHAVE_ANON, {
    global: { headers: { Authorization: `Bearer ${m[1]}` } },
    auth: { persistSession: false },
  });
  const { data: u } = await cliente.auth.getUser(m[1]);
  if (!u?.user) return null;
  const { data: ehAdmin } = await cliente.rpc("eh_admin");
  return ehAdmin === true ? u.user.id : null;
}

type Aparelho = { id: string; user_id: string; endpoint: string; p256dh: string; auth: string };
type Mensagem = { titulo: string; corpo: string; tag: string; url: string };

/* Envia para cada aparelho; aparelhos que não existem mais (404/410) são apagados da lista. */
async function enviar(aparelhos: Aparelho[], msg: Mensagem) {
  const k = await chavesVapid();
  webpush.setVapidDetails(ASSUNTO_VAPID, k.publica, k.privada);
  const carga = JSON.stringify(msg);
  let enviados = 0, removidos = 0, falhas = 0;
  await Promise.all(aparelhos.map(async (a) => {
    try {
      await webpush.sendNotification(
        { endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } },
        carga,
        { TTL: 6 * 60 * 60, urgency: "high" },
      );
      enviados++;
    } catch (e) {
      const codigo = (e as { statusCode?: number }).statusCode;
      if (codigo === 404 || codigo === 410) {
        await servico.from("dispositivos_notificacao").delete().eq("id", a.id);
        removidos++;
      } else {
        falhas++;
        console.error("falha ao enviar", codigo ?? "", (e as Error).message);
      }
    }
  }));
  return { enviados, removidos, falhas };
}

function quando(inicio: string, fuso: string) {
  let partes: Intl.DateTimeFormatPart[];
  try {
    partes = new Intl.DateTimeFormat("pt-BR", {
      timeZone: fuso, weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
    }).formatToParts(new Date(inicio));
  } catch {
    return quando(inicio, FUSO_PADRAO);
  }
  const p: Record<string, string> = {};
  for (const x of partes) p[x.type] = x.value;
  const dia = (p.weekday ?? "").replace(".", "");
  return `${dia} ${p.day}/${p.month} às ${p.hour}:${p.minute}`;
}

async function avisarAgendamento(req: Request, tipo: "novo" | "cancelado", corpo: Record<string, unknown>) {
  const segredo = (await lerConfig(["segredo"])).segredo;
  const recebido = req.headers.get("x-notificacao-segredo") ?? "";
  if (!segredo || !iguais(recebido, segredo)) return json({ erro: "não autorizado" }, 401);

  const id = String(corpo.agendamento_id ?? "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return json({ erro: "id inválido" }, 400);
  const ator = typeof corpo.ator === "string" ? corpo.ator : null;

  const { data: ag } = await servico.from("agendamentos")
    .select("id, inicio, nome, status, servico_id, barbeiro_id").eq("id", id).maybeSingle();
  if (!ag) return json({ ok: true, ignorado: "agendamento não encontrado" });
  /* Se o estado mudou de novo enquanto a chamada viajava, não avisa algo que já não vale. */
  if (tipo === "novo" && ag.status === "cancelado") return json({ ok: true, ignorado: "já cancelado" });
  if (tipo === "cancelado" && ag.status !== "cancelado") return json({ ok: true, ignorado: "não está cancelado" });

  const [{ data: sv }, { data: bb }, { data: cfg }] = await Promise.all([
    servico.from("servicos").select("nome").eq("id", ag.servico_id).maybeSingle(),
    servico.from("barbeiros").select("nome").eq("id", ag.barbeiro_id).maybeSingle(),
    servico.from("configuracao").select("fuso_horario").eq("id", 1).maybeSingle(),
  ]);

  const nome = String(ag.nome).slice(0, 60);
  const detalhe = [sv?.nome, bb?.nome ? `com ${bb.nome}` : null].filter(Boolean).join(" ");
  const msg: Mensagem = {
    titulo: tipo === "novo" ? "Novo agendamento" : "Agendamento cancelado",
    corpo: `${nome}${detalhe ? " · " + detalhe : ""} · ${quando(ag.inicio, cfg?.fuso_horario || FUSO_PADRAO)}`,
    tag: `agendamento-${ag.id}-${tipo}`,
    url: "./",
  };

  /* Quem fez a mudança (um administrador cancelando pelo painel) não precisa ser avisado dela. */
  const { data: aparelhos } = await servico.from("dispositivos_notificacao").select("id, user_id, endpoint, p256dh, auth");
  const alvo = (aparelhos ?? []).filter((a) => !ator || a.user_id !== ator);
  return json({ ok: true, ...(await enviar(alvo, msg)) });
}

async function comoAdministrador(req: Request, tipo: "chave" | "teste") {
  const usuario = await administradorDaRequisicao(req);
  if (!usuario) return json({ erro: "não autorizado" }, 401);

  if (tipo === "chave") return json({ ok: true, chave: (await chavesVapid()).publica });

  const { data: aparelhos } = await servico.from("dispositivos_notificacao")
    .select("id, user_id, endpoint, p256dh, auth").eq("user_id", usuario);
  if (!aparelhos?.length) return json({ ok: true, enviados: 0, removidos: 0, falhas: 0 });
  return json({
    ok: true,
    ...(await enviar(aparelhos, {
      titulo: "Teste de notificação",
      corpo: "Está funcionando: você vai receber os avisos de agendamento neste aparelho.",
      tag: "teste-notificacao",
      url: "./",
    })),
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ erro: "método não permitido" }, 405);

  let corpo: Record<string, unknown>;
  try {
    corpo = await req.json();
  } catch {
    return json({ erro: "corpo inválido" }, 400);
  }

  try {
    const tipo = corpo?.tipo;
    if (tipo === "novo" || tipo === "cancelado") return await avisarAgendamento(req, tipo, corpo);
    if (tipo === "chave" || tipo === "teste") return await comoAdministrador(req, tipo);
    return json({ erro: "tipo inválido" }, 400);
  } catch (e) {
    console.error("erro inesperado:", (e as Error).message);
    return json({ erro: "falha interna" }, 500);
  }
});
