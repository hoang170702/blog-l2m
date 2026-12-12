#!/usr/bin/env bash
# Fails when the production database is missing a migration from supabase/migrations, so CI never
# deploys a frontend that queries a table or column production does not have yet.
#
#   SUPABASE_DB_URL='postgresql://...' scripts/check-migrations-applied.sh
#
# SUPABASE_DB_URL is a connection string to the production database (session pooler, port 5432).
# It only needs to read supabase_migrations.schema_migrations; a read-only role is enough (README).
# Without SUPABASE_DB_URL the check is skipped with a warning, so the workflow still runs before
# the secret is added.
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ -z "${SUPABASE_DB_URL:-}" ]]; then
  echo "::warning::SUPABASE_DB_URL is not set: skipped the check that production has every migration."
  exit 0
fi

local_versions=$(find supabase/migrations -maxdepth 1 -name '*.sql' -printf '%f\n' | cut -d_ -f1 | sort)
remote_versions=$(psql "$SUPABASE_DB_URL" --no-psqlrc -At -v ON_ERROR_STOP=1 \
  -c 'select version from supabase_migrations.schema_migrations' | sort)

missing=$(comm -23 <(echo "$local_versions") <(echo "$remote_versions"))
if [[ -n "$missing" ]]; then
  echo "::error::Production is missing these migrations. Run 'npx supabase db push' before deploying:"
  echo "$missing"
  exit 1
fi
echo "Production has all $(echo "$local_versions" | wc -l) migrations."
