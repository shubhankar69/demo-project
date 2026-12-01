# Setting up a target machine

How to run the three services on a machine that already has Node, PostgreSQL
and the Nest CLI, but none of this project.

Everything here assumes a Linux or macOS shell. On Windows, the same steps
work in Git Bash or WSL; the only difference is that `psql` and `node` may
need their full path.

The short version:

```bash
# 1. Copy the project across, without node_modules or dist.
# 2. Create the two databases and the role.
# 3. Write the environment files.
# 4. Install, build, migrate and seed.
# 5. Start four processes.
```

`infra/setup-target.sh` does steps 2 to 4 in one command. The manual steps
are below, and they are what the script runs.

---

## 0. What to copy, and what to leave behind

Copy the whole project folder **except** `node_modules`, `dist` and
`src/generated`:

```bash
# from the machine the project is on
rsync -a --exclude node_modules --exclude dist --exclude 'src/generated' \
      --exclude '*.tsbuildinfo' \
      primerica-demo-project/ target-host:/opt/primerica-demo-project/
```

| Folder | Copy it? | Why |
|---|---|---|
| `apps/`, `packages/`, `infra/`, `docs/` | Yes | The source. |
| `package.json`, `package-lock.json`, `tsconfig.base.json` | Yes | The workspace wiring. |
| `node_modules/` | **No** | The Prisma query engine is a native binary. One copied from another machine is for that machine's operating system and will not run. `npm install` puts the right one there. |
| `dist/` | **No** | A build artefact. It is rebuilt on the target. |
| `src/generated/` | **No** | The generated Prisma client. `prisma generate` makes it. |
| `.env` files | Optional | They are copied if present. The setup script rewrites them. |

