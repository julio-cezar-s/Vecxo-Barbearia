/* Todas as conversas com o banco (Supabase) ficam aqui. */
import { supabase } from "../configuracao/supabase.js";
import { formatarFone } from "../utilitarios/formatar.js";
import { fixarIds } from "../utilitarios/listas.js";
import { numero } from "../utilitarios/validar.js";

const CONFIG_PADRAO = { email: "", instagram: "", endereco: "", referencia: "", fuso_horario: "America/Porto_Velho" };

/* Traduz os erros do banco para frases que fazem sentido. */
function traduzir(erro) {
  const texto = `${erro.message || ""}`;
  if (erro.code === "23503") return new Error("Este item já tem agendamentos. Desative-o em vez de remover.");
  if (erro.code === "42501" || /row-level security|permission denied/i.test(texto)) return new Error("Sem permissão para salvar. Saia e entre de novo.");
  if (erro.code === "23505") return new Error("Já existe um item com esse nome ou valor.");
  if (erro.code === "23P01") return new Error("Esse horário conflita com outro agendamento do mesmo barbeiro.");
  return new Error(texto || "Erro ao falar com o banco de dados.");
}

function checar(resposta) {
  if (resposta.error) throw traduzir(resposta.error);
  return resposta.data;
}

export async function carregarTudo() {
  const [config, contatos, horarios, categorias, servicos, barbeiros, vagas] = await Promise.all([
    supabase.from("configuracao").select("*").eq("id", 1).maybeSingle(),
    supabase.from("contatos").select("*").order("ordem"),
    supabase.from("horarios").select("*"),
    supabase.from("categorias").select("*").order("ordem"),
    supabase.from("servicos").select("*").order("ordem"),
    supabase.from("barbeiros").select("*").order("ordem"),
    supabase.from("vagas").select("*").order("ordem")
  ]);

  const mapaHorarios = {};
  for (let d = 0; d <= 6; d++) mapaHorarios[d] = null;
  (checar(horarios) || []).forEach((h) => { mapaHorarios[h.dia_semana] = h.abre == null ? null : [h.abre, h.fecha]; });

  return {
    config: { ...CONFIG_PADRAO, ...(checar(config) || {}) },
    contatos: checar(contatos) || [],
    horarios: mapaHorarios,
    categorias: checar(categorias) || [],
    servicos: checar(servicos) || [],
    barbeiros: checar(barbeiros) || [],
    /* Se a tabela de vagas ainda não existir, o resto do painel continua funcionando. */
    vagas: vagas.error ? [] : vagas.data || [],
    vagasOk: !vagas.error
  };
}

/* Grava a lista inteira: cria/atualiza os itens e apaga os que saíram. */
async function sincronizar(tabela, atuais, originais) {
  if (atuais.length) checar(await supabase.from(tabela).upsert(atuais, { onConflict: "id" }));
  const mantidos = new Set(atuais.map((i) => i.id));
  const remover = originais.map((i) => i.id).filter((id) => !mantidos.has(id));
  if (remover.length) checar(await supabase.from(tabela).delete().in("id", remover));
}

export async function salvarNegocio({ config, contatos }, contatosOriginais) {
  checar(await supabase.from("configuracao").upsert({
    id: 1,
    email: config.email.trim(),
    instagram: config.instagram.trim(),
    endereco: config.endereco.trim(),
    referencia: config.referencia.trim(),
    fuso_horario: config.fuso_horario,
    atualizado_em: new Date().toISOString()
  }));

  const linhas = contatos.map((c, i) => {
    const digitos = String(c.numero).replace(/\D/g, "");
    return {
      id: c.id,
      rotulo: c.rotulo.trim(),
      tipo: c.tipo,
      numero: digitos,
      exibicao: (c.exibicao || "").trim() || formatarFone(digitos),
      principal: c.tipo === "whatsapp" && Boolean(c.principal),
      ordem: i + 1
    };
  });
  /* O principal precisa ser escolhido de propósito (a validação exige). Nenhum número é marcado sozinho. */

  /* Desmarca o principal antigo antes, por causa da regra "só um principal". */
  checar(await supabase.from("contatos").update({ principal: false }).eq("principal", true));
  await sincronizar("contatos", linhas, contatosOriginais);
}

