import { useEffect, useRef, useState } from "react";
import Campo from "./Campo.jsx";
import { useAviso } from "./Aviso.jsx";
import { apagarBloqueio, criarBloqueio, listarAgendamentos, listarBloqueios } from "../dados/consultas.js";
import { diaNoFuso, inicioDoDia, somarDias } from "../utilitarios/formatar.js";
import { FORM_VAZIO, MOTIVO_MAX, agendamentosAfetados, bloqueiosVigentes, descreverBloqueio, montarBloqueio, textoAfetado, validarBloqueio } from "../utilitarios/bloqueios.js";

/* Bloqueio de horários (feriado, folga, meio expediente). O site deixa de oferecer o horário e o servidor recusa o pedido. */
export default function Bloqueios({ barbeiros, fuso }) {
  const avisar = useAviso();
  const hoje = diaNoFuso(new Date(), fuso);
  const [lista, setLista] = useState(null); // null = carregando
  const [erroLista, setErroLista] = useState("");
  const [form, setForm] = useState({ ...FORM_VAZIO, data: hoje });
  const [erros, setErros] = useState({});
  const [enviando, setEnviando] = useState(false);
  const [erroEnvio, setErroEnvio] = useState("");
  const [afetados, setAfetados] = useState([]); // agendamentos que já existiam no último bloqueio criado
  const [removendo, setRemovendo] = useState(""); // id em confirmação de remoção
  const [apagando, setApagando] = useState("");
  const ativo = useRef(true);
  const trava = useRef(false); // trava imediata: o estado só muda na próxima renderização
  useEffect(() => { ativo.current = true; return () => { ativo.current = false; }; }, []);

  async function carregar() {
    try {
      const l = await listarBloqueios();
      if (!ativo.current) return;
      setLista(l); setErroLista("");
    } catch (e) {
      if (!ativo.current) return;
      setLista((antes) => antes || []);
      setErroLista(/relation .* does not exist|schema cache|bloqueios/i.test(e.message || "")
        ? "A tabela de bloqueios ainda não existe no banco. Rode o arquivo supabase/17-bloqueios.sql."
        : "Não foi possível carregar os bloqueios. Confira a internet e tente de novo.");
    }
  }
  useEffect(() => { carregar(); }, []);

  const mudar = (campo) => (valor) => { setForm((f) => ({ ...f, [campo]: valor })); setErros((e) => ({ ...e, [campo]: undefined })); setErroEnvio(""); };

  async function criar(e) {
    e.preventDefault();
    if (enviando || trava.current) return;
    const problemas = validarBloqueio(form, hoje);
    setErros(problemas);
    if (Object.keys(problemas).length) return;
    trava.current = true;
    setEnviando(true); setErroEnvio(""); setAfetados([]);
    try {
      const linha = montarBloqueio(form);
      const criado = await criarBloqueio(linha);
      if (!ativo.current) return;
      setForm({ ...FORM_VAZIO, data: hoje });
      avisar("Horário bloqueado.");
      /* avisa dos agendamentos que já existiam nesse período (o bloqueio não cancela ninguém) */
      try {
        const fim = linha.data_fim || linha.data;
        const ags = await listarAgendamentos(inicioDoDia(linha.data, fuso), inicioDoDia(somarDias(fim, 1), fuso));
        if (ativo.current) setAfetados(agendamentosAfetados(ags, { ...linha, ...(criado || {}) }, fuso).map((a) => textoAfetado(a, fuso)));
      } catch { /* o aviso é um extra: o bloqueio já foi criado */ }
      await carregar();
    } catch (x) {
      if (ativo.current) setErroEnvio(x.message || "Não foi possível bloquear agora.");
    } finally {
      trava.current = false;
      if (ativo.current) setEnviando(false);
    }
  }

  async function apagar(id) {
    if (apagando) return;
    setApagando(id); setErroEnvio("");
    try {
      await apagarBloqueio(id);
      if (!ativo.current) return;
      setRemovendo("");
      setLista((l) => (l || []).filter((b) => b.id !== id));
      avisar("Bloqueio removido: os horários voltam a aparecer no site.");
    } catch (x) {
      if (ativo.current) setErroEnvio(x.message || "Não foi possível remover agora.");
    } finally {
      if (ativo.current) setApagando("");
    }
  }

  const vigentes = lista ? bloqueiosVigentes(lista, hoje) : [];
  const opcoesQuem = [["", "Todos os profissionais"], ...barbeiros.filter((b) => b.ativo).map((b) => [b.id, b.nome])];

  return (
    <section className="adm-bloqueios" aria-labelledby="titulo-bloqueios">
      <div className="adm-titulo">
        <h2 id="titulo-bloqueios">Bloquear horários</h2>
        <p>Feriado, folga ou meio expediente: os horários bloqueados somem do agendamento do site e o servidor recusa qualquer pedido nesse período. Agendamentos que já existiam continuam, e o painel avisa quais são.</p>
      </div>

      <form className="adm-cartao adm-form-grade" onSubmit={criar} noValidate>
        <Campo id="bq-data" rotulo={form.modo === "dia" ? "A partir de" : "Data"} tipo="date" valor={form.data} aoMudar={mudar("data")} min={hoje} aria-invalid={erros.data ? "true" : undefined} />
        {erros.data && <p className="adm-foto-erro largo" role="alert">{erros.data}</p>}
        <Campo id="bq-modo" rotulo="O que bloquear" tipo="select" valor={form.modo} aoMudar={mudar("modo")}
          opcoes={[["dia", "O dia inteiro (ou vários dias)"], ["faixa", "Só uma parte do dia"]]} />
        {form.modo === "dia" ? (
          <>
            <Campo id="bq-data-fim" rotulo="Até (opcional, para vários dias)" tipo="date" valor={form.dataFim} aoMudar={mudar("dataFim")} min={form.data || hoje} />
            {erros.dataFim && <p className="adm-foto-erro largo" role="alert">{erros.dataFim}</p>}
          </>
        ) : (
          <>
            <Campo id="bq-inicio" rotulo="Das" tipo="time" valor={form.inicio} aoMudar={mudar("inicio")} step="1800" />
            <Campo id="bq-fim" rotulo="Às" tipo="time" valor={form.fim} aoMudar={mudar("fim")} step="1800" ajuda="Exemplo de feriado com meio expediente: atende até o meio-dia e bloqueia de 12:00 às 19:00." />
            {(erros.inicio || erros.fim) && <p className="adm-foto-erro largo" role="alert">{erros.inicio || erros.fim}</p>}
          </>
        )}
        <Campo id="bq-quem" rotulo="Para quem" tipo="select" valor={form.barbeiro} aoMudar={mudar("barbeiro")} opcoes={opcoesQuem} />
        <Campo id="bq-motivo" rotulo="Motivo (só você vê)" valor={form.motivo} aoMudar={mudar("motivo")} maxLength={MOTIVO_MAX + 20} placeholder="Ex.: Feriado, consulta médica" />
        {erros.motivo && <p className="adm-foto-erro largo" role="alert">{erros.motivo}</p>}
        <div className="adm-acoes-linha largo">
          <button className="btn primary" type="submit" disabled={enviando}>{enviando ? "Bloqueando…" : "Bloquear horário"}</button>
        </div>
        {erroEnvio && <p className="adm-foto-erro largo" role="alert">{erroEnvio}</p>}
      </form>

      {afetados.length > 0 && (
        <div className="adm-cartao adm-alerta" role="status">
          <strong>{afetados.length === 1 ? "Atenção: 1 agendamento já existia nesse período." : `Atenção: ${afetados.length} agendamentos já existiam nesse período.`}</strong>
          <p>Eles não foram cancelados. Avise os clientes ou cancele na aba Agendamentos:</p>
          <ul>{afetados.map((t, i) => <li key={i}>{t}</li>)}</ul>
        </div>
      )}

      <div className="adm-cartao">
        <h3>Bloqueios ativos</h3>
        {erroLista && <p className="adm-foto-erro" role="alert">{erroLista}</p>}
        {lista === null && <p className="ajuda">Carregando…</p>}
        {lista !== null && !vigentes.length && !erroLista && <p className="ajuda">Nenhum bloqueio no momento. Todos os horários de funcionamento estão abertos para agendamento.</p>}
        <ul className="adm-bloqueios-lista">
          {vigentes.map((b) => {
            const d = descreverBloqueio(b, barbeiros);
            return (
              <li key={b.id} className="adm-bloqueio">
                <div>
                  <strong>{d.quando}</strong>
                  <span className="ajuda">{d.quem}{b.motivo ? ` · ${b.motivo}` : ""}</span>
                </div>
                {removendo === b.id ? (
                  <div className="adm-acoes-linha">
                    <button className="btn small perigo" type="button" disabled={apagando === b.id} onClick={() => apagar(b.id)}>{apagando === b.id ? "Removendo…" : "Sim, remover"}</button>
                    <button className="btn small" type="button" disabled={apagando === b.id} onClick={() => setRemovendo("")}>Cancelar</button>
                  </div>
                ) : (
                  <button className="btn small" type="button" aria-label={`Remover bloqueio de ${d.quando}`} onClick={() => setRemovendo(b.id)}>Remover</button>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
