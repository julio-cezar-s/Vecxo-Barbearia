/* Gera o texto de um configuracao.js (cópia de reserva do site) a partir dos dados do banco. */
import { DIAS, formatarFone } from "./formatar.js";

const js = (v) => JSON.stringify(v);
const objetoLinha = (o) => "{ " + Object.keys(o).map((k) => `${k}: ${js(o[k])}`).join(", ") + " }";

export function gerarConfiguracao(d) {
  const c = d.config;
  const L = [];
  L.push("/* ==========================================================");
  L.push("   CONFIGURAÇÃO DA BARBEARIA (cópia de reserva)");
  L.push("   Gerada pelo painel. O site usa estes dados quando o Supabase");
  L.push("   está fora do ar. Os dados de verdade ficam no banco.");
  L.push("   ========================================================== */");
  L.push('window.Navalha = window.Navalha || {};');
  L.push("");
  L.push("Navalha.config = {");
  L.push(`  email: ${js(c.email)},`);
  L.push(`  instagram: ${js(c.instagram)},`);
  L.push(`  endereco: ${js(c.endereco)},`);
  L.push(`  referencia: ${js(c.referencia)},`);
  L.push(`  fusoHorario: ${js(c.fuso_horario)}`);
  L.push("};");
  L.push("");
  L.push("Navalha.contatos = [");
  d.contatos.forEach((ct, i) => {
    const o = { rotulo: ct.rotulo, tipo: ct.tipo, numero: ct.numero, exibicao: ct.exibicao || formatarFone(ct.numero) };
    if (ct.tipo === "whatsapp") o.principal = Boolean(ct.principal);
    L.push("  " + objetoLinha(o) + (i < d.contatos.length - 1 ? "," : ""));
  });
  L.push("];");
  L.push("");
  L.push("Navalha.horarios = {");
  for (let dia = 0; dia <= 6; dia++) {
    const h = d.horarios[dia];
    L.push(`  ${dia}: ${h ? `[${h[0]}, ${h[1]}]` : "null"}${dia < 6 ? "," : ""}`);
  }
  L.push("};");
  L.push("");
  L.push(`Navalha.dias = ${js(DIAS)};`);
  L.push("");
  const categorias = { todos: "Todos" };
  d.categorias.forEach((k) => { categorias[k.id] = k.nome; });
  L.push(`Navalha.categorias = ${objetoLinha(categorias)};`);
  L.push("");
  const servicos = d.servicos.filter((s) => s.ativo);
  L.push("Navalha.servicos = [");
  servicos.forEach((s, i) => {
    L.push("  " + objetoLinha({ id: s.id, nome: s.nome, categoria: s.categoria, descricao: s.descricao, min: s.duracao_min, preco: Number(s.preco) }) + (i < servicos.length - 1 ? "," : ""));
  });
  L.push("];");
  L.push("");
  const barbeiros = d.barbeiros.filter((b) => b.ativo);
  L.push("Navalha.barbeiros = [");
  barbeiros.forEach((b, i) => {
    L.push("  " + objetoLinha({ id: b.id, nome: b.nome, funcao: b.funcao, bio: b.bio, especialidades: b.especialidades, dias: b.dias }) + (i < barbeiros.length - 1 ? "," : ""));
  });
  L.push("];");
  L.push("");
  return L.join("\n");
}
