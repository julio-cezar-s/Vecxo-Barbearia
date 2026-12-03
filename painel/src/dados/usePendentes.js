import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../configuracao/supabase.js";
import { contarPendentes } from "./consultas.js";

/* Número de agendamentos pendentes para o selo da aba "Agendamentos".
   Atualiza na hora (Realtime), a cada 30 segundos e quando alguém chama `atualizar`.
   Falha de rede mantém o número anterior (não some o selo por causa de uma oscilação). */
export function usePendentes() {
  const [pendentes, setPendentes] = useState(0);
  const pedido = useRef(0); /* só a consulta mais recente pode mudar o número */

  const atualizar = useCallback(async () => {
    const meu = ++pedido.current;
    try {
      const n = await contarPendentes();
      if (meu === pedido.current) setPendentes(n);
    } catch { /* mantém o número que já estava na tela */ }
  }, []);

  useEffect(() => {
    atualizar();
    const intervalo = setInterval(atualizar, 30000);
    const canal = supabase
      .channel("pendentes-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "agendamentos" }, atualizar)
      .subscribe();
    return () => {
      pedido.current++;
      clearInterval(intervalo);
      supabase.removeChannel(canal);
    };
  }, [atualizar]);

  return { pendentes, atualizar };
}
