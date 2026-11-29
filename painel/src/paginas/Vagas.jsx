import Campo from "../componentes/Campo.jsx";
import BotoesItem from "../componentes/BotoesItem.jsx";
import BarraSalvar from "../componentes/BarraSalvar.jsx";
import { useRascunho } from "../componentes/useRascunho.js";
import { salvarVagas } from "../dados/consultas.js";
import { validarVagas } from "../utilitarios/validar.js";
import { mover } from "../utilitarios/listas.js";
import { MODELOS, NOME_MODELO } from "../utilitarios/vagas.js";

export default function Vagas({ dados, recarregar }) {
  const { rascunho: lista, setRascunho: setLista, erros, salvando, sujo, salvar } = useRascunho(
    dados.vagas,
    validarVagas,
    async (l) => { await salvarVagas(l, dados.vagas); await recarregar(); },
    "Vagas salvas."
  );

  const mudar = (i, campo, valor) => setLista(lista.map((v, k) => (k === i ? { ...v, [campo]: valor } : v)));

  /* Vaga nova começa desligada: você revisa e só depois anuncia. */
  function adicionar() {
    setLista([...lista, { id: "novo-" + crypto.randomUUID(), _novo: true, titulo: "", modelo: "cadeira", modelo_texto: "", descricao: "", requisitos: "", ativo: false }]);
  }

  const anunciadas = lista.filter((v) => v.ativo).length;

  return (
    <section>
      <div className="adm-titulo">
        <h1>Vagas de contratação</h1>
        <p>Aparecem no site na seção "Trabalhe conosco". A seção só existe no site enquanto houver pelo menos uma vaga anunciada. Os valores (mensalidade, porcentagem, salário) não aparecem: o candidato fala com você pelo WhatsApp principal.</p>
      </div>
      {!dados.vagasOk && (
        <div className="adm-cartao adm-aviso">
          <h2>Tabela de vagas não encontrada</h2>
          <p>Rode o arquivo <code>supabase/07-vagas.sql</code> no SQL Editor do Supabase e recarregue o painel.</p>
        </div>
      )}
      <div className="adm-lista">
        {lista.length === 0 && <p className="adm-vazio">Nenhuma vaga cadastrada. Toque em "Adicionar vaga".</p>}
        {lista.map((v, i) => (
          <article className="adm-item" key={v.id}>
            <div className="adm-item-topo">
              <h2>{v.titulo.trim() || "Nova vaga"}{v.ativo ? " (anunciada)" : " (desligada)"}</h2>
              <BotoesItem
                nome={v.titulo || "vaga"}
                primeiro={i === 0}
                ultimo={i === lista.length - 1}
                aoSubir={() => setLista(mover(lista, i, -1))}
                aoDescer={() => setLista(mover(lista, i, 1))}
                aoRemover={() => setLista(lista.filter((_, k) => k !== i))}
              />
            </div>
            <div className="adm-item-grade equipe">
              <Campo id={`v${i}-titulo`} rotulo="Título da vaga" valor={v.titulo} aoMudar={(x) => mudar(i, "titulo", x)} placeholder="Ex.: Barbeiro" maxLength={80} />
              <Campo id={`v${i}-modelo`} rotulo="Forma de contratação" tipo="select" valor={v.modelo} aoMudar={(x) => mudar(i, "modelo", x)} opcoes={MODELOS} />
              {v.modelo === "outro" && (
                <Campo id={`v${i}-texto`} classe="largo" rotulo="Nome da forma de contratação" valor={v.modelo_texto} aoMudar={(x) => mudar(i, "modelo_texto", x)} placeholder="Ex.: Parceria" maxLength={60} />
              )}
              <Campo
                id={`v${i}-desc`}
                classe="largo"
                rotulo="Descrição"
                tipo="textarea"
                valor={v.descricao}
                aoMudar={(x) => mudar(i, "descricao", x)}
                maxLength={600}
                ajuda={v.modelo === "outro" ? "Explique como funciona. Nas outras formas, o site já mostra uma explicação padrão; aqui você só complementa." : "Opcional. Complementa a explicação padrão de " + NOME_MODELO[v.modelo].toLowerCase() + "."}
              />
              <Campo id={`v${i}-req`} classe="largo" rotulo="O que você procura" tipo="textarea" valor={v.requisitos} aoMudar={(x) => mudar(i, "requisitos", x)} maxLength={400} placeholder="Ex.: experiência com degradê e barba, pontualidade" />
              <label className="adm-interruptor largo">
                <input type="checkbox" checked={v.ativo} onChange={(e) => mudar(i, "ativo", e.target.checked)} />
                Anunciar no site
              </label>
            </div>
          </article>
        ))}
      </div>
      <div className="adm-acoes-linha">
        <button className="btn" type="button" onClick={adicionar}>+ Adicionar vaga</button>
      </div>
      <p className="ajuda">{anunciadas ? `${anunciadas} vaga(s) anunciada(s) no site depois de salvar.` : "Nenhuma vaga anunciada: a seção não aparece no site."}</p>
      <BarraSalvar sujo={sujo} salvando={salvando} erros={erros} aoSalvar={salvar} />
    </section>
  );
}