If the target has no route to the npm registry, see
[No network access](#no-network-access-to-the-npm-registry).

---

## 1. Check the toolchain

```bash
node -v    # must be 20 or newer
npm -v
psql --version
```

Node 20 is the floor. The services use the built-in `fetch`, and the
aggregator's HTTP client aborts on a deadline with `AbortController`. Node 18
will not do.

**Do not use the global `nest` command.** The project pins its own Nest CLI
in `node_modules`, and `npm run build` and `npm run start:dev` use it. A
global Nest CLI of a different major version compiles the project with the
wrong settings and misses `tsconfig.build.json`.

---

## 2. Create the role and the two databases

The identity service owns `identity_db`. The payment service owns
`payment_db`. The aggregator connects to neither — it stores nothing.

### If the machine has no `psql`

There is plain SQL for the whole thing. Copy these files to the machine and
paste them into whatever console the PostgreSQL is reached through:

| File | What it is | Where it runs |
|---|---|---|
| `infra/postgres/schema-only.sql` | The role, the two databases and both schemas | Part 1 against `postgres`, Part 2 against `identity_db`, Part 3 against `payment_db` |
| `infra/postgres/seed-identity.sql` | The four demo customers | `identity_db` |
| `infra/postgres/seed-payment.sql` | The transaction history and its event trails | `payment_db` |

The schema file is split into parts on purpose, because `CREATE DATABASE`
cannot run inside a transaction block and most consoles run a whole script in
one. Run the two `CREATE DATABASE` statements on their own. The seed files
are optional — without them the services start and sign in works, there is
just no history to look at.

The timestamps in the seed files are relative to the moment you run them, so
the history always reads as "the last seven months" rather than as a fixed
date.

### The credentials are yours to choose

`primerica` / `primerica` is only the development default. **Use whatever
credentials that machine's PostgreSQL actually has.** Two ways:

**Path A — use a role that already exists there.** Skip the SQL below and
point the connection strings straight at it:

```
DATABASE_URL=postgres://<existing-user>:<existing-password>@<host>:5432/identity_db
```

The role needs to be able to create tables in both databases. If it is not
the owner of them, ask whoever administers that PostgreSQL to run
`CREATE DATABASE identity_db OWNER <role>` and the same for `payment_db`,
or to grant the role the rights it needs.

**Path B — create a dedicated role for the demo.** Run this as a
PostgreSQL superuser, with whatever name and password you want:

```bash
psql -h localhost -U postgres -d postgres \
  -v role_name=primerica -v role_password=primerica \
  -v identity_db=identity_db -v payment_db=payment_db \
  -f infra/postgres/provision-local.sql
```

That creates the role and both databases. The role is the owner of both, so
it can create the tables in them.

Whichever path you take, the same values then go in the `.env` files — see
step 3.

### A password with special characters

A password containing `@`, `:`, `/`, `?`, `#` or `&` breaks a Postgres
connection string unless it is URL-encoded. The setup script encodes it for
you. If you write the `.env` files by hand, encode it first:

```bash
node -p "encodeURIComponent('S3cret@Pass')"   # S3cret%40Pass
```

```
DATABASE_URL=postgres://app_rw:S3cret%40Pass@db.internal:5432/identity_db
```

**The identity schema needs two extensions**, `citext` and `pgcrypto`:

```bash
psql -h localhost -U postgres -d identity_db -c 'CREATE EXTENSION IF NOT EXISTS citext;'
psql -h localhost -U postgres -d identity_db -c 'CREATE EXTENSION IF NOT EXISTS pgcrypto;'
```

Do this **before** the migration, not after. `citext` and `pgcrypto` are
trusted extensions on PostgreSQL 13 and newer, so the database owner can
install them without being a superuser — but some managed PostgreSQL
services do not allow it, and installing them up front means the migration
finds them already there.

If the migration fails with `permission denied to create extension`, run the
two commands above as a superuser and run the migration again. It is written
with `IF NOT EXISTS`, so it will apply cleanly.

---

## 3. Write the environment files

Each service reads its configuration from the environment. Copy each
`.env.example` to `.env` and set the values:

```bash
cp apps/identity-service/.env.example  apps/identity-service/.env
cp apps/payment-service/.env.example   apps/payment-service/.env
cp apps/aggregator-service/.env.example apps/aggregator-service/.env
```

### The one thing that must match

**`JWT_SECRET` has to be byte-for-byte identical in all three services.**

```bash
# Generate one, and put the same value in all three files.
node -p "require('crypto').randomBytes(32).toString('hex')"
```

If they disagree, the access token is rejected at the first internal hop.
The symptom is a `401` on every call that needs a token, including sign-in,
which looks like a wrong password and is not.

### `apps/identity-service/.env`

| Variable | Value |
|---|---|
| `PORT` | `3001` |
| `DATABASE_URL` | `postgres://primerica:primerica@localhost:5432/identity_db` |
| `JWT_SECRET` | the shared secret |
| `JWT_TTL` | `15m` |
| `REFRESH_TTL` | `7d` |
| `BCRYPT_ROUNDS` | `12` |

### `apps/payment-service/.env`

| Variable | Value |
|---|---|
| `PORT` | `3002` |
| `DATABASE_URL` | `postgres://primerica:primerica@localhost:5432/payment_db` |
| `IDENTITY_DATABASE_URL` | `postgres://primerica:primerica@localhost:5432/identity_db` |
| `JWT_SECRET` | the shared secret |
| `GATEWAY_BASE_URL` | `http://localhost:3003` |
| `GATEWAY_MODE` | `mock` |
| `GATEWAY_TIMEOUT_MS` | `3000` |
| `GATEWAY_MAX_RETRIES` | `2` |

`IDENTITY_DATABASE_URL` is read by the **seed script only**, to find the
customer ids. The service itself never connects to `identity_db`.

### `apps/aggregator-service/.env`

| Variable | Value |
|---|---|
| `PORT` | `3000` |
| `JWT_SECRET` | the shared secret |
| `IDENTITY_BASE_URL` | `http://localhost:3001` |
| `PAYMENT_BASE_URL` | `http://localhost:3002` |
| `IDENTITY_TIMEOUT_MS` | `3000` |
| `PAYMENT_TIMEOUT_MS` | `5000` |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:5173` — only matters if the web app runs there too |
| `RATE_LIMIT_ENABLED` | `true` |

**The aggregator has no `DATABASE_URL`.** It holds no database and no
session store.

---

## 4. Install, build, migrate and seed

```bash
cd /opt/primerica-demo-project

npm install
npm run build

npm run prisma:deploy --workspace @demo/identity-service
npm run prisma:deploy --workspace @demo/payment-service

npm run seed
```

**Both `npm install` and `npm run build` are needed.** `npm install` runs the
`postinstall` hook, which builds the three shared packages — `contracts`,
`platform` and `mock-gateway` — and generates the Prisma clients. It does
*not* build the three services: they are built by `npm run build`, and without
it there is no `dist` for them to run from, which shows up as
`Cannot find module .../dist/main.js`.

If the folder was copied from another machine, clear the stale build state
first. A `tsconfig.tsbuildinfo` file tells TypeScript the output is already
up to date, so it emits nothing:

```bash
find apps packages -name '*.tsbuildinfo' -not -path '*/node_modules/*' -delete
```

`npm run seed` runs the identity seed and then the payment seed, in that
order, because the payment history references user ids the identity seed
creates. It loads:

| Account | Role | Data |
|---|---|---|
| `dana@example.com` | customer | 25 transactions, spread over seven months |
| `sam@example.com` | agent | 6 transactions |
| `admin@example.com` | admin | 4 transactions |
| `suspended@example.com` | suspended customer | none — signing in answers `403` |

All four have the password `Password123!`.

The seed is idempotent. Re-running it replaces the history rather than
adding to it, and `npm run seed:reset` clears the demo accounts completely
first — that is how you put the demo back to a known state after clicking
around in it.

---

## 5. Start the four processes

There are four, not three. The **mock gateway** is the card processor: the
payment service calls it to charge the card, and without it every payment
fails with `502 UPSTREAM_ERROR`.

```bash
# 1. the card gateway, on :3003
npm run start:gateway

# 2. the identity service, on :3001
npm run start:prod --workspace @demo/identity-service

# 3. the payment service, on :3002
npm run start:prod --workspace @demo/payment-service

# 4. the aggregator, on :3000
npm run start:prod --workspace @demo/aggregator-service
```

`npm run start:gateway` is `node packages/mock-gateway/dist/main.js` run from
the package's own folder. The `dist` is built by `npm install` — see step 4.

`npm run start:prod` runs the built code in `dist`. Use
`npm run start:dev` instead while you are changing things — it watches and
rebuilds.

The order matters only in that the gateway should be up before the payment
service takes its first payment. The services themselves do not check their
dependencies at boot.

**If you want a real card processor instead of the mock**, set
`GATEWAY_MODE=stripe` and `STRIPE_SECRET_KEY` on the payment service, and
do not run the mock gateway. The `StripeGateway` implementation has never
been run against the live API, so test it before you rely on it.

### Running them as services

On a machine with systemd, a unit per process:

```ini
# /etc/systemd/system/primerica-aggregator.service
[Unit]
Description=Primerica demo aggregator
After=network.target

[Service]
Type=simple
WorkingDirectory=/opt/primerica-demo-project
ExecStart=/usr/bin/node apps/aggregator-service/dist/main.js
Environment=NODE_ENV=production
EnvironmentFile=/opt/primerica-demo-project/apps/aggregator-service/.env
Restart=always

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable --now primerica-aggregator
```

`EnvironmentFile` reads the `.env` file, so the same configuration file
does the job for systemd and for a shell.

---

## 6. Check it works

```bash
curl http://localhost:3001/health   # {"status":"ok","service":"identity-service",...}
curl http://localhost:3002/health   # {"status":"ok","service":"payment-service",...}
curl http://localhost:3000/health   # {"status":"ok","service":"aggregator-service",...}
```

Then sign in through the aggregator and read the demo data back:

```bash
TOKEN=$(curl -s -X POST http://localhost:3000/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"dana@example.com","password":"Password123!"}' \
  | sed -n 's/.*"accessToken":"\([^"]*\)".*/\1/p')

curl -s http://localhost:3000/api/v1/me -H "Authorization: Bearer $TOKEN"
curl -s http://localhost:3000/api/v1/payments?limit=5 -H "Authorization: Bearer $TOKEN"
```

You should see the aggregate envelope with `data`, `meta`, `partial` and
`services`, and the seeded transactions.

---

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Every signed-in call answers `401`, including sign-in | The `JWT_SECRET` values differ between the services | Make all three identical and restart them |
| `psql: fe_sendauth: no password supplied` | The superuser needs a password | Pass `--db-superuser-password`, or set `PGPASSWORD` |
| `permission denied to create extension "citext"` | The extensions are not installed and the role cannot install them | Install them as a superuser first — see step 2 |
| `Cannot find module .../generated/client` | The Prisma client was not generated | `npm run prisma:generate --workspaces --if-present` |
| `schema-engine-windows.exe` errors on Linux | `node_modules` was copied from a Windows machine | Delete `node_modules` and run `npm install` again |
| Every payment answers `502 UPSTREAM_ERROR` | The mock gateway is not running | Start `packages/mock-gateway/dist/main.js` |
| `EADDRINUSE` on 3000, 3001 or 3002 | Something else holds the port | Stop it, or change `PORT` and the matching `*_BASE_URL` |
| `prisma migrate deploy` says the database does not exist | The databases were not created | Run step 2 |

---

## No network access to the npm registry

`npm install` needs the registry, and `prisma generate` downloads the query
engine for the target's platform.

If the target has no route to the registry, copy the following from a
machine with the same operating system and architecture:

- `node_modules/` — including `@prisma/engines` and `.prisma`
- the npm cache, or a tarball from `npm pack`

Then run `npm install --offline` and `npm run prisma:generate`.

The important thing is that the Prisma engine matches the **target's**
operating system. An engine copied from Windows will not run on Linux.

---

## The script

All of steps 2 to 4 in one command:

```bash
./infra/setup-target.sh \
  --db-host localhost \
  --db-port 5432 \
  --db-user primerica \
  --db-password primerica \
  --db-superuser postgres \
  --db-superuser-password 'the-postgres-password'
```

| Argument | Default | What it does |
|---|---|---|
| `--db-host` | `localhost` | Where PostgreSQL is |
| `--db-port` | `5432` | |
| `--db-user` | `primerica` | The role the services connect as |
| `--db-password` | `primerica` | URL-encoded for you |
| `--db-superuser` | `postgres` | The role that creates the databases |
| `--db-superuser-password` | empty | |
| `--jwt-secret` | generated, or the one already in place | Shared by all three services |
| `--gateway-url` | `http://localhost:3003` | |
| `--cors-origins` | `http://localhost:5173` | |
| `--psql` | `psql` | The full path, if it is not on the path |
| `--skip-db` | no | The databases already exist |
| `--skip-seed` | no | Do not load the demo data |
| `--reset-seed` | no | Clear the demo accounts first |

## Without `psql` and without the script

If the machine has neither `psql` nor the Node toolchain, use the raw SQL
files directly:

```bash
# Copy these to the machine.
infra/postgres/schema-only.sql
infra/postgres/seed-identity.sql
infra/postgres/seed-payment.sql
```

Then, in the console:

1. Connect to `postgres` and run Part 1 of `schema-only.sql`. Run the two
   `CREATE DATABASE` statements **on their own** — they cannot run inside a
   transaction.
2. Connect to `identity_db` and run Part 2, then `seed-identity.sql`.
3. Connect to `payment_db` and run Part 3, then `seed-payment.sql`.

The migrations are in those files. The service still runs `prisma migrate
deploy` at start-up if you build it, and it finds the schema already there
and does nothing.

`infra/postgres/export-sql.mjs` regenerates the two seed files from a
database that already has the demo data in it, if you ever need them again:

```bash
node infra/postgres/export-sql.mjs
```

An example with the other machine's own credentials, and an existing role:

```bash
./infra/setup-target.sh \
  --db-host db.internal.acme \
  --db-port 5432 \
  --db-user app_rw \
  --db-password 'S3cret@Pass' \
  --db-superuser postgres \
  --db-superuser-password 'the-postgres-password'
```
