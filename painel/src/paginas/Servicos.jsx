import Campo from "../componentes/Campo.jsx";
import BotoesItem from "../componentes/BotoesItem.jsx";
import BarraSalvar from "../componentes/BarraSalvar.jsx";
import { useRascunho } from "../componentes/useRascunho.js";
import { salvarServicos } from "../dados/consultas.js";
import { validarServicos } from "../utilitarios/validar.js";
import { mover } from "../utilitarios/listas.js";

export default function Servicos({ dados, recarregar }) {
  const { rascunho: lista, setRascunho: setLista, erros, salvando, sujo, salvar } = useRascunho(
    dados.servicos,
    validarServicos,
    async (l) => { await salvarServicos(l, dados.servicos); await recarregar(); },
    "Serviços salvos."
  );
  const categorias = dados.categorias.map((c) => [c.id, c.nome]);

  const mudar = (i, campo, valor) => setLista(lista.map((s, k) => (k === i ? { ...s, [campo]: valor } : s)));

  function adicionar() {
    const categoria = categorias[0] ? categorias[0][0] : "cabelo";
    setLista([...lista, { id: "novo-" + crypto.randomUUID(), _novo: true, nome: "", categoria, descricao: "", duracao_min: 30, preco: 0, ativo: true }]);
  }

  return (
    <section>
      <div className="adm-titulo">
        <h1>Serviços e preços</h1>
        <p>Aparecem na lista de preços e no formulário de agendamento. Serviço desativado some do site, mas o histórico de agendamentos fica guardado.</p>
      </div>
      <div className="adm-lista">
        {lista.length === 0 && <p className="adm-vazio">Nenhum serviço cadastrado. Toque em "Adicionar serviço".</p>}
        {lista.map((s, i) => (
          <article className="adm-item" key={s.id}>
            <div className="adm-item-topo">
              <h2>{s.nome.trim() || "Novo serviço"}{!s.ativo && " (desativado)"}</h2>
              <BotoesItem
                nome={s.nome || "serviço"}
                primeiro={i === 0}
                ultimo={i === lista.length - 1}
                aoSubir={() => setLista(mover(lista, i, -1))}
                aoDescer={() => setLista(mover(lista, i, 1))}
                aoRemover={() => setLista(lista.filter((_, k) => k !== i))}
              />
            </div>
            <div className="adm-item-grade">
              <Campo id={`s${i}-nome`} rotulo="Nome" valor={s.nome} aoMudar={(v) => mudar(i, "nome", v)} />
              <Campo id={`s${i}-cat`} rotulo="Categoria" tipo="select" valor={s.categoria} aoMudar={(v) => mudar(i, "categoria", v)} opcoes={categorias} />
              <Campo id={`s${i}-preco`} rotulo="Preço (R$)" tipo="number" valor={s.preco} aoMudar={(v) => mudar(i, "preco", v)} />
              <Campo id={`s${i}-min`} rotulo="Duração (min)" tipo="number" valor={s.duracao_min} aoMudar={(v) => mudar(i, "duracao_min", v)} />
              <Campo id={`s${i}-desc`} classe="largo" rotulo="Descrição" valor={s.descricao} aoMudar={(v) => mudar(i, "descricao", v)} />
              <label className="adm-interruptor largo">
                <input type="checkbox" checked={s.ativo} onChange={(e) => mudar(i, "ativo", e.target.checked)} />
                Ativo (aparece no site)
              </label>
            </div>
          </article>
        ))}
      </div>
      <div className="adm-acoes-linha">
        <button className="btn" type="button" onClick={adicionar}>+ Adicionar serviço</button>
      </div>
      <BarraSalvar sujo={sujo} salvando={salvando} erros={erros} aoSalvar={salvar} />
    </section>
  );
}
