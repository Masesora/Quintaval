#!/usr/bin/env bash
# Genera los secretos de Quintaval. Guárdalos en un gestor de contraseñas:
# si pierdes VERIFY_PEPPER, los hashes anti-duplicado dejan de coincidir.
set -euo pipefail
echo "VERIFY_PEPPER=$(openssl rand -base64 48 | tr -d '\n')"
echo "VOTE_TOKEN_SECRET=$(openssl rand -base64 48 | tr -d '\n')"
