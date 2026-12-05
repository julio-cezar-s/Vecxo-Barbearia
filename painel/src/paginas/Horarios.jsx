import Bloqueios from "../componentes/Bloqueios.jsx";
import BarraSalvar from "../componentes/BarraSalvar.jsx";
import { useRascunho } from "../componentes/useRascunho.js";
import { salvarHorarios } from "../dados/consultas.js";
import { validarHorarios } from "../utilitarios/validar.js";
import { DIAS } from "../utilitarios/formatar.js";

const ABRE = Array.from({ length: 24 }, (_, h) => h);
const FECHA = Array.from({ length: 24 }, (_, h) => h + 1);

export default function Horarios({ dados, recarregar }) {
  const { rascunho, setRascunho, erros, salvando, sujo, salvar } = useRascunho(
    dados.horarios,
    validarHorarios,
    async (h) => { await salvarHorarios(h); await recarregar(); },
    "Horários salvos."
  );

  const definir = (dia, valor) => setRascunho({ ...rascunho, [dia]: valor });

  return (
    <section>
      <div className="adm-titulo">
        <h1>Horário de funcionamento</h1>
        <p>Define a tabela de horários, o aviso "aberto agora" e os horários livres do agendamento (de 30 em 30 minutos).</p>
      </div>
      <div className="adm-cartao">
        <div className="adm-tabela-rolagem">
          <table className="adm-tabela">
            <thead>
              <tr><th>Dia</th><th>Aberto</th><th>Abre</th><th>Fecha</th></tr>
            </thead>
            <tbody>
              {DIAS.map((nome, dia) => {
                const h = rascunho[dia];
                return (
                  <tr key={dia}>
                    <th scope="row">{nome}</th>
                    <td>
                      <label className="adm-interruptor">
                        <input type="checkbox" checked={Boolean(h)} onChange={(e) => definir(dia, e.target.checked ? [9, 19] : null)} />
                        {h ? "Sim" : "Fechado"}
                      </label>
                    </td>
                    <td>
                      <select aria-label={`${nome}: abre às`} disabled={!h} value={h ? h[0] : 9} onChange={(e) => definir(dia, [Number(e.target.value), h[1]])}>
                        {ABRE.map((x) => <option key={x} value={x}>{x}h</option>)}
                      </select>
                    </td>
                    <td>
                      <select aria-label={`${nome}: fecha às`} disabled={!h} value={h ? h[1] : 19} onChange={(e) => definir(dia, [h[0], Number(e.target.value)])}>
                        {FECHA.map((x) => <option key={x} value={x}>{x}h</option>)}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <BarraSalvar sujo={sujo} salvando={salvando} erros={erros} aoSalvar={salvar} />
      <Bloqueios barbeiros={dados.barbeiros || []} fuso={(dados.config && dados.config.fuso_horario) || "America/Porto_Velho"} />
    </section>
  );
}
