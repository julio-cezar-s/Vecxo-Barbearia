/* ==========================================================
   CONFIGURAÇÃO DA BARBEARIA
   Edite aqui: contato, endereço, horários, preços e equipe.
   Contato e endereço: veja o bloco "DADOS OFICIAIS" logo abaixo.
   ========================================================== */
window.Navalha = window.Navalha || {};

/* ----------------------------------------------------------
   DADOS OFICIAIS (o único lugar para preencher contato e endereço)
   Campo vazio ("") = o site não mostra aquele item. Nada é inventado.
   Depois que o Supabase estiver ligado, o painel passa a mandar nestes dados;
   este arquivo vira a cópia de reserva (aba "Cópia de reserva" do painel).
   ---------------------------------------------------------- */
Navalha.config = {
  email: "",        // ex.: nome@dominio.com.br
  instagram: "",    // ex.: @usuario
  endereco: "",     // rua, número, bairro, cidade – UF, CEP (usado no botão do Google Maps)
  referencia: "",   // ponto de referência (opcional)
  fusoHorario: "America/Porto_Velho"
};

/* Telefones e WhatsApp exibidos no site.
   tipo: "whatsapp" ou "telefone". numero: só dígitos (WhatsApp com 55 + DDD).
   principal: true em UM WhatsApp = recebe os agendamentos do formulário.
   Sem nenhum "principal: true", o agendamento por WhatsApp fica desativado
   (o site nunca escolhe um número por conta própria).
   Para a recepção ou outro número oficial, acrescente uma linha igual às abaixo. */
Navalha.contatos = [
  { rotulo: "Julio Cezar", tipo: "whatsapp", numero: "5569992736701", exibicao: "(69) 99273-6701", principal: false },
  { rotulo: "Alves", tipo: "whatsapp", numero: "556984159277", exibicao: "(69) 8415-9277", principal: false }
];

/* Horário de funcionamento por dia da semana (0 = domingo ... 6 = sábado).
   [abre, fecha] em horas cheias. null = fechado. */
Navalha.horarios = {
  0: null,
  1: [9, 19],
  2: [9, 19],
  3: [9, 19],
  4: [9, 19],
  5: [9, 19],
  6: [8, 17]
};

Navalha.dias = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

Navalha.categorias = { todos: "Todos", cabelo: "Cabelo", barba: "Barba", combo: "Combos" };

/* min = duração em minutos, preco = valor em reais */
Navalha.servicos = [
  { id: "corte", nome: "Corte masculino", categoria: "cabelo", descricao: "Tesoura e máquina, com acabamento na navalha.", min: 40, preco: 45 },
  { id: "degrade", nome: "Degradê", categoria: "cabelo", descricao: "Degradê baixo, médio ou alto, no estilo que você escolher.", min: 45, preco: 50 },
  { id: "infantil", nome: "Corte infantil", categoria: "cabelo", descricao: "Para crianças de 3 a 12 anos.", min: 30, preco: 35 },
  { id: "barba", nome: "Barba", categoria: "barba", descricao: "Toalha quente, navalha e finalização com balm.", min: 30, preco: 35 },
  { id: "sobrancelha", nome: "Sobrancelha", categoria: "barba", descricao: "Alinhamento na navalha ou pinça.", min: 10, preco: 15 },
  { id: "pigmentacao", nome: "Pigmentação de barba", categoria: "barba", descricao: "Preenche falhas e realça o contorno.", min: 30, preco: 40 },
  { id: "combo", nome: "Corte + barba", categoria: "combo", descricao: "Corte completo e barba na mesma sessão.", min: 70, preco: 75 },
  { id: "combo-sob", nome: "Corte + barba + sobrancelha", categoria: "combo", descricao: "O pacote completo, do cabelo ao contorno.", min: 80, preco: 85 }
];

Navalha.barbeiros = [
  { id: "julio-cezar", nome: "Julio Cezar", funcao: "Barbeiro", bio: "Atendimento com hora marcada e cuidado em cada detalhe, do corte ao acabamento.", especialidades: ["Corte", "Barba"], dias: "Seg a sáb", foto: "imagens/barbeiros/julio-cezar.webp" },
  { id: "cayna", nome: "Alves", funcao: "Barbeiro", bio: "Atendimento com hora marcada e cuidado em cada detalhe, do corte ao acabamento.", especialidades: ["Corte", "Barba"], dias: "Seg a sáb", foto: "imagens/barbeiros/cayna.webp" }
];
