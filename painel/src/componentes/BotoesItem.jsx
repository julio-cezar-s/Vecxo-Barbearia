import { useEffect, useState } from "react";

/* Subir, descer e remover (pede confirmação com um segundo toque). */
export default function BotoesItem({ nome, primeiro, ultimo, aoSubir, aoDescer, aoRemover }) {
  const [confirmar, setConfirmar] = useState(false);

  useEffect(() => {
    if (!confirmar) return;
    const t = setTimeout(() => setConfirmar(false), 3000);
    return () => clearTimeout(t);
  }, [confirmar]);

  return (
    <div className="adm-item-botoes">
      <button type="button" aria-label={"Subir " + nome} disabled={primeiro} onClick={aoSubir}>↑</button>
      <button type="button" aria-label={"Descer " + nome} disabled={ultimo} onClick={aoDescer}>↓</button>
      <button
        type="button"
        className="perigo"
        aria-label={"Remover " + nome}
        onClick={() => { if (confirmar) { setConfirmar(false); aoRemover(); } else setConfirmar(true); }}
      >
        {confirmar ? "Confirmar?" : "Remover"}
      </button>
    </div>
  );
}
