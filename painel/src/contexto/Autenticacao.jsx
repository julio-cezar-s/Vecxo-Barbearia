import { createContext, useContext, useEffect, useState } from "react";
import { supabase } from "../configuracao/supabase.js";
import { encerrarSessao } from "../utilitarios/sessao.js";
import { mensagemDeLogin, verificarAdmin, verificarProfissional } from "../utilitarios/permissao.js";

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
  const [profissional, setProfissional] = useState(undefined); // undefined = verificando; null = não é profissional; objeto = {id, nome, foto_url}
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
    setProfissional(undefined);
    setErroAdmin("");
    if (!idUsuario) return;
    let cancelado = false;
    (async () => {
      const r = await verificarAdmin(supabase, idUsuario);
      if (cancelado) return;
      if (r.erro) { setErroAdmin(r.erro); return; }
      if (r.admin) { setProfissional(null); setAdmin(true); return; }
      /* não é administrador: pode ser um profissional (só pode trocar a própria foto) */
      const p = await verificarProfissional(supabase);
      if (cancelado) return;
      if (p.erro) { setErroAdmin(p.erro); return; }
      setProfissional(p.barbeiro);
      setAdmin(false);
    })();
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
    <Contexto.Provider value={{ carregando, sessao, admin, profissional, erroAdmin, verificarDeNovo, entrar, sair }}>
      {children}
    </Contexto.Provider>
  );
}
