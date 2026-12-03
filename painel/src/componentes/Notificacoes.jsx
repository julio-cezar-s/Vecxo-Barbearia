import { useCallback, useEffect, useState } from "react";
import { supabase } from "../configuracao/supabase.js";
import { useAutenticacao } from "../contexto/Autenticacao.jsx";
import { useAviso } from "./Aviso.jsx";

/* Cartão para ligar os avisos no aparelho: o celular mostra uma notificação quando chega um
   agendamento novo ou quando um é cancelado, mesmo com o painel fechado.
   Cada aparelho se cadastra sozinho (tabela dispositivos_notificacao); a função de borda
   "notificar-agendamento" faz o envio. */

function suportaNotificacoes() {
  return typeof navigator !== "undefined" && "serviceWorker" in navigator
    && typeof window !== "undefined" && "PushManager" in window && "Notification" in window;
}

/* A chave pública de envio chega em base64url; o navegador quer os bytes. */
function chaveParaBytes(base64url) {
  const base64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const texto = atob(base64);
  const bytes = new Uint8Array(texto.length);
  for (let i = 0; i < texto.length; i++) bytes[i] = texto.charCodeAt(i);
  return bytes;
}

function rotuloDoAparelho() {
  const ua = (typeof navigator !== "undefined" && navigator.userAgent) || "";
  const sistema = /Android/i.test(ua) ? "Android" : /iPhone|iPad/i.test(ua) ? "iPhone/iPad" : /Windows/i.test(ua) ? "Windows" : /Mac/i.test(ua) ? "Mac" : "Aparelho";
  return sistema + (/; wv\)/.test(ua) ? " (aplicativo)" : "");
}

export default function Notificacoes() {
  const { sessao } = useAutenticacao();
  const avisar = useAviso();
  const [estado, setEstado] = useState("verificando");
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState("");

  const verificar = useCallback(async () => {
    if (!suportaNotificacoes()) { setEstado("sem-suporte"); return; }
    if (Notification.permission === "denied") { setEstado("bloqueado"); return; }
    try {
      const registro = await navigator.serviceWorker.getRegistration("./");
      const inscricao = registro ? await registro.pushManager.getSubscription() : null;
      setEstado(inscricao && Notification.permission === "granted" ? "ligado" : "desligado");
    } catch {
      setEstado("desligado");
    }
  }, []);

  useEffect(() => { verificar(); }, [verificar]);

  async function ativar() {
    setOcupado(true);
    setMensagem("");
    try {
      /* O pedido de permissão precisa vir logo depois do toque, antes de qualquer espera. */
      const permissao = await Notification.requestPermission();
      if (permissao !== "granted") {
        setEstado(permissao === "denied" ? "bloqueado" : "desligado");
        setMensagem("Sem a permissão o aparelho não mostra os avisos. Toque em Ativar de novo e permita.");
        return;
      }
      const registro = await navigator.serviceWorker.register("./sw.js");
      await navigator.serviceWorker.ready;
      const { data, error } = await supabase.functions.invoke("notificar-agendamento", { body: { tipo: "chave" } });
      if (error || !data?.chave) throw error || new Error("sem chave de envio");
      let inscricao = await registro.pushManager.getSubscription();
      if (!inscricao) {
        inscricao = await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveParaBytes(data.chave) });
      }
      const j = inscricao.toJSON();
      const { error: erroGravar } = await supabase.from("dispositivos_notificacao").upsert(
        { user_id: sessao.user.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, rotulo: rotuloDoAparelho() },
        { onConflict: "endpoint" }
      );
      if (erroGravar) throw erroGravar;
      setEstado("ligado");
      avisar("Notificações ativadas neste aparelho.");
    } catch (e) {
      console.error("notificações:", e);
      setMensagem("Não foi possível ativar agora. Confira a internet e tente de novo em instantes.");
    } finally {
      setOcupado(false);
    }
  }

  async function desativar() {
    setOcupado(true);
    setMensagem("");
    try {
      const registro = await navigator.serviceWorker.getRegistration("./");
      const inscricao = registro ? await registro.pushManager.getSubscription() : null;
      if (inscricao) {
        const endpoint = inscricao.endpoint;
        /* Apaga a linha primeiro e confere o erro: se falhar, o aparelho continuaria
           cadastrado no servidor mesmo com a tela dizendo "desativado". */
        const { error } = await supabase.from("dispositivos_notificacao").delete().eq("endpoint", endpoint);
        if (error) throw error;
        await inscricao.unsubscribe();
      }
      setEstado("desligado");
      avisar("Notificações desativadas neste aparelho.");
    } catch (e) {
      console.error("notificações:", e);
      setMensagem("Não foi possível desativar agora. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  }

  async function testar() {
    setOcupado(true);
    setMensagem("");
    try {
      const { data, error } = await supabase.functions.invoke("notificar-agendamento", { body: { tipo: "teste" } });
      if (error) throw error;
      if (data?.enviados > 0) avisar("Teste enviado. A notificação deve aparecer em instantes.");
      else if (data?.removidos > 0) { setEstado("desligado"); setMensagem("Este aparelho não estava mais cadastrado. Toque em Ativar de novo."); }
      else setMensagem("O teste não chegou a nenhum aparelho. Desative e ative de novo.");
    } catch (e) {
      console.error("notificações:", e);
      setMensagem("Não foi possível enviar o teste agora. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  }

  if (estado === "verificando") return null;

  return (
    <div className="adm-cartao">
      <h2>Notificações</h2>
      {estado === "sem-suporte" && (
        <p>
          Este aplicativo não consegue mostrar notificações do painel (o recurso não existe nele). Para receber os avisos,
          abra o painel no Chrome do celular, toque em ⋮ e em <strong>Instalar app</strong> (ou Adicionar à tela inicial)
          e ative por lá.
        </p>
      )}
      {estado === "bloqueado" && (
        <>
          <p>As notificações estão bloqueadas neste aparelho. Libere em Configurações → Notificações (do aplicativo ou do navegador) e volte aqui.</p>
          <div className="adm-acoes-linha"><button className="btn" type="button" onClick={verificar}>Verificar de novo</button></div>
        </>
      )}
      {estado === "desligado" && (
        <>
          <p>Receba um aviso no aparelho quando chegar um agendamento novo ou quando um agendamento for cancelado.</p>
          <div className="adm-acoes-linha">
            <button className="btn primary" type="button" onClick={ativar} disabled={ocupado}>{ocupado ? "Ativando…" : "Ativar neste aparelho"}</button>
          </div>
        </>
      )}
      {estado === "ligado" && (
        <>
          <p>Notificações ativadas neste aparelho: você é avisado de cada agendamento novo e dos cancelamentos feitos por outra pessoa.</p>
          <div className="adm-acoes-linha">
            <button className="btn" type="button" onClick={testar} disabled={ocupado}>Enviar teste</button>
            <button className="btn" type="button" onClick={desativar} disabled={ocupado}>Desativar</button>
          </div>
        </>
      )}
      {mensagem && <p className="erro" role="alert">{mensagem}</p>}
    </div>
  );
}
