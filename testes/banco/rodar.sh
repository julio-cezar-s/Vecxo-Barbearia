#!/bin/bash
# Roda os testes do banco (regressão, segurança e concorrência) num PostgreSQL local descartável.
# Requisitos: PostgreSQL 14+ com btree_gist e pgcrypto. Use PGHOST/PGPORT/PGUSER para apontar o servidor.
# O banco "vx_teste" é APAGADO e recriado: nunca aponte para o banco de produção.
cd "$(dirname "$0")" || exit 1
DB=${DB:-vx_teste}
SUP=../../supabase
export PGOPTIONS="-c search_path=public,extensions"
PSQL="psql -X -q -v ON_ERROR_STOP=1"
$PSQL -d postgres -c "drop database if exists $DB" -c "create database $DB template template0 encoding 'UTF8' lc_collate 'C' lc_ctype 'C'" 2>/dev/null
$PSQL -d "$DB" -f stubs-supabase.sql 2>&1 | grep -v NOTICE
for f in 01-tabelas 02-seguranca 03-dados-iniciais 04-tempo-real 05-remover-exemplos 06-protecao-agendamento 07-vagas 08-avaliacoes 09-notificacoes 10-financeiro 11-resumo-avaliacoes 12-privilegios-tabelas 13-salvar-negocio 14-desempenho 15-fotos-profissionais 16-email-do-profissional 17-bloqueios; do
  $PSQL -d "$DB" -f "$SUP/$f.sql" 2>&1 | grep -v NOTICE
done

SAIDA=$(mktemp -d)
exec > >(tee "$SAIDA/log") 2>&1
psql -X -q -d "$DB" -f testes.sql > "$SAIDA/bruto.txt" 2>&1
grep -E "NOTICE:  (PASS|FAIL)|^===" "$SAIDA/bruto.txt" | sed -E 's/^.*NOTICE:  //'
# erros de execução dos próprios testes (menos o bloqueio esperado do trigger) contam como falha
grep -E "ERROR" "$SAIDA/bruto.txt" | grep -v "A configuração do negócio" | sed 's/^/FAIL | erro de execução: /'

