import Campo from "../componentes/Campo.jsx";
import BotoesItem from "../componentes/BotoesItem.jsx";
import BarraSalvar from "../componentes/BarraSalvar.jsx";
import { useRascunho } from "../componentes/useRascunho.js";
import { salvarNegocio } from "../dados/consultas.js";
import { validarNegocio } from "../utilitarios/validar.js";
import { mover } from "../utilitarios/listas.js";
import { FUSOS } from "../utilitarios/fusos.js";

export default function Negocio({ dados, recarregar }) {
  const { rascunho, setRascunho, erros, salvando, sujo, salvar } = useRascunho(
    { config: dados.config, contatos: dados.contatos },
    validarNegocio,
    async (r) => { await salvarNegocio(r, dados.contatos); await recarregar(); },
    "Dados salvos. O site já mostra as mudanças."
  );
  const { config, contatos } = rascunho;

  const mudarConfig = (campo) => (valor) => setRascunho({ ...rascunho, config: { ...config, [campo]: valor } });
  const mudarContatos = (lista) => setRascunho({ ...rascunho, contatos: lista });
  const mudarContato = (i, campo, valor) => mudarContatos(contatos.map((c, k) => (k === i ? { ...c, [campo]: valor } : c)));

  function tornarPrincipal(i) {
    mudarContatos(contatos.map((c, k) => ({ ...c, principal: k === i })));
  }

  function adicionar() {
    mudarContatos([...contatos, { id: crypto.randomUUID(), rotulo: "", tipo: "whatsapp", numero: "", exibicao: "", principal: false }]);
  }

  return (
    <section>
      <div className="adm-titulo">
        <h1>Dados do negócio</h1>
        <p>Telefones, WhatsApp, e-mail e endereço que aparecem na página de contato, no rodapé e nos botões do site.</p>
      </div>

      <h2 className="adm-subtitulo">Telefones e WhatsApp</h2>
      <p className="adm-subajuda">Cadastre quantos números quiser. O WhatsApp marcado como principal recebe os avisos de agendamento do formulário.</p>
      <div className="adm-lista">
        {contatos.map((c, i) => (
          <article className="adm-item" key={c.id}>
            <div className="adm-item-topo">
              <h2>{c.rotulo.trim() || "Novo número"}</h2>
              <BotoesItem
                nome={c.rotulo || "número"}
                primeiro={i === 0}
                ultimo={i === contatos.length - 1}
                aoSubir={() => mudarContatos(mover(contatos, i, -1))}
                aoDescer={() => mudarContatos(mover(contatos, i, 1))}
                aoRemover={() => mudarContatos(contatos.filter((_, k) => k !== i))}
              />
            </div>
            <div className="adm-item-grade contato">
              <Campo id={`ct${i}-rotulo`} rotulo="Nome do contato" valor={c.rotulo} aoMudar={(v) => mudarContato(i, "rotulo", v)} placeholder="Ex.: Recepção, Julio" />
              <Campo id={`ct${i}-tipo`} rotulo="Tipo" tipo="select" valor={c.tipo} aoMudar={(v) => mudarContato(i, "tipo", v)} opcoes={[["whatsapp", "WhatsApp"], ["telefone", "Telefone fixo"]]} />
              <Campo id={`ct${i}-numero`} rotulo="Número (só dígitos)" valor={c.numero} aoMudar={(v) => mudarContato(i, "numero", v)} placeholder="55 + DDD + número, só dígitos" ajuda="WhatsApp: 55 + DDD + número." />
              <Campo id={`ct${i}-exib`} rotulo="Como aparece no site" valor={c.exibicao} aoMudar={(v) => mudarContato(i, "exibicao", v)} placeholder="Como o número deve aparecer" ajuda="Deixe vazio para formatar sozinho." />
              {c.tipo === "whatsapp" && (
                <label className="adm-interruptor largo">
                  <input type="radio" name="principal" checked={Boolean(c.principal)} onChange={() => tornarPrincipal(i)} />
                  WhatsApp principal
                </label>
              )}
            </div>
          </article>
        ))}
      </div>
      <div className="adm-acoes-linha">
        <button className="btn" type="button" onClick={adicionar}>+ Adicionar número</button>
      </div>

      <h2 className="adm-subtitulo">Outras informações</h2>
      <div className="adm-cartao adm-grade">
        <Campo id="c-email" rotulo="E-mail" tipo="email" valor={config.email} aoMudar={mudarConfig("email")} placeholder="nome@dominio.com.br" />
        <Campo id="c-instagram" rotulo="Instagram" valor={config.instagram} aoMudar={mudarConfig("instagram")} placeholder="@usuario" />
        <Campo id="c-endereco" classe="cheio" rotulo="Endereço" valor={config.endereco} aoMudar={mudarConfig("endereco")} placeholder="Rua, número, bairro, cidade – UF, CEP" ajuda='O botão "Abrir no Google Maps" usa este endereço.' />
        <Campo id="c-referencia" classe="cheio" rotulo="Ponto de referência" valor={config.referencia} aoMudar={mudarConfig("referencia")} placeholder="Ponto de referência (opcional)" />
        <Campo id="c-fuso" rotulo="Fuso horário" tipo="select" valor={config.fuso_horario} aoMudar={mudarConfig("fuso_horario")} opcoes={FUSOS} ajuda='Usado para "aberto agora" e para os horários do agendamento.' />
      </div>

      <BarraSalvar sujo={sujo} salvando={salvando} erros={erros} aoSalvar={salvar} />
    </section>
  );
}
