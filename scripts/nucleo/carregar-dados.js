/* Busca os dados no Supabase e troca os do configuracao.js.
   Se o banco falhar, usa a última cópia guardada no navegador e, por fim, o configuracao.js. */
(function (N) {
  "use strict";

  var CHAVE_CACHE = "vecxo-dados";

  function lerCache() {
    try { return JSON.parse(localStorage.getItem(CHAVE_CACHE) || "null"); } catch (e) { return null; }
  }

  function guardarCache(dados) {
    try { localStorage.setItem(CHAVE_CACHE, JSON.stringify(dados)); } catch (e) { /* sem armazenamento */ }
  }

  /* Converte as linhas do banco para o formato que o site já usa. */
  function converter(linhas) {
    var c = (linhas.configuracao || [])[0];
    var horarios = {};
    (linhas.horarios || []).forEach(function (h) {
      horarios[h.dia_semana] = h.abre == null ? null : [h.abre, h.fecha];
    });
    var categorias = { todos: "Todos" };
    (linhas.categorias || []).forEach(function (k) { categorias[k.id] = k.nome; });

    return {
      config: c ? { email: c.email, instagram: c.instagram, endereco: c.endereco, referencia: c.referencia, fusoHorario: c.fuso_horario } : null,
      contatos: (linhas.contatos || []).map(function (k) {
        return { rotulo: k.rotulo, tipo: k.tipo, numero: k.numero, exibicao: k.exibicao, principal: !!k.principal };
      }),
      horarios: Object.keys(horarios).length === 7 ? horarios : null,
      categorias: Object.keys(categorias).length > 1 ? categorias : null,
      servicos: (linhas.servicos || []).map(function (s) {
        return { id: s.id, nome: s.nome, categoria: s.categoria, descricao: s.descricao, min: s.duracao_min, preco: Number(s.preco) };
      }),
      barbeiros: (linhas.barbeiros || []).map(function (b) {
        return { id: b.id, nome: b.nome, funcao: b.funcao, bio: b.bio, especialidades: b.especialidades || [], dias: b.dias };
      }),
      /* null = a consulta das vagas falhou: não mexe no que o site já tem */
      vagas: Array.isArray(linhas.vagas) ? linhas.vagas.map(function (v) {
        return { id: v.id, titulo: v.titulo, modelo: v.modelo, modeloTexto: v.modelo_texto || "", descricao: v.descricao || "", requisitos: v.requisitos || "", ativo: v.ativo === true };
      }) : undefined
    };
  }

  /* Fuso vazio ou inválido (configuração incompleta no banco) cai no padrão, em vez de derrubar as seções. */
  function fusoValido(f) {
    var padrao = (N.config && N.config.fusoHorario) || "America/Porto_Velho";
    if (!f) return padrao;
    try { new Intl.DateTimeFormat("en-GB", { timeZone: f }); return f; } catch (e) { return padrao; }
  }

  /* Só troca o que veio preenchido, para uma tabela vazia não apagar o site. */
  function aplicar(d) {
    if (d.config) {
      d.config.fusoHorario = fusoValido(d.config.fusoHorario);
      N.config = d.config;
    }
    if (d.contatos && d.contatos.length) N.contatos = d.contatos;
    if (d.horarios) N.horarios = d.horarios;
    if (d.categorias) N.categorias = d.categorias;
    if (d.servicos && d.servicos.length) N.servicos = d.servicos;
    if (d.barbeiros && d.barbeiros.length) N.barbeiros = d.barbeiros;
    if (d.vagas) N.vagas = d.vagas;
  }

  /* Devolve uma promessa que sempre termina bem: o site abre mesmo sem banco. */
  N.carregarDados = function () {
    if (!N.banco.ativo) return Promise.resolve("estatico");

    return Promise.all([
      N.banco.consultar("configuracao?select=*&id=eq.1"),
      N.banco.consultar("contatos?select=*&order=ordem"),
      N.banco.consultar("horarios?select=*"),
      N.banco.consultar("categorias?select=*&order=ordem"),
      N.banco.consultar("servicos?select=*&order=ordem"),
      N.banco.consultar("barbeiros?select=*&order=ordem"),
      /* As vagas são um extra: se essa consulta falhar (ex.: tabela ainda não criada), o resto do site carrega normal. */
      N.banco.consultar("vagas?select=*&ativo=eq.true&order=ordem").catch(function () { return null; })
    ]).then(function (r) {
      var dados = converter({ configuracao: r[0], contatos: r[1], horarios: r[2], categorias: r[3], servicos: r[4], barbeiros: r[5], vagas: r[6] });
      aplicar(dados);
      guardarCache(dados);
      return "banco";
    }).catch(function () {
      var copia = lerCache();
      if (copia) { aplicar(copia); return "cache"; }
      return "estatico";
    });
  };
})(window.Navalha);
