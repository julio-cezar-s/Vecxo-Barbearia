import { useEffect, useState } from "react";
import { supabase } from "../configuracao/supabase.js";

/**
 * Exige TOTP para administradores. A configuração acontece antes de qualquer
 * enforcement no banco, evitando bloquear contas que ainda não cadastraram MFA.
 */
export default function MFAAdministrador({ children }) {
  const [estado, setEstado] = useState("carregando");
  const [fator, setFator] = useState(null);
  const [qr, setQr] = useState("");
  const [segredo, setSegredo] = useState("");
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);

  async function carregar(estaAtivo = () => true) {
    setErro("");
    const [fatores, nivel] = await Promise.all([
      supabase.auth.mfa.listFactors(),
      supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    ]);
    if (!estaAtivo()) return;
    if (fatores.error) throw fatores.error;
    if (nivel.error) throw nivel.error;
    const verificado = fatores.data.totp.find((item) => item.status === "verified");
    if (verificado && nivel.data.currentLevel === "aal2") {
      setFator(verificado);
      setEstado("liberado");
      return;
    }
    if (verificado) {
      setFator(verificado);
      setEstado("desafio");
      return;
    }
    setFator(null);
    setEstado("configurar");
  }

  useEffect(() => {
    let ativo = true;
    (async () => {
      try {
        await carregar(() => ativo);
      } catch (falha) {
        if (ativo) {
          setErro(falha.message || "Não foi possível verificar o segundo fator.");
          setEstado("erro");
        }
      }
    })();
    return () => { ativo = false; };
  }, []);

  async function iniciarConfiguracao() {
    setOcupado(true);
    setErro("");
    try {
      const fatores = await supabase.auth.mfa.listFactors();
      if (fatores.error) throw fatores.error;
      // Remove somente inscrições TOTP ainda não verificadas desta conta.
      for (const pendente of fatores.data.totp.filter((item) => item.status !== "verified")) {
        const removido = await supabase.auth.mfa.unenroll({ factorId: pendente.id });
        if (removido.error) throw removido.error;
      }
      const inscricao = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "Vecxo Barbearia - Administrador" });
      if (inscricao.error) throw inscricao.error;
      setFator({ id: inscricao.data.id });
      setQr(inscricao.data.totp.qr_code);
      setSegredo(inscricao.data.totp.secret);
      setEstado("validar-configuracao");
    } catch (falha) {
      setErro(falha.message || "Não foi possível iniciar a configuração.");
    } finally {
      setOcupado(false);
    }
  }

  async function verificarCodigo() {
    if (!fator?.id || !/^\d{6}$/.test(codigo)) {
      setErro("Digite o código de 6 números do aplicativo autenticador.");
      return;
    }
    setOcupado(true);
    setErro("");
    try {
      const desafio = await supabase.auth.mfa.challenge({ factorId: fator.id });
      if (desafio.error) throw desafio.error;
      const verificacao = await supabase.auth.mfa.verify({
        factorId: fator.id,
        challengeId: desafio.data.id,
        code: codigo,
      });
      if (verificacao.error) throw verificacao.error;
      const nivel = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (nivel.error) throw nivel.error;
      if (nivel.data.currentLevel !== "aal2") throw new Error("O segundo fator ainda não foi confirmado. Tente novamente.");
      setQr("");
      setSegredo("");
      setCodigo("");
      setEstado("liberado");
    } catch (falha) {
      setErro(falha.message || "Código inválido. Confira o aplicativo e tente novamente.");
    } finally {
      setOcupado(false);
    }
  }

  if (estado === "liberado") return children;

  return (
    <main className="adm-login">
      <section className="adm-cartao adm-login-caixa" aria-live="polite">
        <h1>Proteção da conta administrativa</h1>
        {estado === "carregando" && <p>Verificando autenticação em dois fatores…</p>}
        {estado === "configurar" && <>
          <p>Para acessar o painel, configure um aplicativo autenticador (TOTP), como Google Authenticator, Microsoft Authenticator ou 2FAS.</p>
          <button className="btn primary" type="button" disabled={ocupado} onClick={iniciarConfiguracao}>{ocupado ? "Preparando…" : "Configurar segundo fator"}</button>
        </>}
        {estado === "validar-configuracao" && <>
          <p>Escaneie o QR Code no aplicativo autenticador. Se não conseguir, cadastre a chave manualmente.</p>
          {qr && <div style={{ background: "#fff", padding: 12, display: "inline-block", borderRadius: 8 }}><img src={qr} alt="QR Code para configurar o autenticador" style={{ width: 220, height: 220 }} /></div>}
          <p><strong>Chave de configuração:</strong></p>
          <code style={{ display: "block", overflowWrap: "anywhere", userSelect: "all" }}>{segredo}</code>
          <p>Digite abaixo o código de 6 números gerado pelo aplicativo para confirmar.</p>
          <label htmlFor="mfa-codigo">Código do autenticador</label>
          <input id="mfa-codigo" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, "").slice(0, 6))} />
          <button className="btn primary" type="button" disabled={ocupado || codigo.length !== 6} onClick={verificarCodigo}>{ocupado ? "Verificando…" : "Ativar e continuar"}</button>
        </>}
        {estado === "desafio" && <>
          <p>Confirme sua identidade com o código do aplicativo autenticador.</p>
          <label htmlFor="mfa-codigo">Código de 6 números</label>
          <input id="mfa-codigo" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, "").slice(0, 6))} />
          <button className="btn primary" type="button" disabled={ocupado || codigo.length !== 6} onClick={verificarCodigo}>{ocupado ? "Verificando…" : "Confirmar"}</button>
        </>}
        {estado === "erro" && <button className="btn primary" type="button" onClick={() => { setEstado("carregando"); carregar().catch((falha) => { setErro(falha.message); setEstado("erro"); }); }}>Tentar novamente</button>}
        {erro && <p className="erro" role="alert">{erro}</p>}
        <p style={{ marginTop: 18, fontSize: 13 }}>O painel só será liberado após a confirmação do segundo fator.</p>
      </section>
    </main>
  );
}
