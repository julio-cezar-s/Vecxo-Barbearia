import { useState } from "react";
import { gerarConfiguracao } from "../utilitarios/gerar-configuracao.js";
import { useAviso } from "../componentes/Aviso.jsx";

/* Cópia de reserva: o configuracao.js que o site usa se o Supabase sair do ar. */
export default function Reserva({ dados }) {
  const avisar = useAviso();
  const [texto] = useState(() => gerarConfiguracao(dados));

  function baixar() {
    const url = URL.createObjectURL(new Blob([texto], { type: "text/javascript;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "configuracao.js";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function copiar() {
    try { await navigator.clipboard.writeText(texto); avisar("Copiado"); } catch { avisar("Não foi possível copiar"); }
  }

  return (
    <section>
      <div className="adm-titulo">
        <h1>Cópia de reserva</h1>
        <p>O site busca tudo no Supabase. Se o banco sair do ar, ele usa o arquivo <code>scripts/dados/configuracao.js</code>. Baixe uma cópia atualizada de vez em quando e substitua esse arquivo no repositório.</p>
      </div>
      <div className="adm-acoes-linha">
        <button className="btn primary" type="button" onClick={baixar}>Baixar configuracao.js</button>
        <button className="btn" type="button" onClick={copiar}>Copiar texto</button>
      </div>
      <details className="adm-codigo">
        <summary>Ver o arquivo</summary>
        <pre>{texto}</pre>
      </details>
      <div className="adm-cartao">
        <h2>Como usar</h2>
        <ol className="adm-passos">
          <li>Baixe o arquivo acima.</li>
          <li>Troque o arquivo <code>scripts/dados/configuracao.js</code> do projeto por ele.</li>
          <li>Envie para o GitHub (<code>git add .</code>, <code>git commit</code>, <code>git push</code>). A Cloudflare publica sozinha.</li>
        </ol>
      </div>
    </section>
  );
}
