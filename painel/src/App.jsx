import { useCallback, useEffect, useState } from "react";
import { configurado } from "./configuracao/supabase.js";
import { ProvedorAutenticacao, useAutenticacao } from "./contexto/Autenticacao.jsx";
import { ProvedorAviso } from "./componentes/Aviso.jsx";
import Topo from "./componentes/Topo.jsx";
import Login from "./paginas/Login.jsx";
import MFAAdministrador from "./componentes/MFAAdministrador.jsx";
import Mensagem from "./paginas/Mensagem.jsx";
import Inicio from "./paginas/Inicio.jsx";
import Agendamentos from "./paginas/Agendamentos.jsx";
import Negocio from "./paginas/Negocio.jsx";
import Horarios from "./paginas/Horarios.jsx";
import Servicos from "./paginas/Servicos.jsx";
import Equipe from "./paginas/Equipe.jsx";
import Vagas from "./paginas/Vagas.jsx";
import Avaliacoes from "./paginas/Avaliacoes.jsx";
import Financeiro from "./paginas/Financeiro.jsx";
import MinhaFoto from "./paginas/MinhaFoto.jsx";
import Reserva from "./paginas/Reserva.jsx";
import { carregarTudo } from "./dados/consultas.js";
import { usePendentes } from "./dados/usePendentes.js";

const ABAS = [
  ["inicio", "Resumo"],
  ["agendamentos", "Agendamentos"],
  ["negocio", "Negócio"],
  ["horarios", "Horários"],
  ["servicos", "Serviços e preços"],
  ["equipe", "Equipe"],
  ["avaliacoes", "Avaliações"],
  ["vagas", "Vagas"],
  ["financeiro", "Financeiro"],
  ["reserva", "Cópia de reserva"]
];

function Painel() {
  const [aba, setAba] = useState("inicio");
  const [dados, setDados] = useState(null);
  const [versao, setVersao] = useState(0);
  const [erro, setErro] = useState("");
  const { pendentes, atualizar: atualizarPendentes } = usePendentes();

  /* Cada recarga troca a "versão", e as páginas recomeçam com os dados novos do banco. */
  const recarregar = useCallback(async () => {
    try {
      setDados(await carregarTudo());
      setVersao((v) => v + 1);
      setErro("");
    } catch (e) {
      setErro(e.message);
    }
  }, []);

  useEffect(() => { recarregar(); }, [recarregar]);

  if (erro) {
    return <Mensagem titulo="Não foi possível carregar" acao={<button className="btn primary" onClick={recarregar}>Tentar de novo</button>}><p>{erro}</p></Mensagem>;
  }
  if (!dados) return <Mensagem titulo="Carregando…"><p>Buscando os dados da barbearia.</p></Mensagem>;

  const pagina = {
    inicio: <Inicio dados={dados} aoVerAgenda={() => setAba("agendamentos")} />,
    agendamentos: <Agendamentos dados={dados} aoMudar={atualizarPendentes} />,
    negocio: <Negocio dados={dados} recarregar={recarregar} />,
    horarios: <Horarios dados={dados} recarregar={recarregar} />,
    servicos: <Servicos dados={dados} recarregar={recarregar} />,
    equipe: <Equipe dados={dados} recarregar={recarregar} />,
    avaliacoes: <Avaliacoes dados={dados} />,
    vagas: <Vagas dados={dados} recarregar={recarregar} />,
    financeiro: <Financeiro dados={dados} />,
    reserva: <Reserva dados={dados} />
  }[aba];

  return (
    <>
      <Topo abas={ABAS} aba={aba} aoTrocar={setAba} pendentes={pendentes} />
      <main className="adm-conteudo" key={aba + versao}>{pagina}</main>
    </>
  );
}

function Conteudo() {
  const { carregando, sessao, admin, profissional, erroAdmin, verificarDeNovo, sair } = useAutenticacao();

  if (carregando) return <Mensagem titulo="Carregando…"><p>Verificando seu acesso.</p></Mensagem>;
  if (!sessao) return <Login />;
  if (erroAdmin) {
    return (
      <Mensagem titulo="Não foi possível verificar" acao={<><button className="btn primary" onClick={verificarDeNovo}>Tentar de novo</button> <button className="btn" onClick={sair}>Sair</button></>}>
        <p>{erroAdmin}</p>
      </Mensagem>
    );
  }
  if (admin === null) return <Mensagem titulo="Carregando…"><p>Verificando suas permissões.</p></Mensagem>;
  if (!admin && profissional) return <MinhaFoto barbeiro={profissional} />;
  if (!admin) {
    return (
      <Mensagem titulo="Sem permissão" acao={<button className="btn" onClick={sair}>Sair</button>}>
        <p>Esta conta não está na lista de administradores. Peça para registrarem seu e-mail na tabela <code>administradores</code>.</p>
      </Mensagem>
    );
  }
  return <MFAAdministrador><Painel /></MFAAdministrador>;
}

export default function App() {
  if (!configurado) {
    return (
      <Mensagem titulo="Supabase não configurado">
        <p>Preencha a <code>url</code> e a <code>chave</code> em <code>scripts/dados/supabase-config.js</code> e gere o painel de novo.</p>
      </Mensagem>
    );
  }
  return (
    <ProvedorAviso>
      <ProvedorAutenticacao>
        <Conteudo />
      </ProvedorAutenticacao>
    </ProvedorAviso>
  );
}
