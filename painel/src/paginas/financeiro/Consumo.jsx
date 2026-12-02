import { useState } from "react";
import Campo from "../../componentes/Campo.jsx";
import { useAviso } from "../../componentes/Aviso.jsx";
import { excluirConsumo, salvarConsumo } from "../../dados/consultas.js";
import { moeda } from "../../utilitarios/formatar.js";
import { ITENS_CONSUMO, agruparConsumo, chaveConsumo, dataBr, formatarQuantidade, lerCusto, lerQuantidade, limitesDoMes, valorParaCampo, variacao } from "../../utilitarios/financeiro.js";

function vazio(mes, hoje) {
  return { id: null, data: hoje.startsWith(mes) ? hoje : limitesDoMes(mes).de, item: "", quantidade: "", unidade: "", custo: "", observacao: "" };
}

function validar(f) {
  const erros = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.data) || f.data < "2020-01-01" || f.data > "2100-01-01") erros.push("Data: informe uma data válida.");
  const item = f.item.trim();
  if (item.length < 2 || item.length > 60) erros.push("Item: use de 2 a 60 letras (ex.: Energia elétrica).");
  if (lerQuantidade(f.quantidade) == null) erros.push("Quantidade: informe um número maior que zero, como 320,5.");
  const un = f.unidade.trim();
  if (un.length < 1 || un.length > 12) erros.push("Unidade: use de 1 a 12 letras (ex.: kWh, un).");
  if (lerCusto(f.custo) === undefined) erros.push("Custo: deixe em branco ou informe um valor como 410,20.");
  if (f.observacao.length > 200) erros.push("Observação: no máximo 200 caracteres.");
  return erros;
}

