import { useState } from "react";
import Campo from "./Campo.jsx";
import { useAviso } from "./Aviso.jsx";
import { gerenciarAcesso } from "../dados/acessos.js";

/* Login do profissional (só administrador vê): criar, trocar a senha ou remover.
   O profissional entra no mesmo endereço do painel e só consegue trocar a própria foto. */
export default function AcessoProfissional({ barbeiro, emailInicial = "" }) {
  const avisar = useAviso();
  const [email, setEmail] = useState(emailInicial); // e-mail do login atual ("" = sem acesso)
  const [modo, setModo] = useState(""); // "", "criar", "senha", "remover"
  const [campoEmail, setCampoEmail] = useState("");
  const [campoSenha, setCampoSenha] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");

  const fechar = () => { setModo(""); setCampoEmail(""); setCampoSenha(""); setErro(""); };

  async function enviar(pedido, aoDarCerto, aviso) {
    if (ocupado) return;
    setOcupado(true); setErro("");
    const mensagem = await gerenciarAcesso({ ...pedido, barbeiro_id: barbeiro.id });
    setOcupado(false);
    if (mensagem) { setErro(mensagem); return; }
    aoDarCerto();
    fechar();
    avisar(aviso);
  }

  const id = `acesso-${barbeiro.id}`;
  const senhaCampo = (
    <Campo id={`${id}-senha`} rotulo={modo === "criar" ? "Senha provisória" : "Nova senha"} tipo="password" valor={campoSenha} aoMudar={setCampoSenha}
      autoComplete="new-password" ajuda="Pelo menos 8 caracteres. Combine a senha com o profissional pessoalmente." />
  );

  return (
    <div className="adm-acesso">
      <h3>Acesso do profissional</h3>
      {email
        ? <p className="adm-acesso-info">Tem acesso com o e-mail <strong>{email}</strong>. Ele só consegue trocar a própria foto.</p>
        : <p className="adm-acesso-info">Sem acesso. Crie um login para o profissional poder trocar a própria foto quando quiser.</p>}

      {modo === "" && (
        <div className="adm-acoes-linha">
          {email ? (
            <>
              <button className="btn small" type="button" onClick={() => setModo("senha")}>Trocar senha</button>
              <button className="btn small perigo" type="button" onClick={() => setModo("remover")}>Remover acesso</button>
            </>
          ) : <button className="btn small" type="button" onClick={() => setModo("criar")}>Criar acesso</button>}
        </div>
      )}

      {modo === "criar" && (
        <form className="adm-acesso-form" onSubmit={(e) => { e.preventDefault(); enviar({ acao: "criar", email: campoEmail, senha: campoSenha }, () => setEmail(campoEmail.trim().toLowerCase()), "Acesso criado."); }}>
          <Campo id={`${id}-email`} rotulo="E-mail do profissional" tipo="email" valor={campoEmail} aoMudar={setCampoEmail} autoComplete="off" />
          {senhaCampo}
          <div className="adm-acoes-linha">
            <button className="btn small primary" type="submit" disabled={ocupado}>{ocupado ? "Criando…" : "Criar acesso"}</button>
            <button className="btn small" type="button" disabled={ocupado} onClick={fechar}>Cancelar</button>
          </div>
        </form>
      )}

      {modo === "senha" && (
        <form className="adm-acesso-form" onSubmit={(e) => { e.preventDefault(); enviar({ acao: "trocar_senha", senha: campoSenha }, () => {}, "Senha trocada."); }}>
          {senhaCampo}
          <div className="adm-acoes-linha">
            <button className="btn small primary" type="submit" disabled={ocupado}>{ocupado ? "Salvando…" : "Trocar senha"}</button>
            <button className="btn small" type="button" disabled={ocupado} onClick={fechar}>Cancelar</button>
          </div>
        </form>
      )}

      {modo === "remover" && (
        <div className="adm-acesso-form">
          <p>Remover o acesso de <strong>{barbeiro.nome}</strong>? Ele deixa de conseguir entrar. A foto atual continua no site.</p>
          <div className="adm-acoes-linha">
            <button className="btn small perigo" type="button" disabled={ocupado} onClick={() => enviar({ acao: "remover" }, () => setEmail(""), "Acesso removido.")}>{ocupado ? "Removendo…" : "Sim, remover acesso"}</button>
            <button className="btn small" type="button" disabled={ocupado} onClick={fechar}>Cancelar</button>
          </div>
        </div>
      )}
      {erro && <p className="adm-foto-erro" role="alert">{erro}</p>}
    </div>
  );
}
