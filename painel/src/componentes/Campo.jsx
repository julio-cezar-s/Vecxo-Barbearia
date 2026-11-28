/* Campo de formulário com rótulo. Serve para texto, número, lista (select) e texto longo. */
export default function Campo({ id, rotulo, tipo = "text", valor, aoMudar, opcoes, ajuda, classe = "", ...resto }) {
  let entrada;
  if (tipo === "select") {
    entrada = (
      <select id={id} value={valor} onChange={(e) => aoMudar(e.target.value)} {...resto}>
        {opcoes.map(([v, texto]) => <option key={v} value={v}>{texto}</option>)}
      </select>
    );
  } else if (tipo === "textarea") {
    entrada = <textarea id={id} value={valor} onChange={(e) => aoMudar(e.target.value)} {...resto} />;
  } else {
    entrada = (
      <input
        id={id}
        type={tipo === "number" ? "text" : tipo}
        inputMode={tipo === "number" ? "decimal" : undefined}
        autoComplete="off"
        value={valor}
        onChange={(e) => aoMudar(e.target.value)}
        {...resto}
      />
    );
  }
  return (
    <div className={"campo " + classe}>
      <label htmlFor={id}>{rotulo}</label>
      {entrada}
      {ajuda && <p className="ajuda">{ajuda}</p>}
    </div>
  );
}
