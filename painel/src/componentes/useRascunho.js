import { useRef, useState } from "react";
import { useAviso } from "./Aviso.jsx";

/* Cópia editável dos dados de uma página + controle de "salvar".
   `inicial` vem do banco; `validar` devolve a lista de erros; `gravar` salva no banco. */
export function useRascunho(inicial, validar, gravar, mensagemOk) {
  const [rascunho, setRascunho] = useState(inicial);
  const [erros, setErros] = useState([]);
  const [salvando, setSalvando] = useState(false);
  const original = useRef(JSON.stringify(inicial));
  const avisar = useAviso();

  const sujo = JSON.stringify(rascunho) !== original.current;

  async function salvar() {
    const encontrados = validar(rascunho);
    setErros(encontrados);
    if (encontrados.length) return;
    setSalvando(true);
    try {
      await gravar(rascunho);
      avisar(mensagemOk);
    } catch (e) {
      setErros([e.message]);
    } finally {
      setSalvando(false);
    }
  }

  return { rascunho, setRascunho, erros, salvando, sujo, salvar };
}
