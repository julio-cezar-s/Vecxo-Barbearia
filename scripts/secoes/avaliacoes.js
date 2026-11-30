/* Avaliações: depoimentos aprovados + formulário para quem já foi atendido.
   Só aparece com o banco ligado e a tabela criada; senão a seção fica escondida. */
(function (N) {
  "use strict";
  var u = N.util, $ = u.$;

  if (!N.banco.ativo || !Array.isArray(N.avaliacoes)) return;

  var MENSAGEM_GENERICA = "Não foi possível enviar agora. Tente de novo em instantes.";
  var MENSAGEM_TELEFONE = "Número de telefone incorreto. Digite o mesmo telefone usado no agendamento.";

  /* ---------- depoimentos ---------- */
  var lista = $("listaDepoimentos");
  var comTexto = N.avaliacoes.filter(function (a) { return a.comentario; }).slice(0, 6);
  comTexto.forEach(function (a) {
    var cartao = u.criar("article", "depoimento");
    var estrelas = u.criar("p", "estrelas", "★".repeat(a.notaBarbeiro) + "☆".repeat(5 - a.notaBarbeiro));
    estrelas.setAttribute("aria-label", "Nota " + a.notaBarbeiro + " de 5");
    cartao.appendChild(estrelas);
    cartao.appendChild(u.criar("p", "depoimento-texto", "“" + a.comentario + "”"));
    var b = u.barbeiroPorId ? u.barbeiroPorId(a.barbeiroId) : null;
    var s = u.servicoPorId ? u.servicoPorId(a.servicoId) : null;
    var autor = u.criar("p", "depoimento-autor", a.nome);
    var detalhe = [s && s.nome, b && b.nome].filter(Boolean).join(" · ");
    if (detalhe) autor.appendChild(u.criar("span", null, " — " + detalhe));
    cartao.appendChild(autor);
    lista.appendChild(cartao);
  });
  $("semDepoimentos").hidden = comTexto.length > 0;
  $("avaliacoes").hidden = false;
  $("rodapeAvaliacoes").hidden = false;
  $("fichaAvaliacoes").hidden = false;

  /* ---------- formulário ---------- */
  var form = $("formAvaliar"), botaoAbrir = $("abrirAvaliar"), enviando = false;
  var notas = { barbeiro: 0, servico: 0 };

  function montarEstrelas(idCampo, chave, nome) {
    var caixa = $(idCampo).querySelector(".estrelas-escolha");
    var botoes = [];
    function pintar() {
      botoes.forEach(function (b, i) {
        var marcado = i + 1 <= notas[chave];
        b.textContent = marcado ? "★" : "☆";
        b.classList.toggle("marcada", marcado);
        b.setAttribute("aria-checked", i + 1 === notas[chave] ? "true" : "false");
        b.tabIndex = (notas[chave] ? i + 1 === notas[chave] : i === 0) ? 0 : -1;
      });
    }
    for (var i = 1; i <= 5; i++) {
      (function (n) {
        var b = u.criar("button", "estrela", "☆");
        b.type = "button";
        b.setAttribute("role", "radio");
        b.setAttribute("aria-label", n + (n === 1 ? " estrela" : " estrelas") + " para " + nome);
        b.addEventListener("click", function () { notas[chave] = n; pintar(); limparMensagens(); });
        b.addEventListener("keydown", function (e) {
          var passo = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
          if (!passo) return;
          e.preventDefault();
          notas[chave] = Math.min(5, Math.max(1, (notas[chave] || (passo > 0 ? 0 : 6)) + passo));
          pintar();
          botoes[notas[chave] - 1].focus();
        });
        botoes.push(b);
        caixa.appendChild(b);
      })(i);
    }
    pintar();
    return pintar;
  }
  var pintarBarbeiro = montarEstrelas("avBarbeiro", "barbeiro", "o barbeiro");
  var pintarServico = montarEstrelas("avServico", "servico", "o serviço");

  function mostrar(id, texto) {
    var el = $(id);
    el.textContent = texto || "";
    el.hidden = !texto;
  }
  function limparMensagens() { mostrar("avErro", ""); mostrar("avOk", ""); }

  function erroTelefone(texto) {
    mostrar("avErroTel", texto);
    $("avTel").classList.toggle("invalido", !!texto);
    $("avTel").setAttribute("aria-invalid", texto ? "true" : "false");
  }

  botaoAbrir.addEventListener("click", function () {
    var abrir = form.hidden;
    form.hidden = !abrir;
    botaoAbrir.setAttribute("aria-expanded", abrir ? "true" : "false");
    if (abrir) $("avTel").focus();
  });
  $("avTel").addEventListener("input", function () { erroTelefone(""); limparMensagens(); });

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (enviando) return;
    limparMensagens();

    var tel = N.telefone.validar($("avTel").value);
    if (!tel.ok) { erroTelefone(tel.vazio ? "Informe o telefone usado no agendamento." : MENSAGEM_TELEFONE); $("avTel").focus(); return; }
    erroTelefone("");
    if (!notas.barbeiro || !notas.servico) { mostrar("avErro", "Escolha uma nota de 1 a 5 para o barbeiro e para o serviço."); return; }

    enviando = true;
    $("avEnviar").disabled = true;
    N.banco.rpc("enviar_avaliacao", {
      p_telefone: tel.digitos,
      p_nota_barbeiro: notas.barbeiro,
      p_nota_servico: notas.servico,
      p_comentario: $("avComentario").value
    }).then(function (r) {
      if (r && r.ok === true) {
        form.reset();
        notas.barbeiro = 0; notas.servico = 0; pintarBarbeiro(); pintarServico();
        mostrar("avOk", "Obrigado pela avaliação! Ela aparece no site depois de aprovada pela barbearia.");
        return;
      }
      var m = r && r.codigo !== "erro" && typeof r.mensagem === "string" && r.mensagem.length <= 300 ? r.mensagem : MENSAGEM_GENERICA;
      mostrar("avErro", m);
    }, function () {
      mostrar("avErro", MENSAGEM_GENERICA);
    }).then(function () {
      enviando = false;
      $("avEnviar").disabled = false;
    });
  });
})(window.Navalha);
