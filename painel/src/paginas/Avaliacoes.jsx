import { useCallback, useEffect, useState } from "react";
import { excluirAvaliacao, listarAvaliacoes, mudarStatusAvaliacao } from "../dados/consultas.js";
import { useAviso } from "../componentes/Aviso.jsx";
import { formatarDataHora } from "../utilitarios/formatar.js";

const FILTROS = [["pendente", "Aguardando aprovação"], ["aprovada", "Aprovadas (no site)"], ["oculta", "Ocultas"], ["", "Todas"]];
const NOME_STATUS = { pendente: "Pendente", aprovada: "Aprovada", oculta: "Oculta" };

const estrelas = (n) => "★".repeat(n) + "☆".repeat(5 - n);

export default function Avaliacoes({ dados }) {
  const fuso = dados.config.fuso_horario;
  const avisar = useAviso();
  const [filtro, setFiltro] = useState("pendente");
  const [linhas, setLinhas] = useState([]);
  const [tabelaOk, setTabelaOk] = useState(true);
  const [semTabela, setSemTabela] = useState(false);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [trabalhando, setTrabalhando] = useState("");

  const carregar = useCallback(async () => {
    try {
      const r = await listarAvaliacoes();
      setTabelaOk(r.ok);
      setSemTabela(r.semTabela);
      setErro(r.erro);
      setLinhas(r.linhas);
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  async function agir(id, acao) {
    setTrabalhando(id);
    try {
      await acao();
      await carregar();
    } catch (e) {
      avisar(e.message);
    } finally {
      setTrabalhando("");
    }
  }

  const pendentes = linhas.filter((l) => l.status === "pendente").length;
  const mostradas = linhas.filter((l) => !filtro || l.status === filtro);

  return (
    <section>
      <div className="adm-titulo">
        <h1>Avaliações dos clientes</h1>
        <p>Só quem teve um atendimento concluído consegue avaliar. Cada avaliação só aparece no site depois que você aprova. A média de cada profissional usa apenas as aprovadas.</p>
      </div>

      {!tabelaOk && semTabela && !carregando && (
        <div className="adm-cartao adm-aviso">
          <h2>Tabela de avaliações não encontrada</h2>
          <p>Rode o arquivo <code>supabase/08-avaliacoes.sql</code> no SQL Editor do Supabase e recarregue o painel.</p>
        </div>
      )}
      {!tabelaOk && !semTabela && !carregando && (
        <div className="adm-cartao adm-aviso">
          <h2>Não foi possível carregar as avaliações</h2>
          <p>{erro || "Erro ao falar com o banco de dados."} Toque em Atualizar para tentar de novo.</p>
        </div>
      )}

      <div className="adm-filtros">
        <div className="campo">
          <label htmlFor="f-aval">Mostrar</label>
          <select id="f-aval" value={filtro} onChange={(e) => setFiltro(e.target.value)}>
            {FILTROS.map(([v, t]) => <option key={v} value={v}>{t}{v === "pendente" && pendentes ? ` (${pendentes})` : ""}</option>)}
          </select>
        </div>
        <button className="btn small" type="button" onClick={carregar}>Atualizar</button>
      </div>

      <div className="adm-lista">
        {carregando && <p className="adm-vazio">Carregando…</p>}
        {!carregando && tabelaOk && mostradas.length === 0 && <p className="adm-vazio">Nenhuma avaliação neste filtro.</p>}
        {mostradas.map((l) => {
          const { data } = formatarDataHora(l.criado_em, fuso);
          return (
            <article className="adm-item" key={l.id}>
              <div className="adm-item-topo">
                <h2>{l.nome} <span className={"adm-selo " + l.status}>{NOME_STATUS[l.status]}</span></h2>
                <span className="adm-pequeno">{data}</span>
              </div>
              <p>
                <strong>{l.barbeiros?.nome || "Profissional"}</strong>{" "}
                <span aria-label={`Nota ${l.nota_barbeiro} de 5`}>{estrelas(l.nota_barbeiro)}</span>
                <br />
                <strong>{l.servicos?.nome || "Serviço"}</strong>{" "}
                <span aria-label={`Nota ${l.nota_servico} de 5`}>{estrelas(l.nota_servico)}</span>
              </p>
              {l.comentario && <p>“{l.comentario}”</p>}
              <div className="adm-acoes-celula">
                {l.status !== "aprovada" && (
                  <button type="button" className="btn small primary" disabled={trabalhando === l.id} onClick={() => agir(l.id, () => mudarStatusAvaliacao(l.id, "aprovada"))}>Aprovar</button>
                )}
                {l.status !== "oculta" && (
                  <button type="button" className="btn small" disabled={trabalhando === l.id} onClick={() => agir(l.id, () => mudarStatusAvaliacao(l.id, "oculta"))}>{l.status === "aprovada" ? "Tirar do site" : "Ocultar"}</button>
                )}
                <button type="button" className="btn small perigo" disabled={trabalhando === l.id} onClick={() => { if (confirm("Excluir esta avaliação de vez?")) agir(l.id, () => excluirAvaliacao(l.id)); }}>Excluir</button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
