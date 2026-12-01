#!/usr/bin/env bash
#
# Provisions a machine to run the three services.
#
# It creates the two databases and the role, writes the environment files,
# applies the migrations and loads the demo data. It is idempotent: running
# it again does the same thing to the same result.
#
#   ./infra/setup-target.sh --db-host localhost --db-password primerica
#
# The manual equivalent of every step is in infra/SETUP-TARGET.md.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# --- the defaults -------------------------------------------------------

DB_HOST="localhost"
DB_PORT="5432"
DB_NAME="identity_db"
DB_PAYMENT_NAME="payment_db"
DB_USER="primerica"
DB_PASSWORD="primerica"
DB_SUPERUSER="postgres"
DB_SUPERUSER_PASSWORD=""
PSQL="psql"
JWT_SECRET=""
GATEWAY_BASE_URL="http://localhost:3003"
CORS_ORIGINS="http://localhost:5173,http://localhost:4173"
SKIP_DB="no"
SKIP_SEED="no"
RESET_SEED="no"

# --- the arguments ------------------------------------------------------

while [[ $# -gt 0 ]]; do
  case "$1" in
    --db-host) DB_HOST="$2"; shift 2 ;;
    --db-port) DB_PORT="$2"; shift 2 ;;
    --db-user) DB_USER="$2"; shift 2 ;;
    --db-password) DB_PASSWORD="$2"; shift 2 ;;
    --db-superuser) DB_SUPERUSER="$2"; shift 2 ;;
    --db-superuser-password) DB_SUPERUSER_PASSWORD="$2"; shift 2 ;;
    --jwt-secret) JWT_SECRET="$2"; shift 2 ;;
    --gateway-url) GATEWAY_BASE_URL="$2"; shift 2 ;;
    --cors-origins) CORS_ORIGINS="$2"; shift 2 ;;
    --psql) PSQL="$2"; shift 2 ;;
    --skip-db) SKIP_DB="yes"; shift ;;
    --skip-seed) SKIP_SEED="yes"; shift ;;
    --reset-seed) RESET_SEED="yes"; shift ;;
    -h|--help)
      sed -n '2,20p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
      exit 0 ;;
    *) echo "unknown argument: $1" >&2; exit 1 ;;
  esac
done

step() { printf '\n\033[1m==> %s\033[0m\n' "$1"; }
note() { printf '    %s\n' "$1"; }

# --- 1. the toolchain ---------------------------------------------------

step "Checking the toolchain"

if ! command -v node >/dev/null 2>&1; then
  echo "    node is not on the path. Node 20 or newer is required." >&2
  exit 1
fi

NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [[ "$NODE_MAJOR" -lt 20 ]]; then
  echo "    node $(node -v) is too old. Node 20 or newer is required." >&2
  exit 1
fi
note "node $(node -v), npm $(npm -v)"

if ! command -v npm >/dev/null 2>&1; then
  echo "    npm is not on the path." >&2
  exit 1
fi

# --- 2. the databases ---------------------------------------------------

if [[ "$SKIP_DB" == "yes" ]]; then
  step "Skipping the database step"
