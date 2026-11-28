/* Barra fixa no rodapé: mostra se há alterações, os erros de validação e o botão Salvar. */
export default function BarraSalvar({ sujo, salvando, erros, aoSalvar }) {
  return (
    <>
      {erros.length > 0 && (
        <div className="adm-cartao adm-aviso" role="alert">
          <h2>Corrija antes de salvar</h2>
          <ul className="adm-erros">{erros.map((e) => <li key={e}>{e}</li>)}</ul>
        </div>
      )}
      <div className="adm-barra-salvar">
        <p data-estado={sujo ? "alterado" : "limpo"} role="status">
          {salvando ? "Salvando…" : sujo ? "Alterações não salvas" : "Tudo salvo"}
        </p>
        <button className="btn primary" type="button" disabled={!sujo || salvando} onClick={aoSalvar}>
          Salvar alterações
        </button>
      </div>
    </>
  );
}
