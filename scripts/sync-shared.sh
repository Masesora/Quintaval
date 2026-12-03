#!/usr/bin/env bash
# Copia a las Edge Functions (Deno) los módulos puros que comparten con Next.js.
# Ejecútalo tras cambiar lib/link-parser.ts.
set -euo pipefail
cd "$(dirname "$0")/.."
for f in link-parser; do
  { echo "// GENERADO desde lib/$f.ts por scripts/sync-shared.sh. No editar aquí."; cat "lib/$f.ts"; } > "supabase/functions/_shared/$f.ts"
done
