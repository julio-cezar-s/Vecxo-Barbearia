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
  var seletorHora = null;
  var horaLembrada = "";

  function limparErro() {
    if (!erroEnvio) return;
    erroEnvio = "";
    $("formWarn").textContent = "";
  }

  /* Telefone: mensagem em vermelho embaixo do campo quando o número não é um telefone brasileiro real. */
  var MENSAGEM_TELEFONE = "Número de telefone incorreto. Digite o DDD e o número, por exemplo (69) 99273-6701.";
  var MENSAGEM_TELEFONE_VAZIO = "Informe seu telefone com DDD.";

  function mostrarErroTelefone(mensagem) {
    var caixa = $("erroTelefone");
    caixa.textContent = mensagem || "";
    caixa.hidden = !mensagem;
    campoTelefone.classList.toggle("invalido", !!mensagem);
    campoTelefone.setAttribute("aria-invalid", mensagem ? "true" : "false");
  }

  /* final = false enquanto o cliente digita (só reclama quando já dá para saber que está errado);
     final = true ao sair do campo ou enviar (reclama de tudo que estiver errado ou vazio). */
  function conferirTelefone(final) {
    var r = N.telefone.validar(campoTelefone.value);
    if (r.ok) mostrarErroTelefone("");
    else if (r.vazio) mostrarErroTelefone(final ? MENSAGEM_TELEFONE_VAZIO : "");
    else if (r.motivo === "curto" && !final) mostrarErroTelefone("");
    else mostrarErroTelefone(MENSAGEM_TELEFONE);
    return r;
  }

  var FUSO_PADRAO = "America/Porto_Velho";
  var MENSAGEM_GENERICA = "Não foi possível agendar agora. Tente de novo ou envie pelo WhatsApp.";

  /* Fuso da barbearia; se a configuração faltar ou o fuso for inválido, usa o padrão. */
  function fusoLoja() {
    var f = (N.config && N.config.fusoHorario) || FUSO_PADRAO;
    try { new Intl.DateTimeFormat("en-GB", { timeZone: f }); return f; } catch (e) { return FUSO_PADRAO; }
  }

  /* Data (AAAA-MM-DD) e minutos do dia de agora, no fuso da barbearia (o servidor também usa esse fuso). */
  function agoraNaLoja() {
    var partes = new Intl.DateTimeFormat("en-GB", { timeZone: fusoLoja(), year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
    var v = {};
    partes.forEach(function (p) { v[p.type] = p.value; });
    return { iso: v.year + "-" + v.month + "-" + v.day, min: +v.hour * 60 + +v.minute };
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
    var partes = new Intl.DateTimeFormat("en-GB", { timeZone: fusoLoja(), hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso));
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

  /* Preenche as listas de serviço e profissional. Os data-* alimentam o seletor visual (nome, descrição, duração, valor). */
  N.servicos.forEach(function (s) {
    var o = u.criar("option", null, s.nome + " · " + u.moeda.format(s.preco));
    o.value = s.id;
    o.dataset.nome = s.nome;
    o.dataset.descricao = s.descricao || "";
    o.dataset.meta = s.min + " min";
    o.dataset.preco = u.moeda.format(s.preco);
    if (N.categorias && N.categorias[s.categoria]) o.dataset.grupo = N.categorias[s.categoria];
    campoServico.appendChild(o);
  });

  var qualquer = u.criar("option", null, "Sem preferência");
  qualquer.value = "qualquer";
  qualquer.dataset.nome = "Sem preferência";
  qualquer.dataset.descricao = "O primeiro horário livre, com qualquer barbeiro";
  qualquer.dataset.inicial = "✦";
  campoBarbeiro.appendChild(qualquer);
  N.barbeiros.forEach(function (b) {
    var o = u.criar("option", null, b.nome + " · " + b.funcao);
    o.value = b.id;
    o.dataset.nome = b.nome;
    o.dataset.descricao = b.funcao || "";
    o.dataset.inicial = b.nome.charAt(0);
    o.dataset.foto = b.foto || "";
    campoBarbeiro.appendChild(o);
  });

  /* Troca as listas nativas do aparelho por seletores no estilo do site (o <select> segue guardando o valor). */
  if (N.seletor) { N.seletor(campoServico); N.seletor(campoBarbeiro); seletorHora = N.seletor(campoHora); }

  /* Data: de hoje até 60 dias à frente. */
  var hoje = lerData(agoraNaLoja().iso);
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
      if (seletorHora) seletorHora.atualizar();
      return;
    }

    /* Data digitada à mão pode escapar do min/max do campo (o navegador só avisa ao enviar). Não oferece horário. */
    if (campoData.value < campoData.min || campoData.value > campoData.max) {
      $("formWarn").textContent = erroEnvio || (campoData.value < campoData.min
        ? "Essa data já passou. Escolha a partir de hoje."
        : "Só aceitamos agendamentos até 60 dias à frente. Escolha uma data mais próxima.");
      if (seletorHora) seletorHora.atualizar();
      return;
    }

    if (usaBanco && ocupados[campoData.value] === undefined) {
      vazio.textContent = "Carregando horários…";
      horaLembrada = anterior;
      buscarOcupados(campoData.value);
      if (seletorHora) seletorHora.atualizar();
      return;
    }

    var d = lerData(campoData.value);
    var h = N.horarios[d.getDay()];

    if (!h) {
      aviso = N.dias[d.getDay()] + " a barbearia fica fechada. Escolha outro dia.";
    } else {
      var servico = u.servicoPorId(campoServico.value);
      var duracao = servico ? servico.min : 30;
      var agora = agoraNaLoja();
      var ehHoje = formatarIso(d) === agora.iso;
      var minutosAgora = agora.min;
      var total = 0;

      for (var m = h[0] * 60; m + duracao <= h[1] * 60; m += 30) {
        if (ehHoje && m <= minutosAgora) continue;
        if (usaBanco && !temVaga(campoData.value, m, duracao, campoBarbeiro.value)) continue;
        var o = u.criar("option", null, u.zero(Math.floor(m / 60)) + ":" + u.zero(m % 60));
        o.value = o.textContent;
        o.dataset.nome = o.textContent;
        o.dataset.grupo = m < 12 * 60 ? "Manhã" : m < 18 * 60 ? "Tarde" : "Noite";
        campoHora.appendChild(o);
        total++;
      }
      if (!total) aviso = "Não há mais horários livres neste dia. Escolha outra data.";
    }

    $("formWarn").textContent = erroEnvio || aviso;
    if (anterior) campoHora.value = anterior;
    if (campoHora.value !== anterior) campoHora.value = "";
    if (seletorHora) seletorHora.atualizar();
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
      botao.target = "_blank";
      botao.rel = "noopener";
      botao.setAttribute("aria-disabled", "false");
    } else {
      /* Desativado NÃO é link: sem href o teclado (Tab/Enter) não chega nele e não abre nova aba.
         Só aria-disabled + pointer-events:none não bastavam. */
      botao.removeAttribute("href");
      botao.removeAttribute("target");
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

  /* Ficha de segurança: o servidor entrega uma ficha assinada ao abrir a página e só aceita o pedido
     com ela (uso único, e só depois de alguns segundos). O cliente espera esse tempo sozinho. */
  var ESPERA_FICHA_MS = 3300;
  var VALIDADE_FICHA_MS = 100 * 60 * 1000;
  var ficha = null;
  var fichaEm = 0;
  var pedindoFicha = null;

  function pedirFicha() {
    if (!usaBanco) return Promise.resolve();
    if (pedindoFicha) return pedindoFicha;
    pedindoFicha = N.banco.rpc("iniciar_agendamento", {}).then(function (t) {
      ficha = typeof t === "string" ? t : null;
      fichaEm = Date.now();
    }).catch(function () {
      ficha = null;
    }).then(function () {
      pedindoFicha = null;
    });
    return pedindoFicha;
  }

  function fichaPronta() {
    var velha = !ficha || Date.now() - fichaEm > VALIDADE_FICHA_MS;
    return (velha ? pedirFicha() : Promise.resolve()).then(function () {
      if (!ficha) throw new Error("sem ficha");
      var falta = ESPERA_FICHA_MS - (Date.now() - fichaEm);
      if (falta <= 0) return;
      return new Promise(function (ok) { setTimeout(ok, falta); });
    });
  }

  /* Uma tentativa de gravar. Devolve sempre um objeto { ok, codigo, mensagem } (erros de rede viram "erro"). */
  function enviarPedido(dados) {
    return fichaPronta().then(function () {
      var usada = ficha;
      ficha = null; /* cada ficha vale um envio só */
      return N.banco.rpc("criar_agendamento", {
        p_servico: dados.servico,
        p_barbeiro: dados.barbeiro,
        p_data: dados.dia,
        p_hora: dados.hora,
        p_nome: dados.nome,
        p_telefone: dados.fone,
        p_ficha: usada,
        p_site: dados.isca
      });
    }).then(function (resp) {
      if (resp && typeof resp === "object" && typeof resp.ok === "boolean") return resp;
      return { ok: false, codigo: "erro" };
    }, function () {
      return { ok: false, codigo: "erro" };
    });
  }

  /* Só mostra ao cliente a mensagem escrita pelo servidor; qualquer outra coisa vira o aviso genérico. */
  function textoParaCliente(resp) {
    var m = resp && resp.codigo !== "erro" && typeof resp.mensagem === "string" ? resp.mensagem : "";
    return m && m.length <= 200 ? m : MENSAGEM_GENERICA;
  }

  /* Grava o agendamento no banco (a função criar_agendamento confere tudo de novo no servidor). */
  $("bookForm").addEventListener("submit", function (e) {
    e.preventDefault();
    if (!usaBanco || enviando) return;

    var servico = u.servicoPorId(campoServico.value);
    var nome = campoNome.value.trim();
    var aviso = $("formWarn");
    avisoSucesso.hidden = true;
    erroEnvio = "";

    if (!servico || !campoData.value || !campoHora.value) { aviso.textContent = "Escolha serviço, data e horário."; return; }
    if (nome.length < 2) { aviso.textContent = "Informe seu nome."; campoNome.focus(); return; }
    var telefone = conferirTelefone(true);
    if (!telefone.ok) { campoTelefone.focus(); return; }
    var fone = telefone.digitos;
    if (!$("fAceite").checked) { mostrarErroAceite("Marque que leu e aceita os termos para agendar."); $("fAceite").focus(); return; }

    var dia = campoData.value;
    var hora = campoHora.value;
    var textoData = lerData(dia).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" });
    var dados = {
      servico: servico.id,
      barbeiro: campoBarbeiro.value === "qualquer" ? null : campoBarbeiro.value,
      dia: dia, hora: hora, nome: nome, fone: fone,
      isca: campoRobo.value /* campo escondido: preenchido = robô; o servidor finge sucesso e não grava */
    };

    enviando = true;
    aviso.textContent = "Enviando…";
    atualizar();

    enviarPedido(dados).then(function (resp) {
      /* Ficha vencida ou cedo demais: pede outra e tenta de novo uma vez, sem incomodar o cliente. */
      if (!resp.ok && (resp.codigo === "ficha" || resp.codigo === "cedo")) {
        return pedirFicha().then(function () { return enviarPedido(dados); });
      }
      return resp;
    }).then(function (resp) {
      delete ocupados[dia];
      if (resp.ok) {
        campoHora.value = "";
        aviso.textContent = "";
        mostrarSucesso(resp.id ? "Pedido enviado para " + textoData + " às " + hora + ". A barbearia vai confirmar com você pelo WhatsApp." : "Agendamento recebido.");
      } else {
        erroEnvio = textoParaCliente(resp);
        aviso.textContent = erroEnvio;
      }
      pedirFicha();
    }).then(function () {
      enviando = false;
      atualizar();
    });
  });

  function mostrarErroAceite(texto) {
    var el = $("erroAceite");
    el.textContent = texto || "";
    el.hidden = !texto;
  }

  /* Com o banco ligado, o botão principal grava o agendamento e o WhatsApp vira opção de aviso. */
  if (usaBanco) {
    $("campoTelefone").hidden = false;
    $("campoAceite").hidden = false;
    $("fAceite").addEventListener("change", function () { mostrarErroAceite(""); });
    botaoAgendar.hidden = false;
    var waBtn = $("waBtn");
    waBtn.classList.remove("primary");
    waBtn.textContent = "Avisar pelo WhatsApp";
    $("bookHint").textContent = "O pedido chega para a barbearia, que confirma o horário com você pelo WhatsApp. Se quiser, avise também por mensagem.";
    campoTelefone.addEventListener("input", function () { limparErro(); conferirTelefone(false); atualizar(); });
    campoTelefone.addEventListener("blur", function () { if (campoTelefone.value.trim()) conferirTelefone(true); });
    pedirFicha();
  }

  /* Usado pelos botões "Agendar" de serviços e profissionais. */
  N.agendamento = {
    escolher: function (servicoId, barbeiroId) {
      if (servicoId) campoServico.value = servicoId;
      if (barbeiroId) campoBarbeiro.value = barbeiroId;
      campoServico.dispatchEvent(new Event("change"));
      campoBarbeiro.dispatchEvent(new Event("change"));
      atualizar();
      if (N.telas) N.telas.ir("agendar"); else $("agendar").scrollIntoView({ behavior: "smooth" });
    }
  };

  atualizar();
})(window.Navalha);
