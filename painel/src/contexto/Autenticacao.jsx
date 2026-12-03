import { createContext, useContext, useEffect, useState } from "react";
import { supabase } from "../configuracao/supabase.js";
import { encerrarSessao } from "../utilitarios/sessao.js";
import { mensagemDeLogin, verificarAdmin } from "../utilitarios/permissao.js";

const Contexto = createContext(null);

export function useAutenticacao() {
  return useContext(Contexto);
}

/* Guarda quem está logado e se essa pessoa é administradora (tabela "administradores"). */
export function ProvedorAutenticacao({ children }) {
  const [carregando, setCarregando] = useState(true);
  const [sessao, setSessao] = useState(null);
  const [admin, setAdmin] = useState(null); // null = ainda verificando (ou não deu para verificar: veja erroAdmin)
  const [erroAdmin, setErroAdmin] = useState(""); // texto quando a verificação falhou (rede, servidor)
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    supabase.auth.getSession()
      .then(({ data }) => setSessao(data.session))
      .catch(() => setSessao(null)) /* sem ler a sessão: mostra o login em vez de ficar preso em "Carregando" */
      .finally(() => setCarregando(false));
    const { data } = supabase.auth.onAuthStateChange((_evento, nova) => setSessao(nova));
    return () => data.subscription.unsubscribe();
  }, []);

  const idUsuario = sessao?.user?.id;
  useEffect(() => {
    setAdmin(null);
    setErroAdmin("");
    if (!idUsuario) return;
    let cancelado = false;
    verificarAdmin(supabase, idUsuario).then((r) => {
      if (cancelado) return;
      if (r.erro) setErroAdmin(r.erro);
      else setAdmin(r.admin);
    });
    return () => { cancelado = true; };
  }, [idUsuario, tentativa]);

  const verificarDeNovo = () => setTentativa((t) => t + 1);

  async function entrar(email, senha) {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: senha });
    if (error) throw new Error(mensagemDeLogin(error));
  }

  async function sair() {
    /* Descadastra este aparelho das notificações antes de sair (veja utilitarios/sessao.js). */
    await encerrarSessao({ supabase });
  }

  return (
    <Contexto.Provider value={{ carregando, sessao, admin, erroAdmin, verificarDeNovo, entrar, sair }}>
      {children}
    </Contexto.Provider>
  );
}
