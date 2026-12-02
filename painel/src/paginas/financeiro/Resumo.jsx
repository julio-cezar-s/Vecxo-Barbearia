import { moeda } from "../../utilitarios/formatar.js";
import { agruparConsumo, chaveConsumo, formatarQuantidade, nomeDoMes, porCategoria, resumir, somarMeses, variacao } from "../../utilitarios/financeiro.js";

function Comparacao({ atual, anterior, mes }) {
  const v = variacao(atual, anterior);
  if (v == null) return <small>{anterior === 0 && atual === 0 ? "sem movimento" : `sem dados em ${nomeDoMes(somarMeses(mes, -1))}`}</small>;
  if (v === 0) return <small>igual ao mês anterior</small>;
  return <small>{v > 0 ? "▲" : "▼"} {Math.abs(v).toLocaleString("pt-BR")}% sobre o mês anterior</small>;
}

function Barras({ titulo, lista, vazio }) {
  return (
    <div className="adm-cartao">
      <h2>{titulo}</h2>
      {lista.length === 0 && <p className="adm-vazio">{vazio}</p>}
      <ul className="fin-barras">
        {lista.map((c) => (
          <li key={c.categoria}>
            <div className="fin-barra-texto"><span>{c.categoria}</span><strong>{moeda.format(c.total)}</strong></div>
            <div className="fin-trilho" aria-hidden="true"><div className="fin-preenchido" style={{ width: Math.max(2, Math.round(c.parte * 100)) + "%" }} /></div>
            <small>{Math.round(c.parte * 100)}% do total</small>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Resumo({ mes, info }) {
  const r = resumir(info.lanc);
  const ant = resumir(info.lancAnt);
  const vazio = info.lanc.length === 0;
  const consumo = agruparConsumo(info.cons);
  const consumoAnt = Object.fromEntries(agruparConsumo(info.consAnt).map((g) => [chaveConsumo(g), g]));

  const cartoes = [
    ["Ganhos", r.ganhos, ant.ganhos],
    ["Gastos", r.gastos, ant.gastos],
    ["Lucro (ganhos − gastos)", r.lucro, ant.lucro],
    ["Investimentos", r.investimentos, ant.investimentos],
    ["Caixa (lucro − investimentos)", r.caixa, ant.caixa]
  ];

  return (
    <>
      <div className="adm-contadores fin">
        {cartoes.map(([nome, valor, anterior]) => (
          <div className={"adm-contador" + (valor < 0 ? " negativo" : "")} key={nome}>
            <strong>{moeda.format(valor)}</strong>
            <span>{nome}</span>
            <Comparacao atual={valor} anterior={anterior} mes={mes} />
          </div>
        ))}
      </div>

      {vazio && <p className="adm-vazio">Nenhum lançamento em {nomeDoMes(mes)}. Use a seção “Ganhos e gastos” para registrar.</p>}

      {info.concluidos && info.concluidos.quantidade > 0 && (
        <p className="adm-pequeno fin-nota">
          Para conferir: {info.concluidos.quantidade} atendimento{info.concluidos.quantidade > 1 ? "s" : ""} concluído{info.concluidos.quantidade > 1 ? "s" : ""} na agenda em {nomeDoMes(mes)}
          {" "}(cerca de {moeda.format(info.concluidos.centavos / 100)} pelos preços de hoje). Esse valor não entra nas contas: o que vale é o que você lançar como ganho.
        </p>
      )}

      {!vazio && (
        <div className="fin-duas">
          <Barras titulo="Para onde foi o dinheiro" lista={porCategoria(info.lanc, "gasto")} vazio="Nenhum gasto no mês." />
          <Barras titulo="De onde veio o dinheiro" lista={porCategoria(info.lanc, "ganho")} vazio="Nenhum ganho no mês." />
        </div>
      )}
      {!vazio && porCategoria(info.lanc, "investimento").length > 0 && (
        <Barras titulo="Investimentos" lista={porCategoria(info.lanc, "investimento")} vazio="" />
      )}

      <div className="adm-cartao">
        <h2>Consumo do mês</h2>
        {consumo.length === 0 && <p className="adm-vazio">Nenhum consumo registrado. Use a seção “Consumo”.</p>}
        {consumo.length > 0 && (
          <div className="adm-tabela-rolagem">
            <table className="adm-tabela fin-tabela">
              <thead><tr><th>Item</th><th>Usado</th><th>Mês anterior</th><th>Custo informado</th></tr></thead>
              <tbody>
                {consumo.map((g) => {
                  const a = consumoAnt[chaveConsumo(g)];
                  const v = a ? variacao(g.quantidade, a.quantidade) : null;
                  return (
                    <tr key={chaveConsumo(g)}>
                      <td>{g.item}</td>
                      <td>{formatarQuantidade(g.quantidade)} {g.unidade}</td>
                      <td>{a ? <>{formatarQuantidade(a.quantidade)} {a.unidade}{v != null && v !== 0 && <small> ({v > 0 ? "▲" : "▼"} {Math.abs(v).toLocaleString("pt-BR")}%)</small>}</> : "—"}</td>
                      <td>{g.custo != null ? moeda.format(g.custo) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="adm-pequeno">O custo do consumo é só informativo e não entra no saldo. O dinheiro que você pagou (conta de luz, compra de lâminas) deve ser lançado como gasto.</p>
      </div>
    </>
  );
}
