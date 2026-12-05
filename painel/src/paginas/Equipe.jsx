import Campo from "../componentes/Campo.jsx";
import BotoesItem from "../componentes/BotoesItem.jsx";
import BarraSalvar from "../componentes/BarraSalvar.jsx";
import { useRascunho } from "../componentes/useRascunho.js";
import { salvarEquipe } from "../dados/consultas.js";
import { validarEquipe } from "../utilitarios/validar.js";
import FotoProfissional from "../componentes/FotoProfissional.jsx";
import AcessoProfissional from "../componentes/AcessoProfissional.jsx";
import { mover } from "../utilitarios/listas.js";

export default function Equipe({ dados, recarregar }) {
  const { rascunho: lista, setRascunho: setLista, erros, salvando, sujo, salvar } = useRascunho(
    dados.barbeiros,
    validarEquipe,
    async (l) => { await salvarEquipe(l, dados.barbeiros); await recarregar(); },
    "Equipe salva."
  );

  const mudar = (i, campo, valor) => setLista(lista.map((b, k) => (k === i ? { ...b, [campo]: valor } : b)));

  function adicionar() {
    setLista([...lista, { id: "novo-" + crypto.randomUUID(), _novo: true, nome: "", funcao: "Barbeiro", bio: "", especialidades: [], dias: "Seg a sáb", foto_url: null, ativo: true }]);
  }

  return (
    <section>
      <div className="adm-titulo">
        <h1>Equipe</h1>
        <p>Barbeiros exibidos no site e disponíveis no formulário de agendamento. Quem sai da equipe deve ser desativado, para não perder o histórico.</p>
      </div>
      <div className="adm-lista">
        {lista.length === 0 && <p className="adm-vazio">Nenhum profissional cadastrado. Toque em "Adicionar profissional".</p>}
        {lista.map((b, i) => (
          <article className="adm-item" key={b.id}>
            <div className="adm-item-topo">
              <h2>{b.nome.trim() || "Novo profissional"}{!b.ativo && " (desativado)"}</h2>
              <BotoesItem
                nome={b.nome || "profissional"}
                primeiro={i === 0}
                ultimo={i === lista.length - 1}
                aoSubir={() => setLista(mover(lista, i, -1))}
                aoDescer={() => setLista(mover(lista, i, 1))}
                aoRemover={() => setLista(lista.filter((_, k) => k !== i))}
              />
            </div>
            <div className="adm-item-grade equipe">
              {!b._novo && (
                <div className="largo">
                  <FotoProfissional barbeiro={b} admin />
                </div>
              )}
              <Campo id={`b${i}-nome`} rotulo="Nome" valor={b.nome} aoMudar={(v) => mudar(i, "nome", v)} />
              <Campo id={`b${i}-funcao`} rotulo="Função" valor={b.funcao} aoMudar={(v) => mudar(i, "funcao", v)} placeholder="Ex.: Mestre barbeiro" />
              <Campo id={`b${i}-dias`} rotulo="Dias de atendimento" valor={b.dias} aoMudar={(v) => mudar(i, "dias", v)} placeholder="Ex.: Seg a sáb" />
              <Campo
                id={`b${i}-esp`}
                rotulo="Especialidades"
                valor={b._esp ?? b.especialidades.join(", ")}
                aoMudar={(v) => setLista(lista.map((x, k) => (k === i ? { ...x, _esp: v, especialidades: v.split(",").map((t) => t.trim()).filter(Boolean) } : x)))}
                ajuda="Separe por vírgula."
              />
              <Campo id={`b${i}-bio`} classe="largo" rotulo="Apresentação" tipo="textarea" valor={b.bio} aoMudar={(v) => mudar(i, "bio", v)} />
              {!b._novo && (
                <div className="largo">
                  <AcessoProfissional barbeiro={b} emailInicial={(dados.acessos || {})[b.id] || ""} />
                </div>
              )}
              <label className="adm-interruptor largo">
                <input type="checkbox" checked={b.ativo} onChange={(e) => mudar(i, "ativo", e.target.checked)} />
                Ativo (aparece no site e recebe agendamentos)
              </label>
            </div>
          </article>
        ))}
      </div>
      <div className="adm-acoes-linha">
        <button className="btn" type="button" onClick={adicionar}>+ Adicionar profissional</button>
      </div>
      <BarraSalvar sujo={sujo} salvando={salvando} erros={erros} aoSalvar={salvar} />
    </section>
  );
}
