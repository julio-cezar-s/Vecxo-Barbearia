import { useCallback, useEffect, useRef, useState } from "react";
import { listarAgendamentos, listarConsumo, listarLancamentos } from "../dados/consultas.js";
import { diaNoFuso, inicioDoDia } from "../utilitarios/formatar.js";
import { limitesDoMes, mesDoDia, nomeDoMes, somarMeses } from "../utilitarios/financeiro.js";
import Resumo from "./financeiro/Resumo.jsx";
import Lancamentos from "./financeiro/Lancamentos.jsx";
import Consumo from "./financeiro/Consumo.jsx";

const VISOES = [["resumo", "Resumo"], ["lancamentos", "Ganhos e gastos"], ["consumo", "Consumo"]];

export default function Financeiro({ dados }) {
  const fuso = dados.config.fuso_horario;
  const hoje = diaNoFuso(new Date(), fuso);
  const [visao, setVisao] = useState("resumo");
  const [mes, setMes] = useState(mesDoDia(hoje));
  const [estado, setEstado] = useState({ carregando: true, ok: true, semTabela: false, erro: "" });
  const [info, setInfo] = useState({ lanc: [], lancAnt: [], cons: [], consAnt: [], concluidos: null });

  /* Cada carga recebe um número; só a mais recente pode mexer na tela.
     Sem isso, ao trocar de mês depressa, a resposta do mês antigo chegava depois e
     aparecia sob o nome do mês novo. */
  const pedido = useRef(0);

  const carregar = useCallback(async () => {
    const meu = ++pedido.current;
    const velho = () => meu !== pedido.current;
    const anterior = limitesDoMes(somarMeses(mes, -1));
    const atual = limitesDoMes(mes);
    try {
      /* Um mês e o anterior de uma vez só: o anterior serve para comparar. */
      const [l, c] = await Promise.all([listarLancamentos(anterior.de, atual.ate), listarConsumo(anterior.de, atual.ate)]);
      if (velho()) return;
      const falha = !l.ok ? l : !c.ok ? c : null;
      if (falha) { setEstado({ carregando: false, ok: false, semTabela: falha.semTabela, erro: falha.erro }); return; }
      const doMes = (x) => x.data >= atual.de && x.data < atual.ate;
      const doAnterior = (x) => x.data >= anterior.de && x.data < anterior.ate;

      /* Atendimentos concluídos no mês: só uma informação, não entra nas contas. */
      let concluidos = null;
      try {
        const ags = await listarAgendamentos(inicioDoDia(atual.de, fuso), inicioDoDia(atual.ate, fuso));
        const feitos = ags.filter((a) => a.status === "concluido");
        concluidos = { quantidade: feitos.length, centavos: feitos.reduce((s, a) => s + Math.round(Number(a.servicos?.preco || 0) * 100), 0) };
      } catch { /* sem a informação extra, o resto da aba funciona */ }

      if (velho()) return;
      setInfo({ lanc: l.linhas.filter(doMes), lancAnt: l.linhas.filter(doAnterior), cons: c.linhas.filter(doMes), consAnt: c.linhas.filter(doAnterior), concluidos });
      setEstado({ carregando: false, ok: true, semTabela: false, erro: "" });
    } catch (e) {
      if (velho()) return;
      setEstado({ carregando: false, ok: false, semTabela: false, erro: e.message });
    }
  }, [mes, fuso]);

  useEffect(() => {
    setEstado((s) => ({ ...s, carregando: true }));
    carregar();
    return () => { pedido.current++; }; /* trocou de mês ou saiu da aba: descarta o que ainda estiver a caminho */
  }, [carregar]);

  const eHoje = mes === mesDoDia(hoje);

  return (
    <section>
      <div className="adm-titulo">
        <h1>Financeiro</h1>
        <p>Controle o que entra, o que sai e o que foi investido na barbearia, e acompanhe o consumo de energia, lâminas e outros itens. Só administradores veem esta aba.</p>
      </div>

      {!estado.ok && estado.semTabela && (
        <div className="adm-cartao adm-aviso">
          <h2>Tabelas do financeiro não encontradas</h2>
          <p>Rode o arquivo <code>supabase/10-financeiro.sql</code> no SQL Editor do Supabase e recarregue o painel.</p>
        </div>
      )}
      {!estado.ok && !estado.semTabela && (
        <div className="adm-cartao adm-aviso">
          <h2>Não foi possível carregar o financeiro</h2>
          <p>{estado.erro || "Erro ao falar com o banco de dados."}</p>
          <button className="btn small" type="button" onClick={carregar}>Tentar de novo</button>
        </div>
      )}

      <div className="fin-barra">
        <div className="fin-mes" role="group" aria-label="Mês">
          <button className="btn small" type="button" aria-label="Mês anterior" onClick={() => setMes(somarMeses(mes, -1))}>‹</button>
          <strong aria-live="polite">{nomeDoMes(mes)}</strong>
          <button className="btn small" type="button" aria-label="Próximo mês" onClick={() => setMes(somarMeses(mes, 1))}>›</button>
          {!eHoje && <button className="btn small" type="button" onClick={() => setMes(mesDoDia(hoje))}>Este mês</button>}
        </div>
        <div className="fin-visoes" role="tablist" aria-label="Seção do financeiro">
          {VISOES.map(([id, texto]) => (
            <button key={id} type="button" role="tab" aria-selected={visao === id} className={"fin-visao" + (visao === id ? " ativa" : "")} onClick={() => setVisao(id)}>{texto}</button>
          ))}
        </div>
      </div>

      {estado.ok && (
        <div className={estado.carregando ? "fin-carregando" : ""}>
          {visao === "resumo" && <Resumo mes={mes} info={info} />}
          {visao === "lancamentos" && <Lancamentos mes={mes} hoje={hoje} linhas={info.lanc} recarregar={carregar} />}
          {visao === "consumo" && <Consumo mes={mes} hoje={hoje} linhas={info.cons} anteriores={info.consAnt} recarregar={carregar} />}
        </div>
      )}
    </section>
  );
}
