/* Contas da aba Financeiro. Funções puras (sem banco, sem tela), para poder testar.
   Todo cálculo é feito em centavos inteiros, para a soma nunca dar 0,1 + 0,2 = 0,30000000000000004. */

export const TIPOS = [["ganho", "Ganho"], ["gasto", "Gasto"], ["investimento", "Investimento"]];
export const NOME_TIPO = { ganho: "Ganho", gasto: "Gasto", investimento: "Investimento" };

export const FORMAS = [
  ["", "Não informar"], ["pix", "Pix"], ["dinheiro", "Dinheiro"], ["debito", "Cartão de débito"],
  ["credito", "Cartão de crédito"], ["transferencia", "Transferência"], ["outro", "Outro"]
];
export const NOME_FORMA = Object.fromEntries(FORMAS.filter(([v]) => v));

/* Sugestões para preencher mais rápido; dá para digitar qualquer outra categoria. */
export const CATEGORIAS = {
  ganho: ["Atendimentos", "Produtos vendidos", "Gorjetas", "Outros ganhos"],
  gasto: ["Aluguel", "Energia elétrica", "Água", "Internet", "Produtos e lâminas", "Salários e comissões", "Impostos", "Marketing", "Manutenção", "Outros gastos"],
  investimento: ["Equipamentos", "Móveis e decoração", "Reforma", "Cursos e treinamentos", "Outros investimentos"]
};

export const ITENS_CONSUMO = [
  ["Energia elétrica", "kWh"], ["Água", "m³"], ["Lâminas", "un"], ["Navalhas descartáveis", "un"],
  ["Pó/gel/pomada", "un"], ["Toalhas descartáveis", "un"], ["Álcool/desinfetante", "ml"], ["Gás", "kg"]
];

export const LIMITE_VALOR = 10000000;

