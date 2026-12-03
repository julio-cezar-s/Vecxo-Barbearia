import { useMemo, useState } from "react";
import { useAgendamentos } from "../dados/useAgendamentos.js";
import { excluirAgendamento, mudarStatus } from "../dados/consultas.js";
import { useAviso } from "../componentes/Aviso.jsx";
import { diaNoFuso, formatarDataHora, formatarFone, inicioDoDia, linkWhatsapp, moeda, somarDias } from "../utilitarios/formatar.js";

const PERIODOS = [
  ["hoje", "Hoje"],
  ["amanha", "Amanhã"],
  ["7dias", "Próximos 7 dias"],
  ["futuros", "Todos a partir de hoje"],
  ["30dias", "Últimos 30 dias"]
];

const STATUS = [["", "Todos"], ["pendente", "Pendentes"], ["confirmado", "Confirmados"], ["concluido", "Concluídos"], ["cancelado", "Cancelados"]];

/* Quais botões aparecem em cada situação. */
const ACOES = {
  pendente: [["confirmado", "Confirmar", "primary"], ["cancelado", "Cancelar", "perigo"]],
  confirmado: [["concluido", "Concluir", ""], ["cancelado", "Cancelar", "perigo"]],
  concluido: [],
  cancelado: [["pendente", "Reabrir", ""]]
};

function intervalo(periodo, hoje, fuso) {
  switch (periodo) {
    case "hoje": return [inicioDoDia(hoje, fuso), inicioDoDia(somarDias(hoje, 1), fuso)];
    case "amanha": return [inicioDoDia(somarDias(hoje, 1), fuso), inicioDoDia(somarDias(hoje, 2), fuso)];
    case "7dias": return [inicioDoDia(hoje, fuso), inicioDoDia(somarDias(hoje, 7), fuso)];
    case "30dias": return [inicioDoDia(somarDias(hoje, -30), fuso), inicioDoDia(hoje, fuso)];
    default: return [inicioDoDia(hoje, fuso), null];
  }
}

export default function Agendamentos({ dados, aoMudar }) {
  const fuso = dados.config.fuso_horario;
  const avisar = useAviso();
  const [periodo, setPeriodo] = useState("7dias");
  const [status, setStatus] = useState("");
  const [barbeiro, setBarbeiro] = useState("");
  const [trabalhando, setTrabalhando] = useState("");

  const hoje = diaNoFuso(new Date(), fuso);
  const [de, ate] = useMemo(() => intervalo(periodo, hoje, fuso), [periodo, hoje, fuso]);
  const { linhas, carregando, erro, recarregar } = useAgendamentos(de, ate);

  const mostradas = linhas.filter((l) => (!status || l.status === status) && (!barbeiro || l.barbeiros?.nome === barbeiro));
  const nomesBarbeiros = [...new Set(dados.barbeiros.map((b) => b.nome))];

  async function agir(id, acao) {
    setTrabalhando(id);
    try {
      await acao();
      await recarregar();
      if (aoMudar) aoMudar(); /* o selo da aba acompanha a mudança de situação */
    } catch (e) {
      avisar(e.message);
    } finally {
      setTrabalhando("");
    }
  }

  function mensagem(l) {
    const { data, hora } = formatarDataHora(l.inicio, fuso);
    return `Olá, ${l.nome}! Aqui é da Vecxo Barbearia. Seu horário de ${l.servicos?.nome} (${data} às ${hora}) está confirmado. Até lá!`;
  }

  return (
    <section>
      <div className="adm-titulo">
        <h1>Agendamentos</h1>
        <p>Pedidos feitos pelo site. Confirme, conclua ou cancele; o horário cancelado volta a ficar livre no site.</p>
      </div>

      <div className="adm-filtros">
        <div className="campo">
          <label htmlFor="f-periodo">Período</label>
          <select id="f-periodo" value={periodo} onChange={(e) => setPeriodo(e.target.value)}>
            {PERIODOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
        </div>
        <div className="campo">
          <label htmlFor="f-status">Situação</label>
          <select id="f-status" value={status} onChange={(e) => setStatus(e.target.value)}>
            {STATUS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
        </div>
        <div className="campo">
          <label htmlFor="f-barbeiro">Profissional</label>
          <select id="f-barbeiro" value={barbeiro} onChange={(e) => setBarbeiro(e.target.value)}>
            <option value="">Todos</option>
            {nomesBarbeiros.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
        <button className="btn small" type="button" onClick={recarregar}>Atualizar</button>
      </div>

      {erro && <p className="erro" role="alert">{erro}</p>}

      <div className="adm-cartao">
        {carregando && <p className="adm-vazio">Carregando…</p>}
        {!carregando && mostradas.length === 0 && <p className="adm-vazio">Nenhum agendamento neste filtro.</p>}
        {mostradas.length > 0 && (
          <div className="adm-tabela-rolagem">
            <table className="adm-tabela agenda">
              <thead>
                <tr><th>Quando</th><th>Cliente</th><th>Serviço</th><th>Profissional</th><th>Situação</th><th>Ações</th></tr>
              </thead>
              <tbody>
                {mostradas.map((l) => {
                  const { data, hora } = formatarDataHora(l.inicio, fuso);
                  return (
                    <tr key={l.id}>
                      <td><strong>{hora}</strong><br /><span className="adm-pequeno">{data}</span></td>
                      <td>
                        {l.nome}<br />
                        <a className="adm-pequeno" href={linkWhatsapp(l.telefone, l.status === "confirmado" ? mensagem(l) : "")} target="_blank" rel="noopener">
                          {formatarFone(l.telefone)}
                        </a>
                      </td>
                      <td>{l.servicos?.nome}<br /><span className="adm-pequeno">{l.servicos ? moeda.format(l.servicos.preco) : ""}</span></td>
                      <td>{l.barbeiros?.nome}</td>
                      <td><span className={"adm-selo " + l.status}>{l.status}</span></td>
                      <td>
                        <div className="adm-acoes-celula">
                          {ACOES[l.status].map(([novo, texto, estilo]) => (
                            <button key={novo} type="button" className={"btn small " + estilo} disabled={trabalhando === l.id} onClick={() => agir(l.id, () => mudarStatus(l.id, novo))}>
                              {texto}
                            </button>
                          ))}
                          {(l.status === "cancelado" || l.status === "concluido") && (
                            <button type="button" className="btn small perigo" disabled={trabalhando === l.id} onClick={() => { if (confirm("Excluir este agendamento de vez?")) agir(l.id, () => excluirAgendamento(l.id)); }}>
                              Excluir
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
