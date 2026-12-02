import { useState } from "react";
import Campo from "../../componentes/Campo.jsx";
import { useAviso } from "../../componentes/Aviso.jsx";
import { excluirLancamento, salvarLancamento } from "../../dados/consultas.js";
import { moeda } from "../../utilitarios/formatar.js";
import { CATEGORIAS, FORMAS, NOME_FORMA, NOME_TIPO, TIPOS, dataBr, lerValor, limitesDoMes, valorParaCampo } from "../../utilitarios/financeiro.js";

/* Dia inicial do formulário: hoje, se estiver no mês aberto; senão o primeiro dia do mês. */
function diaInicial(mes, hoje) { return hoje.startsWith(mes) ? hoje : limitesDoMes(mes).de; }

function vazio(mes, hoje, tipo = "ganho") {
  return { id: null, tipo, data: diaInicial(mes, hoje), categoria: "", descricao: "", valor: "", forma: "" };
}

function validar(f) {
  const erros = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.data) || f.data < "2020-01-01" || f.data > "2100-01-01") erros.push("Data: informe uma data válida.");
  const cat = f.categoria.trim();
  if (cat.length < 2 || cat.length > 40) erros.push("Categoria: use de 2 a 40 letras (ex.: Aluguel).");
  if (lerValor(f.valor) == null) erros.push("Valor: informe um valor maior que zero, como 45 ou 1.250,90.");
  if (f.descricao.length > 200) erros.push("Descrição: no máximo 200 caracteres.");
  return erros;
}

export default function Lancamentos({ mes, hoje, linhas, recarregar }) {
  const avisar = useAviso();
  const [form, setForm] = useState(() => vazio(mes, hoje));
  const [erros, setErros] = useState([]);
  const [salvando, setSalvando] = useState(false);
  const [filtro, setFiltro] = useState("");
  const [trabalhando, setTrabalhando] = useState("");

  const mudar = (campo) => (valor) => setForm((f) => ({ ...f, [campo]: valor }));
  const editando = Boolean(form.id);

  async function enviar(e) {
    e.preventDefault();
    const problemas = validar(form);
    setErros(problemas);
    if (problemas.length) return;
    setSalvando(true);
    try {
      await salvarLancamento({ ...form, valor: lerValor(form.valor) });
      avisar(editando ? "Lançamento atualizado." : "Lançamento salvo.");
      setForm(vazio(mes, hoje, form.tipo));
      await recarregar();
    } catch (err) {
      setErros([err.message]);
    } finally {
      setSalvando(false);
    }
  }

  function editar(l) {
    setForm({ id: l.id, tipo: l.tipo, data: l.data, categoria: l.categoria, descricao: l.descricao || "", valor: valorParaCampo(l.valor), forma: l.forma || "" });
    setErros([]);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function excluir(l) {
    if (!confirm(`Excluir este lançamento de ${moeda.format(l.valor)} (${l.categoria})?`)) return;
    setTrabalhando(l.id);
    try {
      await excluirLancamento(l.id);
      if (form.id === l.id) setForm(vazio(mes, hoje));
      avisar("Lançamento excluído.");
      await recarregar();
    } catch (err) {
      avisar(err.message);
    } finally {
      setTrabalhando("");
    }
  }

  const mostradas = linhas.filter((l) => !filtro || l.tipo === filtro);

  return (
    <>
      <form className="adm-cartao" onSubmit={enviar} noValidate>
        <h2>{editando ? "Editar lançamento" : "Novo lançamento"}</h2>
        <div className="fin-grade">
          <Campo id="fl-tipo" rotulo="Tipo" tipo="select" valor={form.tipo} aoMudar={mudar("tipo")} opcoes={TIPOS} />
          <Campo id="fl-data" rotulo="Data" tipo="date" valor={form.data} aoMudar={mudar("data")} min="2020-01-01" max="2100-01-01" />
          <Campo id="fl-valor" rotulo="Valor (R$)" tipo="number" valor={form.valor} aoMudar={mudar("valor")} placeholder="0,00" />
          <Campo id="fl-cat" rotulo="Categoria" valor={form.categoria} aoMudar={mudar("categoria")} list="fl-sugestoes" maxLength={40} placeholder="Escolha ou digite" />
          <datalist id="fl-sugestoes">{CATEGORIAS[form.tipo].map((c) => <option key={c} value={c} />)}</datalist>
          <Campo id="fl-forma" rotulo="Forma de pagamento" tipo="select" valor={form.forma} aoMudar={mudar("forma")} opcoes={FORMAS} />
          <Campo id="fl-desc" rotulo="Descrição (opcional)" valor={form.descricao} aoMudar={mudar("descricao")} maxLength={200} classe="largo" placeholder="Ex.: conta de luz de novembro" />
        </div>
        {erros.length > 0 && <ul className="erro fin-erros" role="alert">{erros.map((x) => <li key={x}>{x}</li>)}</ul>}
        <div className="adm-acoes-linha">
          <button className="btn primary" type="submit" disabled={salvando}>{salvando ? "Salvando…" : editando ? "Salvar alterações" : "Adicionar"}</button>
          {editando && <button className="btn" type="button" onClick={() => { setForm(vazio(mes, hoje)); setErros([]); }}>Cancelar edição</button>}
        </div>
      </form>

      <div className="adm-filtros">
        <Campo id="fl-filtro" rotulo="Mostrar" tipo="select" valor={filtro} aoMudar={setFiltro} opcoes={[["", "Tudo"], ...TIPOS.map(([v, t]) => [v, t + "s"])]} />
        <span className="adm-pequeno">{mostradas.length} lançamento{mostradas.length === 1 ? "" : "s"}</span>
      </div>

      <div className="adm-lista">
        {mostradas.length === 0 && <p className="adm-vazio">Nenhum lançamento neste mês{filtro ? " para este filtro" : ""}.</p>}
        {mostradas.map((l) => (
          <article className="adm-item fin-lanc" key={l.id}>
            <div className="adm-item-topo">
              <h2>{l.categoria} <span className={"adm-selo fin-" + l.tipo}>{NOME_TIPO[l.tipo]}</span></h2>
              <strong className={"fin-valor " + l.tipo}>{l.tipo === "ganho" ? "+" : "−"} {moeda.format(l.valor)}</strong>
            </div>
            <p className="adm-pequeno">{dataBr(l.data)}{l.forma ? " · " + NOME_FORMA[l.forma] : ""}{l.descricao ? " · " + l.descricao : ""}</p>
            <div className="adm-acoes-celula">
              <button type="button" className="btn small" disabled={trabalhando === l.id} onClick={() => editar(l)}>Editar</button>
              <button type="button" className="btn small perigo" disabled={trabalhando === l.id} onClick={() => excluir(l)}>Excluir</button>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