/* Lê um valor digitado em reais: "45", "45,5", "1.234,56", "R$ 1234.56". Devolve centavos (inteiro) ou null. */
export function lerCentavos(texto) {
  let s = String(texto ?? "").replace(/R\$/gi, "").replace(/\s/g, "");
  if (!s || !/^[\d.,]+$/.test(s)) return null;
  const temVirgula = s.includes(","), temPonto = s.includes(".");
  if (temVirgula && temPonto) {
    /* o último separador é o decimal; o outro é separador de milhar */
    const decimal = s.lastIndexOf(",") > s.lastIndexOf(".") ? "," : ".";
    const milhar = decimal === "," ? "." : ",";
    s = s.split(milhar).join("").replace(decimal, ".");
  } else if (temVirgula) {
    if ((s.match(/,/g) || []).length > 1) {
      if (!/^[1-9]\d{0,2}(,\d{3})+$/.test(s)) return null;
      s = s.replace(/,/g, "");
    } else s = s.replace(",", ".");
  } else if (temPonto) {
    if ((s.match(/\./g) || []).length > 1 || /^[1-9]\d{0,2}\.\d{3}$/.test(s)) {
      if (!/^[1-9]\d{0,2}(\.\d{3})+$/.test(s)) return null;
      s = s.replace(/\./g, "");
    }
  }
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

/* Igual a lerCentavos, mas em reais, e só aceita valor positivo dentro do limite do banco. */
export function lerValor(texto) {
  const c = lerCentavos(texto);
  if (c == null || c <= 0 || c > LIMITE_VALOR * 100) return null;
  return c / 100;
}

/* Quantidade de consumo (até 3 casas decimais): "320,5", "1.250", "0,75". Devolve número ou null. */
export function lerQuantidade(texto) {
  let s = String(texto ?? "").replace(/\s/g, "");
  if (!s || !/^[\d.,]+$/.test(s)) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  if (!/^\d+(\.\d{1,3})?$/.test(s)) return null;
  const n = Number(s);
  return n > 0 && n <= 1e9 ? n : null;
}

/* Custo opcional do consumo: vazio = sem custo; inválido = undefined (para o formulário reclamar). */
export function lerCusto(texto) {
  if (String(texto ?? "").trim() === "") return null;
  const c = lerCentavos(texto);
  if (c == null || c < 0 || c > LIMITE_VALOR * 100) return undefined;
  return c / 100;
}

/* ---------- meses ("2026-12") ---------- */

export function mesDoDia(dia) { return String(dia).slice(0, 7); }

export function somarMeses(mes, n) {
  const [a, m] = mes.split("-").map(Number);
  const t = a * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}

/* Do primeiro dia do mês até o primeiro dia do mês seguinte (fim não incluído). */
export function limitesDoMes(mes) {
  return { de: `${mes}-01`, ate: `${somarMeses(mes, 1)}-01` };
}

const NOMES_MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export function nomeDoMes(mes) {
  const [a, m] = mes.split("-").map(Number);
  return `${NOMES_MES[m - 1]} de ${a}`;
}

/* "2026-12-01" -> "01/12/2026" */
export function dataBr(dia) {
  const [a, m, d] = String(dia).split("-");
  return `${d}/${m}/${a}`;
}

/* ---------- somas ---------- */

const cents = (v) => Math.round(Number(v) * 100);
const reais = (c) => c / 100;

export function resumir(lancamentos) {
  let ganho = 0, gasto = 0, investimento = 0;
  (lancamentos || []).forEach((l) => {
    const c = cents(l.valor);
    if (l.tipo === "ganho") ganho += c;
    else if (l.tipo === "gasto") gasto += c;
    else if (l.tipo === "investimento") investimento += c;
  });
  return {
    ganhos: reais(ganho),
    gastos: reais(gasto),
    investimentos: reais(investimento),
    lucro: reais(ganho - gasto),                 /* o que sobrou da operação */
    caixa: reais(ganho - gasto - investimento)   /* depois de investir */
  };
}

/* Total por categoria de um tipo, do maior para o menor, com a parte (0 a 1) de cada uma. */
export function porCategoria(lancamentos, tipo) {
  const mapa = new Map();
  let total = 0;
  (lancamentos || []).filter((l) => l.tipo === tipo).forEach((l) => {
    const nome = String(l.categoria).trim();
    const chave = nome.toLowerCase();
    const c = cents(l.valor);
    const atual = mapa.get(chave) || { categoria: nome, centavos: 0 };
    atual.centavos += c;
    mapa.set(chave, atual);
    total += c;
  });
  return [...mapa.values()]
    .sort((a, b) => b.centavos - a.centavos || a.categoria.localeCompare(b.categoria, "pt-BR"))
    .map((x) => ({ categoria: x.categoria, total: reais(x.centavos), parte: total ? x.centavos / total : 0 }));
}

/* Variação em % de "atual" sobre "anterior". null quando não dá para comparar (anterior zerado). */
export function variacao(atual, anterior) {
  if (!anterior) return null;
  return Math.round(((atual - anterior) / Math.abs(anterior)) * 1000) / 10;
}

/* ---------- consumo ---------- */

/* Soma o consumo por item e unidade (Energia em kWh e em outra unidade não se misturam). */
export function agruparConsumo(linhas) {
  const mapa = new Map();
  (linhas || []).forEach((l) => {
    const item = String(l.item).trim(), unidade = String(l.unidade).trim();
    const chave = item.toLowerCase() + "|" + unidade.toLowerCase();
    const atual = mapa.get(chave) || { item, unidade, milesimos: 0, centavos: 0, comCusto: 0, registros: 0 };
    atual.milesimos += Math.round(Number(l.quantidade) * 1000);
    atual.registros += 1;
    if (l.custo != null) { atual.centavos += cents(l.custo); atual.comCusto += 1; }
    mapa.set(chave, atual);
  });
  return [...mapa.values()]
    .map((x) => ({
      item: x.item,
      unidade: x.unidade,
      quantidade: x.milesimos / 1000,
      custo: x.comCusto ? reais(x.centavos) : null,
      registros: x.registros
    }))
    .sort((a, b) => a.item.localeCompare(b.item, "pt-BR"));
}

export function chaveConsumo(g) { return g.item.toLowerCase() + "|" + g.unidade.toLowerCase(); }

/* Número de quantidade para mostrar: até 3 casas, sem zeros sobrando. */
export function formatarQuantidade(n) {
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 }).format(n);
}

/* Valor no campo de edição: 45.5 -> "45,50". */
export function valorParaCampo(n) {
  return n == null ? "" : Number(n).toFixed(2).replace(".", ",");
}
