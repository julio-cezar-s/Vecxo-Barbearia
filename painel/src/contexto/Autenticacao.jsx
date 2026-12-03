import { createContext, useContext, useEffect, useState } from "react";
import { supabase } from "../configuracao/supabase.js";
import { encerrarSessao } from "../utilitarios/sessao.js";

const Contexto = createContext(null);

export function useAutenticacao() {
  return useContext(Contexto);
}

/* Guarda quem está logado e se essa pessoa é administradora (tabela "administradores"). */
export function ProvedorAutenticacao({ children }) {
  const [carregando, setCarregando] = useState(true);
  const [sessao, setSessao] = useState(null);
  const [admin, setAdmin] = useState(null); // null = ainda verificando

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSessao(data.session);
      setCarregando(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_evento, nova) => setSessao(nova));
    return () => data.subscription.unsubscribe();
  }, []);

  const idUsuario = sessao?.user?.id;
  useEffect(() => {
    if (!idUsuario) { setAdmin(null); return; }
    let cancelado = false;
    supabase.from("administradores").select("user_id").eq("user_id", idUsuario).maybeSingle()
      .then(({ data }) => { if (!cancelado) setAdmin(Boolean(data)); });
    return () => { cancelado = true; };
  }, [idUsuario]);

  async function entrar(email, senha) {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: senha });
    if (error) throw new Error("E-mail ou senha incorretos.");
  }

  async function sair() {
    /* Descadastra este aparelho das notificações antes de sair (veja utilitarios/sessao.js). */
    await encerrarSessao({ supabase });
  }

  return (
    <Contexto.Provider value={{ carregando, sessao, admin, entrar, sair }}>
      {children}
    </Contexto.Provider>
  );
}
