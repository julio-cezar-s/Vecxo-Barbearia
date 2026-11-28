-- ==========================================================
-- Vecxo Barbearia · 05 · Remove os dados de exemplo antigos (opcional)
-- Só precisa se você rodou uma versão antiga do 03. Apaga apenas os valores
-- de exemplo exatos; qualquer dado oficial que você já tenha cadastrado fica.
-- ==========================================================

delete from public.contatos
 where numero in ('5569999990000', '556934410000');

update public.configuracao set
  email      = case when email      = 'contato@vecxobarbearia.com.br' then '' else email end,
  instagram  = case when instagram  = '@vecxobarbearia' then '' else instagram end,
  endereco   = case when endereco   = 'Av. Cuiabá, 1234 – Centro, Cacoal – RO, 76963-000' then '' else endereco end,
  referencia = case when referencia = 'Ao lado da praça central, em frente à farmácia' then '' else referencia end
 where id = 1;
