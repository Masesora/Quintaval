#!/usr/bin/env bash
# Crea una base de datos limpia en un PostgreSQL 16 local, aplica las
# migraciones en orden y ejecuta las pruebas de scripts/test-db/test_*.sql.
#   PGHOST=/tmp/pgt PGPORT=5499 scripts/test-db/run.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
DB=quintaval_test
export PGUSER=${PGUSER:-postgres}
psql -q -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists $DB" -c "create database $DB"
psql -q -v ON_ERROR_STOP=1 -d $DB -f scripts/test-db/stubs.sql
for f in supabase/migrations/*.sql; do
  echo "→ $f"
  psql -q -v ON_ERROR_STOP=1 -d $DB -f "$f" > /dev/null
done
for t in scripts/test-db/test_*.sql; do
  echo "→ $t"
  psql -q -v ON_ERROR_STOP=1 -d $DB -f "$t"
done
echo "OK"
