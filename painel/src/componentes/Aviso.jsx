import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

const Contexto = createContext(() => {});

export function useAviso() {
  return useContext(Contexto);
}

/* Mensagem curta que aparece embaixo da tela e some sozinha. */
export function ProvedorAviso({ children }) {
  const [texto, setTexto] = useState("");
  const temporizador = useRef(null);

  const avisar = useCallback((mensagem) => {
    setTexto(mensagem);
    clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => setTexto(""), 2600);
  }, []);

  useEffect(() => () => clearTimeout(temporizador.current), []);

  return (
    <Contexto.Provider value={avisar}>
      {children}
      {texto && <div className="toast" role="status">{texto}</div>}
    </Contexto.Provider>
  );
}