echo "=== CONCORRENCIA"
chamar() { # ip barbeiro hora telefone [ficha]
  if [ -n "$5" ]; then F=", ficha => '$5'"; else F=""; fi
  psql -X -qAt -d "$DB" -c "select teste.ag($1, '$2', '$3'::time, '$4', 'Cliente $1', 'barba'$F)" 2>&1
}
limpar() { psql -X -qAt -d "$DB" -c "select teste.limpar()" >/dev/null; psql -X -qAt -d "$DB" -c "$1" >/dev/null; }
tel() { printf '699810%04d' "$1"; }
hora() { # índice 0..39 -> barbeiro e hora (30 em 30 min, 9:00-18:30)
  local b=$(( $1 / 20 )) h=$(( $1 % 20 )); local m=$(( 9*60 + h*30 ))
  [ $b -eq 0 ] && B=julio-cezar || B=cayna
  printf -v H '%02d:%02d' $((m/60)) $((m%60))
}
resumo() { # arquivo
  OK=$(cat "$1"/* | grep -c '"ok": true'); NOK=$(cat "$1"/* | grep -c '"ok": false')
  ERR=$(cat "$1"/* | grep -ciE 'error|erro:|deadlock|violates|null value')
}
chk() { if [ "$2" = "$3" ]; then echo "PASS | $1 (obtido $2)"; else echo "FAIL | $1 (esperado $3, obtido $2)"; fi; }
disparar() { # n funcao-que-gera-args  -> roda em paralelo
  local d=$(mktemp -d); local i
  for i in $(seq 1 "$1"); do ( $2 "$i" > "$d/$i" 2>&1 ) & done; wait; echo "$d"
}

# CC1: 20 pedidos simultâneos para o MESMO horário e barbeiro (IPs e telefones diferentes)
limpar "select 1"; args1() { chamar "$1" julio-cezar 10:00 "$(tel $1)"; }
D=$(disparar 20 args1); resumo "$D"
chk "CC1 mesmo horário/barbeiro, 20 simultâneos: 1 vence" "$OK" 1
chk "CC1 os outros 19 recebem 'indisponível' limpo" "$NOK" 19
chk "CC1 nenhum erro técnico/deadlock" "$ERR" 0
chk "CC1 só 1 linha no banco" "$(psql -X -qAt -d $DB -c "select count(*) from public.agendamentos")" 1

# CC2: 20 simultâneos "sem preferência" no mesmo horário: 2 barbeiros = 2 vencem
limpar "select 1"; args2() { chamar "$1" qualquer 10:00 "$(tel $1)"; }
D=$(disparar 20 args2); resumo "$D"
chk "CC2 sem preferência, 20 simultâneos: exatamente 2 vencem" "$OK" 2
chk "CC2 nenhum erro técnico/deadlock" "$ERR" 0
chk "CC2 barbeiros distintos" "$(psql -X -qAt -d $DB -c "select count(distinct barbeiro_id) from public.agendamentos")" 2

# CC3: mesmo telefone, 30 horários diferentes ao mesmo tempo, IPs diferentes: limite de 2 em aberto
limpar "select 1"; args3() { hora $(( $1 - 1 )); chamar "$1" "$B" "$H" 69992736701; }
D=$(disparar 30 args3); resumo "$D"
chk "CC3 mesmo telefone, 30 simultâneos: no máximo 2 em aberto" "$OK" 2
chk "CC3 nenhum erro técnico/deadlock" "$ERR" 0

# CC4: mesmo IP, 30 telefones/horários diferentes: limite de criações por IP (ajustado para 5)
limpar "update public.antispam_config set max_criados_ip_hora = 5"; args4() { hora $(( $1 - 1 )); chamar 77 "$B" "$H" "$(tel $1)"; }
D=$(disparar 30 args4); resumo "$D"
chk "CC4 mesmo IP, 30 simultâneos: exatamente 5 criados" "$OK" 5
chk "CC4 nenhum erro técnico/deadlock" "$ERR" 0

# CC5: a MESMA ficha usada em 10 pedidos simultâneos
limpar "select 1"; FICHA=$(psql -X -qAt -d $DB -c "select public.iniciar_agendamento()")
args5() { hora $(( $1 - 1 )); chamar "$1" "$B" "$H" "$(tel $1)" "$FICHA"; }; export FICHA
D=$(disparar 10 args5); resumo "$D"
chk "CC5 mesma ficha, 10 simultâneos: só 1 vence" "$OK" 1
chk "CC5 nenhum erro técnico/deadlock" "$ERR" 0

# CC6: limite geral (4/hora) com 30 simultâneos de IPs e telefones diferentes
limpar "update public.antispam_config set max_criados_geral_hora = 4"; args6() { hora $(( $1 - 1 )); chamar "$1" "$B" "$H" "$(tel $1)"; }
D=$(disparar 30 args6); resumo "$D"
chk "CC6 limite geral: exatamente 4 criados" "$OK" 4
chk "CC6 nenhum erro técnico/deadlock" "$ERR" 0

# CC7: estresse misto (60 pedidos, configuração padrão): invariantes do banco
limpar "select 1"; args7() { hora $(( ($1 - 1) % 40 )); chamar $(( ($1 % 9) + 1 )) "$B" "$H" "$(tel $(( ($1 % 25) + 1 )))"; }
D=$(disparar 60 args7); resumo "$D"
chk "CC7 estresse: nenhuma resposta com erro técnico/deadlock" "$ERR" 0
chk "CC7 estresse: linhas no banco = pedidos aceitos" "$(psql -X -qAt -d $DB -c "select count(*) from public.agendamentos")" "$OK"
chk "CC7 estresse: nenhum choque de horário por barbeiro" "$(psql -X -qAt -d $DB -c "select count(*) from public.agendamentos a join public.agendamentos b on a.id < b.id and a.barbeiro_id = b.barbeiro_id and tstzrange(a.inicio,a.fim) && tstzrange(b.inicio,b.fim) and a.status in ('pendente','confirmado') and b.status in ('pendente','confirmado')")" 0
chk "CC7 estresse: nenhum telefone com mais de 2 em aberto" "$(psql -X -qAt -d $DB -c "select count(*) from (select telefone from public.agendamentos group by 1 having count(*) > 2) q")" 0
limpar "select 1"

echo "=== RESULTADO"
sleep 0.3
P=$(grep -c '^PASS' "$SAIDA/log"); F=$(grep -c '^FAIL' "$SAIDA/log")
echo "PASS: $P   FAIL: $F"
[ "$F" -eq 0 ]