else
  step "Creating the role and the two databases"

  export PGPASSWORD="$DB_SUPERUSER_PASSWORD"
  # -w means psql never prompts. A prompt on a machine with no terminal
  # would hang the script instead of failing.
  SUPERUSER_ARGS=(-h "$DB_HOST" -p "$DB_PORT" -U "$DB_SUPERUSER" -d postgres -w -v ON_ERROR_STOP=1)

  if ! command -v "$PSQL" >/dev/null 2>&1; then
    echo "    psql is not on the path. Pass --psql /full/path/to/psql, or" >&2
    echo "    create the role and the databases by hand with" >&2
    echo "    infra/postgres/provision-local.sql" >&2
    exit 1
  fi

  if ! "$PSQL" "${SUPERUSER_ARGS[@]}" -c 'SELECT 1' >/dev/null 2>&1; then
    echo "    cannot connect to ${DB_HOST}:${DB_PORT} as the superuser '${DB_SUPERUSER}'." >&2
    echo "    Pass --db-superuser and --db-superuser-password, or create the" >&2
    echo "    role and the databases by hand with:" >&2
    echo "      psql -h ${DB_HOST} -p ${DB_PORT} -U ${DB_SUPERUSER} -d postgres \\" >&2
    echo "        -f infra/postgres/provision-local.sql" >&2
    echo "    and then run this script again with --skip-db." >&2
    exit 1
  fi

  # The role and the databases come from the file that already holds the
  # schema the services expect.
  "$PSQL" "${SUPERUSER_ARGS[@]}" \
    -v role_name="$DB_USER" -v role_password="$DB_PASSWORD" \
    -v identity_db="$DB_NAME" -v payment_db="$DB_PAYMENT_NAME" \
    -f infra/postgres/provision-local.sql

  note "role $DB_USER, databases $DB_NAME and $DB_PAYMENT_NAME"

  # The identity migration needs two extensions. They are trusted extensions
  # on PostgreSQL 13 and newer, so the database owner can install them, but
  # some managed PostgreSQL services do not allow it. Installing them here,
  # as the superuser, means the migration finds them already there.
  step "Installing the extensions the identity schema needs"

  for extension in citext pgcrypto; do
    "$PSQL" "${SUPERUSER_ARGS[@]}" -d "$DB_NAME" \
      -c "CREATE EXTENSION IF NOT EXISTS \"$extension\";" >/dev/null \
      && note "$extension is in place" \
      || note "$extension could not be installed here. The migration may fail without it."
  done
  unset PGPASSWORD
fi

# --- 3. the environment files ------------------------------------------

step "Writing the environment files"

# One secret for all three services. If the services disagree on it, every
# token is rejected at the first internal hop.
if [[ -z "$JWT_SECRET" ]]; then
  if [[ -f apps/identity-service/.env ]]; then
    JWT_SECRET="$(grep -E '^JWT_SECRET=' apps/identity-service/.env | head -1 | cut -d= -f2-)"
  fi
fi
if [[ -z "$JWT_SECRET" ]]; then
  JWT_SECRET="$(node -p "require('crypto').randomBytes(32).toString('hex')")"
  note "generated a new JWT secret"
else
  note "reusing the JWT secret that is already in place"
fi

# The connection string. The user and the password are URL-encoded, because
# a password with an @ or a : in it would otherwise break the string.
ENCODED_USER="$(node -p "encodeURIComponent(process.argv[1])" "$DB_USER")"
ENCODED_PASSWORD="$(node -p "encodeURIComponent(process.argv[1])" "$DB_PASSWORD")"

IDENTITY_URL="postgres://${ENCODED_USER}:${ENCODED_PASSWORD}@${DB_HOST}:${DB_PORT}/${DB_NAME}"
PAYMENT_URL="postgres://${ENCODED_USER}:${ENCODED_PASSWORD}@${DB_HOST}:${DB_PORT}/${DB_PAYMENT_NAME}"

# write_env <service> <KEY=value>...
write_env() {
  local service="$1"; shift
  local source="apps/${service}/.env.example"
  local target="apps/${service}/.env"

  if [[ ! -f "$source" ]]; then
    echo "    ${source} is missing." >&2
    exit 1
  fi

  cp "$source" "$target"

  local pair key value
  for pair in "$@"; do
    key="${pair%%=*}"
    value="${pair#*=}"
    # A value may contain a slash, so the delimiter is a pipe. The .bak
    # suffix is the form both GNU sed and BSD sed accept.
    sed -i.bak "s|^${key}=.*|${key}=${value}|" "$target"
  done
  rm -f "${target}.bak"

  note "${target} is written"
}

write_env identity-service \
  "PORT=3001" \
  "DATABASE_URL=${IDENTITY_URL}" \
  "JWT_SECRET=${JWT_SECRET}"

write_env payment-service \
  "PORT=3002" \
  "DATABASE_URL=${PAYMENT_URL}" \
  "IDENTITY_DATABASE_URL=${IDENTITY_URL}" \
  "JWT_SECRET=${JWT_SECRET}" \
  "GATEWAY_BASE_URL=${GATEWAY_BASE_URL}"

write_env aggregator-service \
  "PORT=3000" \
  "JWT_SECRET=${JWT_SECRET}" \
  "IDENTITY_BASE_URL=http://localhost:3001" \
  "PAYMENT_BASE_URL=http://localhost:3002" \
  "CORS_ALLOWED_ORIGINS=${CORS_ORIGINS}"

