-- Runs once, on first start of an empty Postgres volume.
--
-- Creates the two logical databases. Each service connects to one of them and
-- may only use that one: identity_db belongs to the identity service and
-- payment_db belongs to the payment service. The aggregator connects to
-- neither.

CREATE DATABASE identity_db;
CREATE DATABASE payment_db;
