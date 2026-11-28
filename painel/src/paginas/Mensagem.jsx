/* Tela simples de aviso (sem configuração, sem permissão, carregando). */
export default function Mensagem({ titulo, children, acao }) {
  return (
    <main className="adm-login">
      <div className="adm-cartao adm-login-caixa">
        <h1>{titulo}</h1>
        <div className="adm-mensagem">{children}</div>
        {acao}
      </div>
    </main>
  );
}