export async function salvarHorarios(horarios) {
  const linhas = [0, 1, 2, 3, 4, 5, 6].map((d) => ({
    dia_semana: d,
    abre: horarios[d] ? Number(horarios[d][0]) : null,
    fecha: horarios[d] ? Number(horarios[d][1]) : null
  }));
  checar(await supabase.from("horarios").upsert(linhas, { onConflict: "dia_semana" }));
}

export async function salvarServicos(servicos, originais) {
  const comIds = fixarIds(servicos, originais.map((s) => s.id));
  const linhas = comIds.map((s, i) => ({
    id: s.id,
    nome: s.nome.trim(),
    categoria: s.categoria,
    descricao: (s.descricao || "").trim(),
    duracao_min: numero(s.duracao_min),
    preco: numero(s.preco),
    ordem: i + 1,
    ativo: Boolean(s.ativo)
  }));
  await sincronizar("servicos", linhas, originais);
}

export async function salvarEquipe(barbeiros, originais) {
  const comIds = fixarIds(barbeiros, originais.map((b) => b.id));
  const linhas = comIds.map((b, i) => ({
    id: b.id,
    nome: b.nome.trim(),
    funcao: (b.funcao || "").trim() || "Barbeiro",
    bio: (b.bio || "").trim(),
    especialidades: b.especialidades,
    dias: (b.dias || "").trim() || "Seg a sáb",
    foto_url: b.foto_url || null,
    ordem: i + 1,
    ativo: Boolean(b.ativo)
  }));
  await sincronizar("barbeiros", linhas, originais);
}

export async function salvarVagas(vagas, originais) {
  const comIds = fixarIds(vagas, originais.map((v) => v.id));
  const linhas = comIds.map((v, i) => ({
    id: v.id,
    titulo: v.titulo.trim(),
    modelo: v.modelo,
    modelo_texto: v.modelo === "outro" ? (v.modelo_texto || "").trim() : "",
    descricao: (v.descricao || "").trim(),
    requisitos: (v.requisitos || "").trim(),
    ativo: Boolean(v.ativo),
    ordem: i + 1
  }));
  await sincronizar("vagas", linhas, originais);
}

/* ---------- Agendamentos ---------- */

export async function listarAgendamentos(de, ate) {
  let consulta = supabase
    .from("agendamentos")
    .select("id, criado_em, inicio, fim, nome, telefone, status, servicos(nome, preco), barbeiros(nome)")
    .order("inicio", { ascending: true });
  if (de) consulta = consulta.gte("inicio", de.toISOString());
  if (ate) consulta = consulta.lt("inicio", ate.toISOString());
  return checar(await consulta) || [];
}

/* Quantos pedidos ainda esperam resposta (só de agora em diante: pedido pendente de dia que já passou não é novidade). */
export async function contarPendentes() {
  const { count, error } = await supabase
    .from("agendamentos")
    .select("id", { count: "exact", head: true })
    .eq("status", "pendente")
    .gte("inicio", new Date().toISOString());
  if (error) throw new Error(error.message);
  return count || 0;
}

export async function mudarStatus(id, status) {
  checar(await supabase.from("agendamentos").update({ status }).eq("id", id));
}

export async function excluirAgendamento(id) {
  checar(await supabase.from("agendamentos").delete().eq("id", id));
}

/* ---------- Avaliações dos clientes ---------- */

