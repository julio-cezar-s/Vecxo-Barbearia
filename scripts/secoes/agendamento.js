/* Formulário de agendamento: horários livres, resumo e mensagem pronta para o WhatsApp. */
(function (N) {
  "use strict";
  var u = N.util, $ = u.$;

  var campoServico = $("fService");
  var campoBarbeiro = $("fBarber");
  var campoData = $("fDate");
  var campoHora = $("fTime");
  var campoNome = $("fName");
  var campoTelefone = $("fPhone");
  var campoRobo = $("fSite");
  var botaoAgendar = $("bookBtn");
  var avisoSucesso = $("bookDone");
  var usaBanco = !!N.banco.ativo;

  /* Horários já ocupados, por dia: { "2026-12-01": [{ barbeiro, ini, fim }] } (minutos do dia). */
  var ocupados = {};
  var buscando = {};

  /* Erro do último envio: fica na tela até o cliente fazer uma nova ação (mudar um campo ou enviar de novo).
     horaLembrada guarda o horário escolhido enquanto a lista é recarregada, para não perdê-lo. */
  var erroEnvio = "";
  var horaLembrada = "";

  function limparErro() {
    if (!erroEnvio) return;
    erroEnvio = "";
    $("formWarn").textContent = "";
  }

  function formatarIso(d) {
    return d.getFullYear() + "-" + u.zero(d.getMonth() + 1) + "-" + u.zero(d.getDate());
  }

  function lerData(v) {
    var p = v.split("-");
    return new Date(+p[0], +p[1] - 1, +p[2]);
  }

  /* Minutos desde a meia-noite no fuso da barbearia. */
  function minutosNoFuso(iso) {
    var partes = new Intl.DateTimeFormat("en-GB", { timeZone: N.config.fusoHorario, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso));
    var h = 0, m = 0;
    partes.forEach(function (p) {
      if (p.type === "hour") h = +p.value;
      if (p.type === "minute") m = +p.value;
    });
    return h * 60 + m;
  }

  /* Busca no banco os horários ocupados do dia (sem nome nem telefone de ninguém). */
  function buscarOcupados(iso) {
    if (buscando[iso]) return;
    buscando[iso] = true;
    N.banco.rpc("horarios_ocupados", { p_data: iso }).then(function (linhas) {
      ocupados[iso] = (linhas || []).map(function (l) {
        return { barbeiro: l.barbeiro_id, ini: minutosNoFuso(l.inicio), fim: minutosNoFuso(l.fim) };
      });
    }).catch(function () {
      ocupados[iso] = []; /* o servidor confere de novo na hora de agendar */
    }).then(function () {
      buscando[iso] = false;
      if (campoData.value === iso) atualizar();
    });
  }

  /* Há vaga neste horário? Com "sem preferência", basta um barbeiro livre. */
  function temVaga(iso, inicio, duracao, barbeiroId) {
    var lista = ocupados[iso] || [];
    function livre(id) {
      return !lista.some(function (o) { return o.barbeiro === id && o.ini < inicio + duracao && o.fim > inicio; });
    }
    if (barbeiroId && barbeiroId !== "qualquer") return livre(barbeiroId);
    return N.barbeiros.some(function (b) { return livre(b.id); });
  }

  /* Preenche as listas de serviço e profissional. */
  N.servicos.forEach(function (s) {
    var o = u.criar("option", null, s.nome + " · " + u.moeda.format(s.preco));
    o.value = s.id;
    campoServico.appendChild(o);
  });

  var qualquer = u.criar("option", null, "Sem preferência");
  qualquer.value = "qualquer";
  campoBarbeiro.appendChild(qualquer);
  N.barbeiros.forEach(function (b) {
    var o = u.criar("option", null, b.nome + " · " + b.funcao);
    o.value = b.id;
    campoBarbeiro.appendChild(o);
  });

  /* Data: de hoje até 60 dias à frente. */
  var hoje = new Date();
  campoData.min = formatarIso(hoje);
  campoData.value = formatarIso(hoje);
  var limite = new Date(hoje);
  limite.setDate(limite.getDate() + 60);
  campoData.max = formatarIso(limite);

  /* Lista os horários livres (de 30 em 30 min) para o dia e o serviço escolhidos. */
  function preencherHorarios() {
    var anterior = campoHora.value || horaLembrada;
    horaLembrada = "";
    campoHora.textContent = "";
    var aviso = "";

    var vazio = u.criar("option", null, "Escolha o horário");
    vazio.value = "";
    campoHora.appendChild(vazio);

    if (!campoData.value) {
      $("formWarn").textContent = "";
      return;
    }

    if (usaBanco && ocupados[campoData.value] === undefined) {
      vazio.textContent = "Carregando horários…";
      horaLembrada = anterior;
      buscarOcupados(campoData.value);
      return;
    }

    var d = lerData(campoData.value);
    var h = N.horarios[d.getDay()];

    if (!h) {
      aviso = N.dias[d.getDay()] + " a barbearia fica fechada. Escolha outro dia.";
    } else {
      var servico = u.servicoPorId(campoServico.value);
      var duracao = servico ? servico.min : 30;
      var agora = new Date();
      var ehHoje = formatarIso(d) === formatarIso(agora);
      var minutosAgora = agora.getHours() * 60 + agora.getMinutes();
      var total = 0;

      for (var m = h[0] * 60; m + duracao <= h[1] * 60; m += 30) {
        if (ehHoje && m <= minutosAgora) continue;
        if (usaBanco && !temVaga(campoData.value, m, duracao, campoBarbeiro.value)) continue;
        var o = u.criar("option", null, u.zero(Math.floor(m / 60)) + ":" + u.zero(m % 60));
        o.value = o.textContent;
        campoHora.appendChild(o);
        total++;
      }
      if (!total) aviso = "Não há mais horários livres neste dia. Escolha outra data.";
    }

    $("formWarn").textContent = erroEnvio || aviso;
    if (anterior) campoHora.value = anterior;
    if (campoHora.value !== anterior) campoHora.value = "";
  }

  /* Atualiza o resumo e o link do WhatsApp. */
  var enviando = false;

  function atualizar() {
    preencherHorarios();

    var servico = u.servicoPorId(campoServico.value);
    var barbeiro = campoBarbeiro.value === "qualquer" ? null : u.barbeiroPorId(campoBarbeiro.value);

    $("sService").textContent = servico ? servico.nome : "–";
    $("sBarber").textContent = barbeiro ? barbeiro.nome : "Sem preferência";
    $("sDate").textContent = campoData.value
      ? lerData(campoData.value).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" })
      : "–";
    $("sTime").textContent = campoHora.value || "–";
    $("sDur").textContent = servico ? servico.min + " min" : "–";
    $("sTotal").textContent = u.moeda.format(servico ? servico.preco : 0);

    var principal = u.whatsappPrincipal();
    var pronto = !!(servico && campoData.value && campoHora.value && principal);
    botaoAgendar.disabled = enviando || !(servico && campoData.value && campoHora.value);
    var botao = $("waBtn");
    var aviso = $("semWhatsapp");
    if (aviso) aviso.hidden = !!principal;

    if (pronto) {
      var data = lerData(campoData.value).toLocaleDateString("pt-BR");
      var nome = campoNome.value.trim();
      var mensagem = "Olá! " + (nome ? "Aqui é " + nome + ". " : "") +
        "Gostaria de agendar " + servico.nome + " (" + u.moeda.format(servico.preco) + ") com " +
        (barbeiro ? barbeiro.nome : "o primeiro profissional disponível") +
        " no dia " + data + " às " + campoHora.value + ". Pode confirmar?";
      botao.href = "https://wa.me/" + principal.numero + "?text=" + encodeURIComponent(mensagem);
      botao.setAttribute("aria-disabled", "false");
    } else {
      botao.href = "#agendar";
      botao.setAttribute("aria-disabled", "true");
    }
  }

  [campoServico, campoBarbeiro, campoData, campoHora].forEach(function (c) {
    c.addEventListener("change", function () { limparErro(); atualizar(); });
  });
  campoNome.addEventListener("input", function () { limparErro(); atualizar(); });
  function mostrarSucesso(texto) {
    avisoSucesso.textContent = texto;
    avisoSucesso.hidden = false;
  }

  /* Grava o agendamento no banco (a função criar_agendamento confere tudo de novo no servidor). */
  $("bookForm").addEventListener("submit", function (e) {
    e.preventDefault();
    if (!usaBanco || enviando) return;

    var servico = u.servicoPorId(campoServico.value);
    var nome = campoNome.value.trim();
    var fone = campoTelefone.value.replace(/\D/g, "");
    var aviso = $("formWarn");
    avisoSucesso.hidden = true;
    erroEnvio = "";

    if (!servico || !campoData.value || !campoHora.value) { aviso.textContent = "Escolha serviço, data e horário."; return; }
    if (nome.length < 2) { aviso.textContent = "Informe seu nome."; campoNome.focus(); return; }
    if (!/^\d{10,13}$/.test(fone)) { aviso.textContent = "Informe um telefone com DDD."; campoTelefone.focus(); return; }

    var dia = campoData.value;
    var hora = campoHora.value;
    var textoData = lerData(dia).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" });

    /* Campo escondido preenchido = robô: finge sucesso e não grava nada. */
    if (campoRobo.value) { mostrarSucesso("Agendamento recebido."); return; }

    enviando = true;
    aviso.textContent = "Enviando…";
    atualizar();

    N.banco.rpc("criar_agendamento", {
      p_servico: servico.id,
      p_barbeiro: campoBarbeiro.value === "qualquer" ? null : campoBarbeiro.value,
      p_data: dia,
      p_hora: hora,
      p_nome: nome,
      p_telefone: fone
    }).then(function () {
      delete ocupados[dia];
      campoHora.value = "";
      aviso.textContent = "";
      mostrarSucesso("Pedido enviado para " + textoData + " às " + hora + ". A barbearia vai confirmar com você pelo WhatsApp.");
    }).catch(function (erro) {
      delete ocupados[dia];
      erroEnvio = erro.status && erro.status < 500 ? erro.message : "Não foi possível agendar agora. Tente de novo ou envie pelo WhatsApp.";
      aviso.textContent = erroEnvio;
    }).then(function () {
      enviando = false;
      atualizar();
    });
  });

  /* Com o banco ligado, o botão principal grava o agendamento e o WhatsApp vira opção de aviso. */
  if (usaBanco) {
    $("campoTelefone").hidden = false;
    botaoAgendar.hidden = false;
    var waBtn = $("waBtn");
    waBtn.classList.remove("primary");
    waBtn.textContent = "Avisar pelo WhatsApp";
    $("bookHint").textContent = "O pedido chega para a barbearia, que confirma o horário com você pelo WhatsApp. Se quiser, avise também por mensagem.";
    campoTelefone.addEventListener("input", function () { limparErro(); atualizar(); });
  }

  /* Usado pelos botões "Agendar" de serviços e profissionais. */
  N.agendamento = {
    escolher: function (servicoId, barbeiroId) {
      if (servicoId) campoServico.value = servicoId;
      if (barbeiroId) campoBarbeiro.value = barbeiroId;
      atualizar();
      $("agendar").scrollIntoView({ behavior: "smooth" });
    }
  };

  atualizar();
})(window.Navalha);
