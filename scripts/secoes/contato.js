/* Endereço, lista de contatos e botões de copiar endereço, números e e-mail. */
(function (N) {
  "use strict";
  var u = N.util, $ = u.$;

  /* Só aparece o que estiver preenchido. Campo vazio = bloco escondido, nunca texto inventado. */
  function texto(v) { return typeof v === "string" ? v.trim() : ""; }
  function mostrar(idLinha, idTexto, valor) {
    $(idTexto).textContent = valor;
    $(idLinha).hidden = !valor;
    return !!valor;
  }

  var enderecoTexto = texto(N.config.endereco);
  var endereco = mostrar("linhaEndereco", "addr", enderecoTexto);
  var referencia = mostrar("linhaReferencia", "referencia", texto(N.config.referencia));
  $("semEndereco").hidden = endereco || referencia;
  $("acoesEndereco").hidden = !endereco;
  if (endereco) $("mapsLink").href = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(enderecoTexto);

  var email = mostrar("linhaEmail", "ctMail", texto(N.config.email));
  var instaTexto = texto(N.config.instagram);
  var insta = mostrar("linhaInstagram", "ctIg", instaTexto);

  /* O @ do Instagram vira link para o perfil. Aceita "@usuario", "usuario" ou o endereço completo do perfil;
     se não der para identificar o usuário com segurança, continua só como texto. */
  var usuarioIg = instaTexto
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, "")
    .replace(/[?#].*$/, "").replace(/\/+$/, "").replace(/^@/, "");
  if (insta && /^[A-Za-z0-9._]{1,30}$/.test(usuarioIg)) {
    var linkIg = u.criar("a", "link-instagram", "@" + usuarioIg);
    linkIg.href = "https://www.instagram.com/" + usuarioIg + "/";
    linkIg.target = "_blank";
    linkIg.rel = "noopener noreferrer";
    linkIg.setAttribute("aria-label", "Abrir o perfil @" + usuarioIg + " no Instagram");
    $("ctIg").textContent = "";
    $("ctIg").appendChild(linkIg);
  }
  $("acoesEmail").hidden = !email;

  /* Lista de telefones e WhatsApp: cada número com seu botão e opção de copiar. */
  var lista = $("listaContatos");
  var validos = (N.contatos || []).filter(function (c) {
    return c && /^\d{10,15}$/.test(String(c.numero || "")) && texto(c.exibicao);
  });
  $("semContatos").hidden = validos.length > 0 || email || insta;
  validos.forEach(function (c, i) {
    var ehWa = c.tipo === "whatsapp";
    var li = u.criar("li", "contato-item");

    var info = u.criar("div", "contato-info");
    var tipo = ehWa ? "WhatsApp" : "Telefone";
    info.appendChild(u.criar("span", "contato-rotulo", c.rotulo ? c.rotulo + " · " + tipo : tipo));
    var numero = u.criar("span", "contato-numero", c.exibicao);
    numero.id = "contato-numero-" + i;
    info.appendChild(numero);

    var acoes = u.criar("div", "contato-acoes");
    var principal = u.criar("a", "btn small" + (ehWa ? " primary" : ""), ehWa ? "Chamar no WhatsApp" : "Ligar");
    if (ehWa) {
      principal.href = "https://wa.me/" + c.numero + "?text=" +
        encodeURIComponent("Olá! Vim pelo site da Vecxo Barbearia.");
      principal.target = "_blank";
      principal.rel = "noopener";
    } else {
      principal.href = u.linkTelefone(c.numero);
    }
    var copiar = u.criar("button", "btn small", "Copiar");
    copiar.type = "button";
    copiar.setAttribute("data-copy-target", numero.id);
    copiar.setAttribute("aria-label", "Copiar número " + c.exibicao);
    acoes.appendChild(principal);
    acoes.appendChild(copiar);

    li.appendChild(info);
    li.appendChild(acoes);
    lista.appendChild(li);
  });

  function selecionarTexto(no) {
    var faixa = document.createRange();
    faixa.selectNodeContents(no);
    var selecao = window.getSelection();
    selecao.removeAllRanges();
    selecao.addRange(faixa);
  }

  document.addEventListener("click", function (e) {
    var botao = e.target.closest("[data-copy-target]");
    if (!botao) return;

    var no = $(botao.getAttribute("data-copy-target"));
    var texto = no.textContent;
    var copiou = function () { u.aviso("Copiado"); };
    /* Se a área de transferência moderna não existir ou for negada (acontece em alguns aplicativos),
       seleciona o texto e tenta o comando antigo de copiar; só pede para copiar à mão se ele também falhar. */
    var falhou = function () {
      selecionarTexto(no);
      var copiado = false;
      try { copiado = document.execCommand("copy"); } catch (erro) { copiado = false; }
      u.aviso(copiado ? "Copiado" : "Texto selecionado, copie com o menu do aparelho");
    };

    try { navigator.clipboard.writeText(texto).then(copiou, falhou); } catch (erro) { falhou(); }
  });
})(window.Navalha);
