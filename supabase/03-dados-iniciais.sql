-- ==========================================================
-- Vecxo Barbearia · 03 · Dados iniciais (os mesmos do site hoje)
-- Rode DEPOIS do 02. Depois ajuste tudo pelo painel do administrador.
-- Contato e endereço começam VAZIOS de propósito: preencha os dados oficiais pelo painel.
-- Os preços e serviços abaixo ainda são exemplos. Os dois WhatsApp dos barbeiros são reais.
-- ==========================================================

insert into public.configuracao (id, email, instagram, endereco, referencia, fuso_horario) values
  (1, '', '', '', '', 'America/Porto_Velho')
on conflict (id) do nothing;

-- Nenhum contato fica como "principal": quem recebe os agendamentos é escolhido no painel.
insert into public.contatos (rotulo, tipo, numero, exibicao, principal, ordem)
select v.* from (values
  ('Julio Cezar', 'whatsapp', '5569992736701', '(69) 99273-6701', false, 1),
  ('Alves',       'whatsapp', '556984159277',  '(69) 8415-9277',  false, 2)
) as v(rotulo, tipo, numero, exibicao, principal, ordem)
where not exists (select 1 from public.contatos c where c.numero = v.numero);

insert into public.horarios (dia_semana, abre, fecha) values
  (0, null, null), (1, 9, 19), (2, 9, 19), (3, 9, 19), (4, 9, 19), (5, 9, 19), (6, 8, 17)
on conflict (dia_semana) do nothing;

insert into public.categorias (id, nome, ordem) values
  ('cabelo', 'Cabelo', 1), ('barba', 'Barba', 2), ('combo', 'Combos', 3)
on conflict (id) do nothing;

insert into public.servicos (id, nome, categoria, descricao, duracao_min, preco, ordem) values
  ('corte',       'Corte masculino',              'cabelo', 'Tesoura e máquina, com acabamento na navalha.',          40, 45, 1),
  ('degrade',     'Degradê',                      'cabelo', 'Degradê baixo, médio ou alto, no estilo que você escolher.', 45, 50, 2),
  ('infantil',    'Corte infantil',               'cabelo', 'Para crianças de 3 a 12 anos.',                          30, 35, 3),
  ('barba',       'Barba',                        'barba',  'Toalha quente, navalha e finalização com balm.',         30, 35, 4),
  ('sobrancelha', 'Sobrancelha',                  'barba',  'Alinhamento na navalha ou pinça.',                       10, 15, 5),
  ('pigmentacao', 'Pigmentação de barba',         'barba',  'Preenche falhas e realça o contorno.',                   30, 40, 6),
  ('combo',       'Corte + barba',                'combo',  'Corte completo e barba na mesma sessão.',                70, 75, 7),
  ('combo-sob',   'Corte + barba + sobrancelha',  'combo',  'O pacote completo, do cabelo ao contorno.',              80, 85, 8)
on conflict (id) do nothing;

insert into public.barbeiros (id, nome, funcao, bio, especialidades, dias, ordem) values
  ('julio-cezar', 'Julio Cezar', 'Barbeiro', 'Atendimento com hora marcada e cuidado em cada detalhe, do corte ao acabamento.', array['Corte','Barba'], 'Seg a sáb', 1),
  ('cayna',       'Alves',       'Barbeiro', 'Atendimento com hora marcada e cuidado em cada detalhe, do corte ao acabamento.', array['Corte','Barba'], 'Seg a sáb', 2)
on conflict (id) do nothing;
