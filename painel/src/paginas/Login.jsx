import { useState } from "react";
import { useAutenticacao } from "../contexto/Autenticacao.jsx";

export default function Login() {
  const { entrar } = useAutenticacao();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function aoEnviar(e) {
    e.preventDefault();
    setErro("");
    setEnviando(true);
    try {
      await entrar(email, senha);
    } catch (falha) {
      setErro(falha.message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <main className="adm-login">
      <form className="adm-cartao adm-login-caixa" onSubmit={aoEnviar}>
        <img src="./logo-vecxo-transparente.png" alt="Vecxo Barbearia" width="240" height="93" />
        <h1>Painel</h1>
        <div className="campo">
          <label htmlFor="login-email">E-mail</label>
          <input id="login-email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="campo">
          <label htmlFor="login-senha">Senha</label>
          <input id="login-senha" type="password" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
        </div>
        {erro && <p className="erro" role="alert">{erro}</p>}
        <button className="btn primary" type="submit" disabled={enviando}>{enviando ? "Entrando…" : "Entrar"}</button>
      </form>
    </main>
  );
}