export default function Consumo({ mes, hoje, linhas, anteriores, recarregar }) {
  const avisar = useAviso();
  const [form, setForm] = useState(() => vazio(mes, hoje));
  const [erros, setErros] = useState([]);
  const [salvando, setSalvando] = useState(false);
  const [trabalhando, setTrabalhando] = useState("");

  const mudar = (campo) => (valor) => setForm((f) => ({ ...f, [campo]: valor }));
  const editando = Boolean(form.id);

  /* Ao escolher um item sugerido, já preenche a unidade usual. */
  function mudarItem(valor) {
    setForm((f) => {
      const sugerido = ITENS_CONSUMO.find(([n]) => n.toLowerCase() === valor.trim().toLowerCase());
      return { ...f, item: valor, unidade: sugerido && !f.unidade.trim() ? sugerido[1] : f.unidade };
    });
  }

  async function enviar(e) {
    e.preventDefault();
    const problemas = validar(form);
    setErros(problemas);
    if (problemas.length) return;
    setSalvando(true);
    try {
      await salvarConsumo({ ...form, quantidade: lerQuantidade(form.quantidade), custo: lerCusto(form.custo) });
      avisar(editando ? "Registro atualizado." : "Consumo registrado.");
      setForm(vazio(mes, hoje));
      await recarregar();
    } catch (err) {
      setErros([err.message]);
    } finally {
      setSalvando(false);
    }
  }

  function editar(c) {
    setForm({ id: c.id, data: c.data, item: c.item, quantidade: String(c.quantidade).replace(".", ","), unidade: c.unidade, custo: valorParaCampo(c.custo), observacao: c.observacao || "" });
    setErros([]);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function excluir(c) {
    if (!confirm(`Excluir o registro de ${c.item} (${formatarQuantidade(c.quantidade)} ${c.unidade})?`)) return;
    setTrabalhando(c.id);
    try {
      await excluirConsumo(c.id);
      if (form.id === c.id) setForm(vazio(mes, hoje));
      avisar("Registro excluído.");
      await recarregar();
    } catch (err) {
      avisar(err.message);
    } finally {
      setTrabalhando("");
    }
  }

  const grupos = agruparConsumo(linhas);
  const anteriorPor = Object.fromEntries(agruparConsumo(anteriores).map((g) => [chaveConsumo(g), g]));

  return (
    <>
      <form className="adm-cartao" onSubmit={enviar} noValidate>
        <h2>{editando ? "Editar registro de consumo" : "Registrar consumo"}</h2>
        <p className="adm-pequeno">Anote quanto foi usado (ex.: 320 kWh de energia, 40 lâminas). O custo é opcional e só informativo: ele não entra no saldo. O que você pagou deve ser lançado como gasto em “Ganhos e gastos”.</p>
        <div className="fin-grade">
          <Campo id="fc-data" rotulo="Data" tipo="date" valor={form.data} aoMudar={mudar("data")} min="2020-01-01" max="2100-01-01" />
          <Campo id="fc-item" rotulo="Item" valor={form.item} aoMudar={mudarItem} list="fc-sugestoes" maxLength={60} placeholder="Escolha ou digite" />
          <datalist id="fc-sugestoes">{ITENS_CONSUMO.map(([n]) => <option key={n} value={n} />)}</datalist>
          <Campo id="fc-qtd" rotulo="Quantidade" tipo="number" valor={form.quantidade} aoMudar={mudar("quantidade")} placeholder="0" />
          <Campo id="fc-un" rotulo="Unidade" valor={form.unidade} aoMudar={mudar("unidade")} maxLength={12} placeholder="kWh, un, ml…" />
          <Campo id="fc-custo" rotulo="Custo (R$, opcional)" tipo="number" valor={form.custo} aoMudar={mudar("custo")} placeholder="0,00" />
          <Campo id="fc-obs" rotulo="Observação (opcional)" valor={form.observacao} aoMudar={mudar("observacao")} maxLength={200} classe="largo" placeholder="Ex.: leitura do medidor" />
        </div>
        {erros.length > 0 && <ul className="erro fin-erros" role="alert">{erros.map((x) => <li key={x}>{x}</li>)}</ul>}
        <div className="adm-acoes-linha">
          <button className="btn primary" type="submit" disabled={salvando}>{salvando ? "Salvando…" : editando ? "Salvar alterações" : "Adicionar"}</button>
          {editando && <button className="btn" type="button" onClick={() => { setForm(vazio(mes, hoje)); setErros([]); }}>Cancelar edição</button>}
        </div>
      </form>

      {grupos.length > 0 && (
        <div className="adm-contadores fin">
          {grupos.map((g) => {
            const a = anteriorPor[chaveConsumo(g)];
            const v = a ? variacao(g.quantidade, a.quantidade) : null;
            return (
              <div className="adm-contador" key={chaveConsumo(g)}>
                <strong>{formatarQuantidade(g.quantidade)} <small>{g.unidade}</small></strong>
                <span>{g.item}</span>
                <small>
                  {g.custo != null ? `${moeda.format(g.custo)} informados` : "sem custo informado"}
                  {g.custo != null && g.quantidade > 0 && ` · média ${moeda.format(g.custo / g.quantidade)}/${g.unidade}`}
                </small>
                <small>{v == null ? (a ? "" : "sem dados no mês anterior") : v === 0 ? "igual ao mês anterior" : `${v > 0 ? "▲" : "▼"} ${Math.abs(v).toLocaleString("pt-BR")}% sobre o mês anterior`}</small>
              </div>
            );
          })}
        </div>
      )}

      <div className="adm-lista">
        {linhas.length === 0 && <p className="adm-vazio">Nenhum consumo registrado neste mês.</p>}
        {linhas.map((c) => (
          <article className="adm-item fin-lanc" key={c.id}>
            <div className="adm-item-topo">
              <h2>{c.item}</h2>
              <strong className="fin-valor">{formatarQuantidade(c.quantidade)} {c.unidade}</strong>
            </div>
            <p className="adm-pequeno">{dataBr(c.data)}{c.custo != null ? " · custo " + moeda.format(c.custo) : ""}{c.observacao ? " · " + c.observacao : ""}</p>
            <div className="adm-acoes-celula">
              <button type="button" className="btn small" disabled={trabalhando === c.id} onClick={() => editar(c)}>Editar</button>
              <button type="button" className="btn small perigo" disabled={trabalhando === c.id} onClick={() => excluir(c)}>Excluir</button>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
