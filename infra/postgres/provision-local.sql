-- Provisions the demo roles and databases on a PostgreSQL instance that is
-- already running on this machine, for developers who do not have Docker.
--
-- Run it as a superuser:
--   psql -h localhost -U postgres -d postgres -f infra/postgres/provision-local.sql
--
-- The names can be changed with psql variables:
--   psql -h localhost -U postgres -d postgres \
--     -v role_name=primerica -v role_password=primerica \
--     -v identity_db=identity_db -v payment_db=payment_db \
--     -f infra/postgres/provision-local.sql
--
-- The Docker path does not need this file: infra/postgres/init/01-create-databases.sql
-- runs automatically on first start of the container.
--
-- Everything is written with \gexec rather than in a DO block, because psql
-- does not substitute its variables inside a dollar-quoted string.

-- The defaults, so the file works on its own.
\if :{?role_name}
\else
  \set role_name primerica
\endif
\if :{?role_password}
\else
  \set role_password primerica
\endif
\if :{?identity_db}
\else
  \set identity_db identity_db
\endif
\if :{?payment_db}
\else
  \set payment_db payment_db
\endif

-- The role the services connect as. It may create databases, but it is not
-- a superuser: it cannot read the other role's database.
SELECT format(
    'CREATE ROLE %I LOGIN PASSWORD %L CREATEDB',
    :'role_name', :'role_password'
)
WHERE NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = :'role_name')
\gexec

-- Each service owns one database and may only use that one. The aggregator
-- connects to neither.
SELECT format('CREATE DATABASE %I OWNER %I', :'identity_db', :'role_name')
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = :'identity_db')
\gexec

SELECT format('CREATE DATABASE %I OWNER %I', :'payment_db', :'role_name')
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = :'payment_db')
\gexec
