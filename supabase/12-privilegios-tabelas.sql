-- ==========================================================
-- Vecxo Barbearia · 12 · Tira privilégios de tabela que a API nunca usa
-- Cole no SQL Editor do Supabase e clique em Run. Pode rodar mais de uma vez.
-- Não mexe em dados, em políticas nem em leitura/gravação normais do site e do painel.
--
-- Por quê: toda tabela nasce dando TRUNCATE, TRIGGER e REFERENCES aos papéis da API (anon e authenticated).
-- TRUNCATE ignora as regras de linha (RLS): quem o tivesse esvaziaria a tabela inteira. A API pública não
-- oferece TRUNCATE, então não era explorável por ela, mas não há motivo para deixar essa porta aberta.
-- O servidor (service_role) continua com tudo o que já tinha.
-- ==========================================================

revoke truncate, references, trigger on all tables in schema public from anon, authenticated;

-- Tabelas que forem criadas depois também não nascem com esses três privilégios
alter default privileges in schema public revoke truncate, references, trigger on tables from anon, authenticated;
