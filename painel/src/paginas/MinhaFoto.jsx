import { useAutenticacao } from "../contexto/Autenticacao.jsx";
import FotoProfissional from "../componentes/FotoProfissional.jsx";

/* Tela do profissional com login próprio: só a troca da foto de perfil. */
export default function MinhaFoto({ barbeiro }) {
  const { sessao, sair } = useAutenticacao();
  return (
    <main className="adm-login">
      <div className="adm-cartao adm-login-caixa">
        <h1>Minha foto</h1>
        <p className="adm-mensagem">Olá, {barbeiro.nome}. Aqui você troca a foto que aparece no site da barbearia.</p>
        <FotoProfissional barbeiro={barbeiro} />
        <p className="ajuda">Conectado como {sessao?.user?.email}</p>
        <button className="btn" type="button" onClick={sair}>Sair</button>
      </div>
    </main>
  );
}
