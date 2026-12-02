/* Testa as contas da aba Financeiro (painel/src/utilitarios/financeiro.js): leitura de valores digitados,
   somas em centavos, meses, categorias, consumo e variação. Sem navegador e sem banco. */
import {
  lerValor, lerCentavos, lerQuantidade, lerCusto, somarMeses, limitesDoMes, nomeDoMes, mesDoDia, dataBr,
  resumir, porCategoria, variacao, agruparConsumo, formatarQuantidade, valorParaCampo
} from "../../painel/src/utilitarios/financeiro.js";

let ok = 0, falhas = 0;
function chk(nome, condicao, detalhe) {
  if (condicao) { ok++; console.log("PASS | " + nome); }
  else { falhas++; console.log("FAIL | " + nome + (detalhe ? " -> " + detalhe : "")); }
}
const igual = (nome, obtido, esperado) => chk(nome, JSON.stringify(obtido) === JSON.stringify(esperado), "obtido " + JSON.stringify(obtido) + ", esperado " + JSON.stringify(esperado));

/* ---------- valores digitados ---------- */
igual("45 -> 45", lerValor("45"), 45);
igual("45,5 -> 45.5", lerValor("45,5"), 45.5);
igual("45,50 -> 45.5", lerValor("45,50"), 45.5);
igual("1.234,56 -> 1234.56", lerValor("1.234,56"), 1234.56);
igual("1234,56 -> 1234.56", lerValor("1234,56"), 1234.56);
igual("1234.56 (ponto decimal) -> 1234.56", lerValor("1234.56"), 1234.56);
igual("1,234.56 (estilo americano) -> 1234.56", lerValor("1,234.56"), 1234.56);
igual("1.250 (milhar) -> 1250", lerValor("1.250"), 1250);
igual("1.250.000 -> 1250000", lerValor("1.250.000"), 1250000);
igual("R$ 1.250,90 -> 1250.9", lerValor("R$ 1.250,90"), 1250.9);
igual("  45  com espaços", lerValor("  45  "), 45);
igual("0,01 -> 0.01", lerValor("0,01"), 0.01);
igual("0 não vale", lerValor("0"), null);
igual("0,00 não vale", lerValor("0,00"), null);
igual("vazio não vale", lerValor(""), null);
igual("null não vale", lerValor(null), null);
igual("letras não valem", lerValor("abc"), null);
igual("negativo não vale", lerValor("-5"), null);
igual("1,234 não vale (3 casas depois da vírgula)", lerValor("1,234"), null);
igual("1,234,567 -> 1234567", lerValor("1,234,567"), 1234567);
igual("12,345,678 passa do limite", lerValor("12,345,678"), null);
igual("1,2,3 não vale", lerValor("1,2,3"), null);
igual("acima do limite não vale", lerValor("10000000,01"), null);
igual("no limite vale", lerValor("10000000"), 10000000);
igual("centavos exatos de 0,1+0,2", lerCentavos("0,1") + lerCentavos("0,2"), 30);
igual("1,005 não vale (3 casas, não é milhar)", lerCentavos("1,005"), null);

/* ---------- quantidades e custo ---------- */
igual("quantidade 320,5", lerQuantidade("320,5"), 320.5);
igual("quantidade 1.250", lerQuantidade("1.250"), 1250);
igual("quantidade 0,75", lerQuantidade("0,75"), 0.75);
igual("quantidade 0,125 (3 casas)", lerQuantidade("0,125"), 0.125);
igual("quantidade 0 não vale", lerQuantidade("0"), null);
igual("quantidade 4 casas não vale", lerQuantidade("0,1234"), null);
igual("quantidade texto não vale", lerQuantidade("dez"), null);
/* ponto com zero à esquerda é decimal, nunca milhar (antes "0.750" virava 750) */
igual("quantidade 0.750 (ponto decimal) -> 0.75", lerQuantidade("0.750"), 0.75);
igual("quantidade 0.125 (ponto decimal) -> 0.125", lerQuantidade("0.125"), 0.125);
igual("quantidade 0.5 -> 0.5", lerQuantidade("0.5"), 0.5);
igual("quantidade 1.500 continua milhar -> 1500", lerQuantidade("1.500"), 1500);
igual("quantidade 12.345.678 -> 12345678", lerQuantidade("12.345.678"), 12345678);
igual("quantidade 01.500 é decimal (1.5), não milhar", lerQuantidade("01.500"), 1.5);
igual("valor 0.500 não vira R$ 500 (recusa)", lerValor("0.500"), null);
igual("valor 0.50 -> 0.5", lerValor("0.50"), 0.5);
igual("valor 0.5 -> 0.5", lerValor("0.5"), 0.5);
igual("valor 1.500 continua milhar -> 1500", lerValor("1.500"), 1500);
igual("valor 0,500,000 não vale", lerValor("0,500,000"), null);
igual("custo vazio = sem custo", lerCusto(""), null);
igual("custo só espaços = sem custo", lerCusto("   "), null);
igual("custo 410,20", lerCusto("410,20"), 410.2);
igual("custo 0 vale (grátis)", lerCusto("0"), 0);
igual("custo inválido = undefined", lerCusto("abc"), undefined);

