import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../configuracao/supabase.js";
import { listarAgendamentos } from "./consultas.js";

/* Busca os agendamentos de um período e se atualiza sozinho:
   na hora (Realtime do Supabase) e, por garantia, a cada 30 segundos. */
export function useAgendamentos(de, ate) {
  const [linhas, setLinhas] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");

  const chaveDe = de ? de.getTime() : 0;
  const chaveAte = ate ? ate.getTime() : 0;

  /* Cada busca recebe um número; só a mais recente pode mexer na lista.
     Intervalo, Realtime e troca de período disparam buscas em paralelo, e uma
     resposta lenta do período antigo não pode sobrescrever a do novo. */
  const pedido = useRef(0);

  const recarregar = useCallback(async () => {
    const meu = ++pedido.current;
    try {
      const dados = await listarAgendamentos(chaveDe ? new Date(chaveDe) : null, chaveAte ? new Date(chaveAte) : null);
      if (meu !== pedido.current) return;
      setLinhas(dados);
      setErro("");
    } catch (e) {
      if (meu !== pedido.current) return;
      setErro(e.message);
    } finally {
      if (meu === pedido.current) setCarregando(false);
    }
  }, [chaveDe, chaveAte]);

  useEffect(() => {
    setCarregando(true);
    recarregar();
    const intervalo = setInterval(recarregar, 30000);
    const canal = supabase
      .channel("agendamentos-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "agendamentos" }, recarregar)
      .subscribe();
    return () => {
      pedido.current++; /* mudou o período ou saiu da tela: descarta o que ainda estiver a caminho */
      clearInterval(intervalo);
      supabase.removeChannel(canal);
    };
  }, [recarregar]);

  return { linhas, carregando, erro, recarregar };
}
