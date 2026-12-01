-- ===================================================================
-- Demo customers for identity_db.
--
-- Run this AFTER schema-only.sql, connected to "identity_db".
--
-- The password for every one of them is "Password123!". The hash is a
-- bcrypt cost-12 hash, which is what the identity service expects.
--
-- The timestamps are relative to the moment you run this.
-- ===================================================================

INSERT INTO users (id, email, password_hash, full_name, role, status, created_at, updated_at)
 VALUES ('e69d2bae-1b06-44c8-a8ba-1b3d93e4eb67',
         'dana@example.com',
         '$2a$12$uITujO2pOzfTWmPU0z9xM.PmzalWpRaJroK9j8Y811tb1Eu3LwzFm',
         'Dana Customer',
         'customer',
         'active',
         now() - interval '1 days',
         now() - interval '1 days');
INSERT INTO users (id, email, password_hash, full_name, role, status, created_at, updated_at)
 VALUES ('d965b0a5-5ff7-4733-a2d6-05e2ee63e34b',
         'sam@example.com',
         '$2a$12$srIKIRhhNPyE4g2ajk2cbuuRAfvqXcl/l24xB2IrnsCwkiLNsUZne',
         'Sam Agent',
         'agent',
         'active',
         now() - interval '1 days',
         now() - interval '1 days');
INSERT INTO users (id, email, password_hash, full_name, role, status, created_at, updated_at)
 VALUES ('24d451f9-d8cc-4811-8461-a580ae949895',
         'admin@example.com',
         '$2a$12$NodI/WH96ExeX6ebBGCKguOmAVDQ0AaKJPPpne9iWLZ4axZVXZ.4i',
         'Admin User',
         'admin',
         'active',
         now() - interval '1 days',
         now() - interval '1 days');
INSERT INTO users (id, email, password_hash, full_name, role, status, created_at, updated_at)
 VALUES ('5a02b3d3-c534-4581-a178-22f708548e9e',
         'suspended@example.com',
         '$2a$12$BlFA4KU7tMNGqlfbX0WBqu3YyhXnJ/v5kZFZg1sV.Y901Wmwt/3J2',
         'Suspended Customer',
         'customer',
         'suspended',
         now() - interval '0 days',
         now() - interval '0 days');