# --- 4. the build -------------------------------------------------------

step "Installing the dependencies and building"

# The Prisma query engine is a native binary. If node_modules was copied
# from another machine, the binary in it is for that machine's operating
# system and will not run here. It is removed, so npm installs the right one.
NEEDS_INSTALL="no"
if [[ -d node_modules/@prisma/engines ]]; then
  case "$(uname -s)" in
    Linux|Darwin)
      if ls node_modules/@prisma/engines/ 2>/dev/null | grep -q 'schema-engine-windows'; then
        note "the Prisma engine in node_modules is for Windows. Removing it."
        rm -rf node_modules/@prisma/engines node_modules/.prisma
        NEEDS_INSTALL="yes"
      fi
      ;;
  esac
fi

if [[ ! -d node_modules || "$NEEDS_INSTALL" == "yes" ]]; then
  npm install
  note "dependencies installed"
else
  note "node_modules is already there. Run 'npm install' yourself if it is stale."
fi

# A build state file copied from another machine tells TypeScript that the
# output is up to date, so it emits nothing and the service has no dist to
# run. It is cleared before the build.
STALE=$(find apps packages -name '*.tsbuildinfo' -not -path '*/node_modules/*' -not -path '*/dist/*' 2>/dev/null | wc -l)
if [[ "$STALE" -gt 0 ]]; then
  note "clearing $STALE stale build state files"
  find apps packages -name '*.tsbuildinfo' -not -path '*/node_modules/*' -not -path '*/dist/*' -delete 2>/dev/null || true
fi

npm run build --workspace @demo/contracts
npm run build --workspace @demo/platform
npm run build --workspace @demo/mock-gateway
npm run prisma:generate --workspaces --if-present

# The three services are built here too. `npm install` does not build them,
# so without this there is no dist for them to run from.
npm run build --workspace @demo/identity-service
npm run build --workspace @demo/payment-service
npm run build --workspace @demo/aggregator-service

note "the shared packages, the mock gateway and the three services are built"

# --- 5. the schema ------------------------------------------------------

step "Applying the migrations"

if ! npm run prisma:deploy --workspace @demo/identity-service; then
  echo "" >&2
  echo "    The identity service could not reach ${DB_HOST}:${DB_PORT}." >&2
  echo "    Check that PostgreSQL is running, that the databases exist, and" >&2
  echo "    that the role '${DB_USER}' is allowed to connect from this machine." >&2
  echo "    The connection string it used was:" >&2
  echo "      ${IDENTITY_URL}" >&2
  exit 1
fi

if ! npm run prisma:deploy --workspace @demo/payment-service; then
  echo "" >&2
  echo "    The payment service could not reach ${DB_HOST}:${DB_PORT}." >&2
  echo "    The connection string it used was:" >&2
  echo "      ${PAYMENT_URL}" >&2
  exit 1
fi

note "the schema is in place"

# --- 6. the data --------------------------------------------------------

if [[ "$SKIP_SEED" == "yes" ]]; then
  step "Skipping the seed"
elif [[ "$RESET_SEED" == "yes" ]]; then
  step "Loading the demo data, clearing the demo accounts first"
  npm run seed --workspace @demo/identity-service
  npm run seed --workspace @demo/payment-service -- --reset
  note "the demo data is loaded"
else
  step "Loading the demo data"
  npm run seed --workspace @demo/identity-service
  npm run seed --workspace @demo/payment-service
  note "the demo data is loaded"
fi

# --- done ---------------------------------------------------------------

cat <<'EOF'

The machine is ready. Start the four processes, in this order:

  # 1. the card gateway. The payment service calls it.
  node packages/mock-gateway/dist/main.js

  # 2. the identity service, on :3001
  npm run start:prod --workspace @demo/identity-service

  # 3. the payment service, on :3002
  npm run start:prod --workspace @demo/payment-service

  # 4. the aggregator, on :3000
  npm run start:prod --workspace @demo/aggregator-service

Then check them:

  curl http://localhost:3001/health
  curl http://localhost:3002/health
  curl http://localhost:3000/health

EOF
