import Notificacoes from "../componentes/Notificacoes.jsx";
import { useAgendamentos } from "../dados/useAgendamentos.js";
import { diaNoFuso, formatarDataHora, inicioDoDia, somarDias } from "../utilitarios/formatar.js";

export default function Inicio({ dados, aoVerAgenda }) {
  const fuso = dados.config.fuso_horario;
  const hoje = diaNoFuso(new Date(), fuso);
  const inicioMes = inicioDoDia(hoje.slice(0, 8) + "01", fuso);
  const fim = inicioDoDia(somarDias(hoje, 61), fuso);
  const { linhas, carregando, erro } = useAgendamentos(inicioMes, fim);

  const agora = Date.now();
  const validos = linhas.filter((l) => l.status !== "cancelado");
  const doDia = (l) => diaNoFuso(l.inicio, fuso);
  const limite = somarDias(hoje, 7);

  const contadores = [
    ["Hoje", validos.filter((l) => doDia(l) === hoje).length],
    ["Pendentes", linhas.filter((l) => l.status === "pendente" && new Date(l.inicio) >= agora).length],
    ["Próximos 7 dias", validos.filter((l) => doDia(l) >= hoje && doDia(l) < limite).length],
    ["Neste mês", validos.filter((l) => doDia(l).slice(0, 7) === hoje.slice(0, 7)).length]
  ];

  const proximos = linhas
    .filter((l) => (l.status === "pendente" || l.status === "confirmado") && new Date(l.fim) >= agora)
    .slice(0, 6);

  return (
    <section>
      <div className="adm-titulo">
        <h1>Resumo</h1>
        <p>Movimento da barbearia. Os números se atualizam sozinhos.</p>
      </div>
      {erro && <p className="erro" role="alert">{erro}</p>}
      <Notificacoes />
      <div className="adm-contadores">
        {contadores.map(([nome, valor]) => (
          <div className="adm-contador" key={nome}>
            <strong>{carregando ? "–" : valor}</strong>
            <span>{nome}</span>
          </div>
        ))}
      </div>
      <div className="adm-cartao">
        <h2>Próximos horários</h2>
        {proximos.length === 0 && <p className="adm-vazio">Nenhum agendamento por vir.</p>}
        <ul className="adm-proximos">
          {proximos.map((l) => {
            const { data, hora } = formatarDataHora(l.inicio, fuso);
            return (
              <li key={l.id}>
                <span className="adm-proximo-hora">{data} · {hora}</span>
                <span>{l.nome} · {l.servicos?.nome} · {l.barbeiros?.nome}</span>
                <span className={"adm-selo " + l.status}>{l.status}</span>
              </li>
            );
          })}
        </ul>
        <div className="adm-acoes-linha">
          <button className="btn" type="button" onClick={aoVerAgenda}>Ver todos os agendamentos</button>
        </div>
      </div>
    </section>
  );
}
