import { useState } from "react";
import { useAutenticacao } from "../contexto/Autenticacao.jsx";

const CHAVE_TEMA = "navalha-tema";

function temaInicial() {
  try { return localStorage.getItem(CHAVE_TEMA) || ""; } catch { return ""; }
}

export default function Topo({ abas, aba, aoTrocar, pendentes }) {
  const { sessao, sair } = useAutenticacao();
  const [tema, setTema] = useState(temaInicial);

  function alternarTema() {
    /* O padrão do painel é o tema escuro (preto e dourado). */
    const escuro = document.documentElement.dataset.theme !== "light";
    const proximo = escuro ? "light" : "dark";
    document.documentElement.dataset.theme = proximo;
    setTema(proximo);
    try { localStorage.setItem(CHAVE_TEMA, proximo); } catch { /* sem armazenamento */ }
  }
  if (tema && !document.documentElement.dataset.theme) document.documentElement.dataset.theme = tema;

  return (
    <header className="adm-topo">
      <div className="adm-topo-linha">
        <div className="adm-marca">
          <img className="adm-marca-logo" src="./logo-vecxo-transparente.png" alt="Vecxo Barbearia" width="124" height="48" />
          <div>
            <p className="adm-marca-sub">Painel do administrador</p>
          </div>
        </div>
        <div className="adm-topo-acoes">
          <span className="adm-usuario">{sessao?.user?.email}</span>
          <button className="icon-btn" type="button" onClick={alternarTema} aria-label="Alternar tema claro e escuro">◐</button>
          <button className="btn small" type="button" onClick={sair}>Sair</button>
        </div>
      </div>
      <div className="adm-abas-caixa">
        <div className="adm-abas" role="tablist" aria-label="Seções do painel">
          {abas.map(([id, nome]) => (
            <button key={id} role="tab" type="button" aria-selected={aba === id} onClick={() => aoTrocar(id)}>
              {nome}
              {id === "agendamentos" && pendentes > 0 && <span className="adm-contagem">{pendentes}</span>}
            </button>
          ))}
        </div>
      </div>
    </header>
  );
}