/* ---------- meses ---------- */
igual("mês seguinte", somarMeses("2026-11", 1), "2026-12");
igual("virada de ano para frente", somarMeses("2026-12", 1), "2027-01");
igual("virada de ano para trás", somarMeses("2026-01", -1), "2025-12");
igual("12 meses atrás", somarMeses("2026-03", -12), "2025-03");
igual("limites de dezembro", limitesDoMes("2026-12"), { de: "2026-12-01", ate: "2027-01-01" });
igual("limites de fevereiro", limitesDoMes("2026-02"), { de: "2026-02-01", ate: "2026-03-01" });
igual("nome do mês", nomeDoMes("2026-12"), "dezembro de 2026");
igual("nome de março", nomeDoMes("2026-03"), "março de 2026");
igual("mês de um dia", mesDoDia("2026-12-01"), "2026-12");
igual("data BR", dataBr("2026-12-01"), "01/12/2026");

/* ---------- resumo ---------- */
const lanc = [
  { tipo: "ganho", categoria: "Atendimentos", valor: "4500.10" },
  { tipo: "ganho", categoria: "Produtos vendidos", valor: 300.2 },
  { tipo: "gasto", categoria: "Aluguel", valor: 1500 },
  { tipo: "gasto", categoria: "Energia elétrica", valor: 410.2 },
  { tipo: "gasto", categoria: "energia elétrica", valor: 0.1 },
  { tipo: "investimento", categoria: "Equipamentos", valor: 1200.5 }
];
const r = resumir(lanc);
igual("ganhos somados", r.ganhos, 4800.3);
igual("gastos somados", r.gastos, 1910.3);
igual("investimentos somados", r.investimentos, 1200.5);
igual("lucro = ganhos - gastos", r.lucro, 2890);
igual("caixa = lucro - investimentos", r.caixa, 1689.5);
igual("resumo vazio", resumir([]), { ganhos: 0, gastos: 0, investimentos: 0, lucro: 0, caixa: 0 });
igual("resumo sem lista", resumir(null).caixa, 0);
chk("0,1 + 0,2 sem erro de ponto flutuante", resumir([{ tipo: "ganho", valor: 0.1 }, { tipo: "ganho", valor: 0.2 }]).ganhos === 0.3);
igual("prejuízo fica negativo", resumir([{ tipo: "gasto", valor: 50 }]).lucro, -50);
igual("tipo desconhecido é ignorado", resumir([{ tipo: "outro", valor: 99 }]).ganhos, 0);

/* ---------- categorias ---------- */
const gastos = porCategoria(lanc, "gasto");
igual("gastos por categoria (agrupa maiúsculas e minúsculas)", gastos.map((g) => [g.categoria, g.total]), [["Aluguel", 1500], ["Energia elétrica", 410.3]]);
chk("partes somam 1", Math.abs(gastos.reduce((s, g) => s + g.parte, 0) - 1) < 1e-9);
igual("categorias de tipo sem lançamento", porCategoria(lanc, "investimento").length, 1);
igual("categorias de lista vazia", porCategoria([], "gasto"), []);

/* ---------- variação ---------- */
igual("variação +50%", variacao(150, 100), 50);
igual("variação -25%", variacao(75, 100), -25);
igual("variação sem mês anterior", variacao(100, 0), null);
igual("variação igual", variacao(100, 100), 0);
igual("variação com 1 casa", variacao(110.5, 100), 10.5);
igual("variação sobre prejuízo", variacao(-50, -100), 50);

/* ---------- consumo ---------- */
const cons = [
  { item: "Energia elétrica", unidade: "kWh", quantidade: "320.5", custo: "410.20" },
  { item: "energia elétrica", unidade: "kWh", quantidade: 100.25, custo: null },
  { item: "Energia elétrica", unidade: "MWh", quantidade: 1, custo: null },
  { item: "Lâminas", unidade: "un", quantidade: 40, custo: null }
];
const g = agruparConsumo(cons);
igual("itens separados por unidade", g.map((x) => [x.item, x.unidade, x.quantidade]), [["Energia elétrica", "kWh", 420.75], ["Energia elétrica", "MWh", 1], ["Lâminas", "un", 40]]);
igual("custo só dos registros com custo", g[0].custo, 410.2);
igual("sem custo informado = null", g[2].custo, null);
igual("registros contados", g[0].registros, 2);
chk("quantidade sem erro de ponto flutuante", agruparConsumo([{ item: "Água", unidade: "m³", quantidade: 0.1 }, { item: "Água", unidade: "m³", quantidade: 0.2 }])[0].quantidade === 0.3);
igual("formatar quantidade", formatarQuantidade(1250.5), "1.250,5");
igual("formatar quantidade inteira", formatarQuantidade(40), "40");
igual("valor para o campo", valorParaCampo(45.5), "45,50");
igual("valor nulo para o campo", valorParaCampo(null), "");
igual("ida e volta valor -> campo -> valor", lerValor(valorParaCampo(1234.56)), 1234.56);

console.log(`\n${ok} passaram, ${falhas} falharam`);
process.exit(falhas ? 1 : 0);