export async function listarAvaliacoes() {
  /* Os nomes vêm de consultas à parte: avaliacoes não tem vínculo (chave estrangeira) com servicos/barbeiros. */
  const [r, serv, barb] = await Promise.all([
    supabase
      .from("avaliacoes")
      .select("id, criado_em, nome, nota_barbeiro, nota_servico, comentario, status, servico_id, barbeiro_id")
      .order("criado_em", { ascending: false })
      .limit(300),
    supabase.from("servicos").select("id, nome"),
    supabase.from("barbeiros").select("id, nome")
  ]);
  if (r.error) {
    /* Só diz que falta a tabela quando ela realmente não existe; qualquer outro erro aparece como está. */
    const semTabela = r.error.code === "42P01" || r.error.code === "PGRST205";
    return { ok: false, semTabela, erro: semTabela ? "" : traduzir(r.error).message, linhas: [] };
  }
  const nomeServico = Object.fromEntries((serv.data || []).map((s) => [s.id, s.nome]));
  const nomeBarbeiro = Object.fromEntries((barb.data || []).map((b) => [b.id, b.nome]));
  const linhas = (r.data || []).map((l) => ({
    ...l,
    servicos: { nome: nomeServico[l.servico_id] },
    barbeiros: { nome: nomeBarbeiro[l.barbeiro_id] }
  }));
  return { ok: true, semTabela: false, erro: "", linhas };
}

export async function mudarStatusAvaliacao(id, status) {
  checar(await supabase.from("avaliacoes").update({ status }).eq("id", id));
}

export async function excluirAvaliacao(id) {
  checar(await supabase.from("avaliacoes").delete().eq("id", id));
}

/* ---------- Financeiro (só administradores; ver supabase/10-financeiro.sql) ---------- */

/* Se as tabelas ainda não existirem, a aba avisa em vez de quebrar o resto do painel. */
function resultadoFinanceiro(r) {
  if (r.error) {
    const semTabela = r.error.code === "42P01" || r.error.code === "PGRST205";
    return { ok: false, semTabela, erro: semTabela ? "" : traduzir(r.error).message, linhas: [] };
  }
  return { ok: true, semTabela: false, erro: "", linhas: r.data || [] };
}

/* de/ate são dias "AAAA-MM-DD"; "ate" não entra. */
export async function listarLancamentos(de, ate) {
  return resultadoFinanceiro(await supabase
    .from("financeiro_lancamentos")
    .select("id, data, tipo, categoria, descricao, valor, forma")
    .gte("data", de).lt("data", ate)
    .order("data", { ascending: false }).order("criado_em", { ascending: false })
    .limit(2000));
}

export async function salvarLancamento(l) {
  const linha = {
    data: l.data,
    tipo: l.tipo,
    categoria: l.categoria.trim(),
    descricao: (l.descricao || "").trim(),
    valor: l.valor,
    forma: l.forma || null
  };
  if (l.id) checar(await supabase.from("financeiro_lancamentos").update(linha).eq("id", l.id));
  else checar(await supabase.from("financeiro_lancamentos").insert(linha));
}

export async function excluirLancamento(id) {
  checar(await supabase.from("financeiro_lancamentos").delete().eq("id", id));
}

export async function listarConsumo(de, ate) {
  return resultadoFinanceiro(await supabase
    .from("financeiro_consumo")
    .select("id, data, item, quantidade, unidade, custo, observacao")
    .gte("data", de).lt("data", ate)
    .order("data", { ascending: false }).order("criado_em", { ascending: false })
    .limit(2000));
}

export async function salvarConsumo(c) {
  const linha = {
    data: c.data,
    item: c.item.trim(),
    quantidade: c.quantidade,
    unidade: c.unidade.trim(),
    custo: c.custo,
    observacao: (c.observacao || "").trim()
  };
  if (c.id) checar(await supabase.from("financeiro_consumo").update(linha).eq("id", c.id));
  else checar(await supabase.from("financeiro_consumo").insert(linha));
}

export async function excluirConsumo(id) {
  checar(await supabase.from("financeiro_consumo").delete().eq("id", id));
}
