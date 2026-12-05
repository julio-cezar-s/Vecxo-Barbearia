import { useEffect, useRef, useState } from "react";
import { useAviso } from "./Aviso.jsx";
import { reduzirFoto } from "../utilitarios/foto.js";
import { enviarFoto } from "../dados/fotos.js";

/* Foto de perfil de um profissional: mostra a atual e deixa escolher outra (reduzida no aparelho antes de enviar). */
export default function FotoProfissional({ barbeiro, admin = false, aoTrocar }) {
  const avisar = useAviso();
  const [url, setUrl] = useState(barbeiro.foto_url || "");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const entrada = useRef(null);
  const ativo = useRef(true);
  useEffect(() => { ativo.current = true; return () => { ativo.current = false; }; }, []);

  async function escolher(e) {
    const arquivo = e.target.files && e.target.files[0];
    e.target.value = ""; /* permite escolher o mesmo arquivo de novo depois de um erro */
    if (!arquivo || enviando) return;
    setErro("");
    setEnviando(true);
    try {
      const blob = await reduzirFoto(arquivo);
      const nova = await enviarFoto(barbeiro.id, blob, { admin });
      if (!ativo.current) return;
      setUrl(nova);
      if (aoTrocar) aoTrocar(nova);
      avisar("Foto atualizada.");
    } catch (x) {
      if (ativo.current) setErro(x.message || "Não foi possível enviar a foto.");
    } finally {
      if (ativo.current) setEnviando(false);
    }
  }

  const inicial = (barbeiro.nome || "?").trim().charAt(0).toUpperCase();
  const idCampo = `foto-${barbeiro.id}`;
  return (
    <div className="adm-foto">
      <div className="adm-foto-img" aria-hidden="true">
        {url ? <img src={url} alt="" width="96" height="96" onError={() => setUrl("")} /> : <span>{inicial}</span>}
      </div>
      <div className="adm-foto-acoes">
        <input ref={entrada} id={idCampo} className="adm-foto-input" type="file" accept="image/*" onChange={escolher} disabled={enviando} aria-label={`Escolher foto de ${barbeiro.nome || "profissional"}`} />
        <button className="btn small" type="button" disabled={enviando} onClick={() => entrada.current && entrada.current.click()}>
          {enviando ? "Enviando…" : url ? "Trocar foto" : "Escolher foto"}
        </button>
        <p className="ajuda">A foto é recortada em quadrado e reduzida automaticamente. Pode escolher direto da galeria ou tirar na hora.</p>
        {erro && <p className="adm-foto-erro" role="alert">{erro}</p>}
      </div>
    </div>
  );
}
