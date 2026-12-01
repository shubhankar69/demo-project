-- ===================================================================
-- Demo transaction history for payment_db.
--
-- Run this AFTER schema-only.sql, connected to "payment_db".
--
-- 35 transactions for 3 accounts, with their event trails.
-- The user ids match the ones in seed-identity.sql, so the history belongs
-- to the demo customers.
--
-- The timestamps are relative to the moment you run this, so the history
-- always reads as "the last seven months" rather than as a fixed date.
-- ===================================================================

INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('ff755b5d-c5f2-49c3-913e-41c2a67f32b0',
         'e69d2bae-1b06-44c8-a8ba-1b3d93e4eb67',
         'fc0b1a4a-5d06-43b5-b1aa-eca5f20b258d',
         '8edb58a526ed50bbd8bee8cc3f110b6e076d4342334d0065ce6dd3ac5ec6b6b9',
         2599,
         'USD',
         'SUCCEEDED',
         'mock-stripe',
         'pi_mock_0012',
         'visa',
         '4242',
         NULL,
         NULL,
         now() - interval '1 days',
         now() - interval '1 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('ff9873a9-b0fd-427a-8d2f-6db4bb04ede4',
         'd965b0a5-5ff7-4733-a2d6-05e2ee63e34b',
         '1330f773-cf5d-4ffb-9d12-bbe1ede4cdbf',
         '72763f50be5d6fccecf8ead18658421d096a9f859df9e89c8aa279de2b60367a',
         2200,
         'GBP',
         'SUCCEEDED',
         'mock-stripe',
         'pi_mock_0006',
         'mastercard',
         '4444',
         NULL,
         NULL,
         now() - interval '2 days',
         now() - interval '2 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('3e96c94e-8cf5-4c8a-86c4-de510e1f2d1d',
         '24d451f9-d8cc-4811-8461-a580ae949895',
         '4ecff183-3829-4b0c-baa6-d50ec4173b27',
         '8edb58a526ed50bbd8bee8cc3f110b6e076d4342334d0065ce6dd3ac5ec6b6b9',
         2599,
         'USD',
         'SUCCEEDED',
         'mock-stripe',
         'pi_mock_0004',
         'visa',
         '4242',
         NULL,
         NULL,
         now() - interval '3 days',
         now() - interval '3 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('da679c3c-1610-4031-b4c8-789794e92484',
         'e69d2bae-1b06-44c8-a8ba-1b3d93e4eb67',
         '0d7470fa-eab6-43a5-9b49-6525b8df9910',
         'c66e44a6b6a8dd410d3731c32ebae13d83b29d289ebab3fd59f38d93d53d8025',
         2599,
         'USD',
         'FAILED',
         'mock-stripe',
         'pi_mock_0011',
         'visa',
         '0002',
         'card_declined',
         'The card was declined.',
         now() - interval '4 days',
         now() - interval '4 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('cc6b946f-f4e2-4c22-8a1e-cd317deca652',
         'd965b0a5-5ff7-4733-a2d6-05e2ee63e34b',
         '740ff891-85ac-4ba0-9db1-2d26551f2989',
         '8edb58a526ed50bbd8bee8cc3f110b6e076d4342334d0065ce6dd3ac5ec6b6b9',
         2599,
         'USD',
         'SUCCEEDED',
         'mock-stripe',
         'pi_mock_0005',
         'visa',
         '4242',
         NULL,
         NULL,
         now() - interval '5 days',
         now() - interval '5 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('ceb614c7-c46e-4ab4-959e-e66b2f36bc2c',
         'e69d2bae-1b06-44c8-a8ba-1b3d93e4eb67',
         '025a3b57-48ad-41d2-84e0-d086e15e6768',
         '7b75681f71bca5ee13abe134208eb7b4e51a315689e3be5c9036d1d0f5c552e7',
         12000,
         'GBP',
         'SUCCEEDED',
         'mock-stripe',
         'pi_mock_0010',
         'amex',
         '0005',
         NULL,
         NULL,
         now() - interval '6 days',
         now() - interval '6 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('0604d411-981d-49b4-8f89-624633057522',
         'e69d2bae-1b06-44c8-a8ba-1b3d93e4eb67',
         '086e3b25-d8bd-4810-9b6f-830f029268e2',
         '8edb58a526ed50bbd8bee8cc3f110b6e076d4342334d0065ce6dd3ac5ec6b6b9',
         2599,
         'USD',
         'SUCCEEDED',
         'mock-stripe',
         'pi_mock_0009',
         'visa',
         '4242',
         NULL,
         NULL,
         now() - interval '9 days',
         now() - interval '9 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('4370c1ae-5deb-4313-a2a8-7ed4321ae986',
         '24d451f9-d8cc-4811-8461-a580ae949895',
         '0b59a7b5-e724-458e-b9e5-d0e8d419f133',
         '8678351512cd9c445e712765486b26318ec1868fa81f216dfc5fc50889a40f0d',
         45000,
         'GBP',
         'SUCCEEDED',
         'mock-stripe',
         'pi_mock_0003',
         'amex',
         '0005',
         NULL,
         NULL,
         now() - interval '10 days',
         now() - interval '10 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('8cb8a1e9-1d63-4fb1-9e13-1a5e77673f21',
         'e69d2bae-1b06-44c8-a8ba-1b3d93e4eb67',
         '5630fb1c-e938-4488-8155-2a5534540860',
         '01494685c3d681f9cd0192e11944384e983286141176a3cf6b21fdca50e3043e',
         5000,
         'USD',
         'SUCCEEDED',
         'mock-stripe',
         'pi_mock_0008',
         'mastercard',
         '4444',
         NULL,
         NULL,
         now() - interval '12 days',
         now() - interval '12 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('9abe6824-1da4-462a-8adf-2fc8f42d341c',
         'd965b0a5-5ff7-4733-a2d6-05e2ee63e34b',
         '50b9ee61-95d5-4dd0-8c7e-399a14ce0524',
         'd0cf222761623922bc2fc82a9317f55d70b41d99b4023f1af3af9993f34c685e',
         1500,
         'EUR',
         'SUCCEEDED',
         'mock-stripe',
         'pi_mock_0004',
         'visa',
         '4242',
         NULL,
         NULL,
         now() - interval '15 days',
         now() - interval '15 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('142b3b09-242f-467f-9712-a3ade04c86ce',
         'e69d2bae-1b06-44c8-a8ba-1b3d93e4eb67',
         '2b4fc4d5-7103-4939-81b5-a7d5c1da7e72',
         '8edb58a526ed50bbd8bee8cc3f110b6e076d4342334d0065ce6dd3ac5ec6b6b9',
         2599,
         'USD',
         'SUCCEEDED',
         'mock-stripe',
         'pi_mock_0007',
         'visa',
         '4242',
         NULL,
         NULL,
         now() - interval '18 days',
         now() - interval '18 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('5f755d06-e18d-4c72-98c5-53da5c26c1c0',
         '24d451f9-d8cc-4811-8461-a580ae949895',
         '84fc6039-33f6-40a0-bdfb-02e6816b2839',
         '8edb58a526ed50bbd8bee8cc3f110b6e076d4342334d0065ce6dd3ac5ec6b6b9',
         2599,
         'USD',
         'SUCCEEDED',
         'mock-stripe',
         'pi_mock_0002',
         'visa',
         '4242',
         NULL,
         NULL,
         now() - interval '20 days',
         now() - interval '20 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('3e553af8-a476-4d13-9bf1-81383e6f20b6',
         'd965b0a5-5ff7-4733-a2d6-05e2ee63e34b',
         'c289dd02-0a48-4e08-8d8e-dfa1012d9097',
         '46d3bb5d5ef0a1ca3d767d215d9152f31606b5e15dff2dc6cd9a6d1d70fc1b42',
         2599,
         'USD',
         'FAILED',
         'mock-stripe',
         'pi_mock_0003',
         'visa',
         '0069',
         'expired_card',
         'The card has expired.',
         now() - interval '21 days',
         now() - interval '21 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('e7919c91-a468-4d35-a4e8-314fd5c2b4b3',
         'e69d2bae-1b06-44c8-a8ba-1b3d93e4eb67',
         'b3376e2b-6ca8-4a05-a642-ac9e265b6faa',
         'd0cf222761623922bc2fc82a9317f55d70b41d99b4023f1af3af9993f34c685e',
         1500,
         'EUR',
         'SUCCEEDED',
         'mock-stripe',
         'pi_mock_0006',
         'visa',
         '4242',
         NULL,
         NULL,
         now() - interval '27 days',
         now() - interval '27 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('c7e38ada-3e2e-42ed-8fa6-2b3d42489f61',
         'd965b0a5-5ff7-4733-a2d6-05e2ee63e34b',
         '3969c52f-a0b6-4be4-b313-0a8e84813c99',
         'f8ae096f927251c85686989f121be4a43f4280b4edc3a7842f1c19ed7816abf1',
         7800,
         'EUR',
         'SUCCEEDED',
         'mock-stripe',
         'pi_mock_0002',
         'amex',
         '0005',
         NULL,
         NULL,
         now() - interval '30 days',
         now() - interval '30 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('cfeca93c-744f-45fd-85b2-c2f36bdb080f',
         'e69d2bae-1b06-44c8-a8ba-1b3d93e4eb67',
         'cd3cb904-ae16-4e10-8adb-90d72e5b2113',
         '0f990e7853f099cda69d9f72fa30a437a5276d005651b8d7901199f53d68661a',
         2599,
         'USD',
         'SUCCEEDED',
         'mock-stripe',
         'pi_mock_0005',
         'amex',
         '0005',
         NULL,
         NULL,
         now() - interval '33 days',
         now() - interval '33 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('2412c12e-c2d4-4355-8492-470f8f91536a',
         '24d451f9-d8cc-4811-8461-a580ae949895',
         '0d3ae306-5564-40c5-ab22-5db8b5e1bb45',
         '92d3a185e3739059ebd20ae1b60399f63183c40c445caa87996a72585a815df3',
         9900,
         'USD',
         'SUCCEEDED',
         'mock-stripe',
         'pi_mock_0001',
         'visa',
         '4242',
         NULL,
         NULL,
         now() - interval '35 days',
         now() - interval '35 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('dfc7cd0d-724b-4895-be0b-940cfe3e4890',
         'd965b0a5-5ff7-4733-a2d6-05e2ee63e34b',
         'b4a61ed2-7e25-4b24-98b6-6a0596cd09cf',
         '8edb58a526ed50bbd8bee8cc3f110b6e076d4342334d0065ce6dd3ac5ec6b6b9',
         2599,
         'USD',
         'SUCCEEDED',
         'mock-stripe',
         'pi_mock_0001',
         'visa',
         '4242',
         NULL,
         NULL,
         now() - interval '40 days',
         now() - interval '40 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('7aecd504-12b3-4de0-8178-0c2aa5626f52',
         'e69d2bae-1b06-44c8-a8ba-1b3d93e4eb67',
         '61f2d2bc-8811-459e-882b-0bcbad908cba',
         '66669a7c9dd12623e4539e169c2a327a44c906bb1c963faeddfc6e3db7788d66',
         4500,
         'USD',
         'SUCCEEDED',
         'mock-stripe',
         'pi_mock_0004',
         'visa',
         '4242',
         NULL,
         NULL,
         now() - interval '44 days',
         now() - interval '44 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('1bb18572-d673-47b6-ae4e-da2cc234fb92',
         'e69d2bae-1b06-44c8-a8ba-1b3d93e4eb67',
         'e5913771-e867-4525-a075-91ee960a2d59',
         '937f33f76990cb72e3c5389317d857bad8510101d0fadabde89b8e16fb9ba8f1',
         1200,
         'USD',
         'FAILED',
         'mock-stripe',
         'pi_mock_0003',
         'mastercard',
         '0002',
         'card_declined',
         'The card was declined.',
         now() - interval '58 days',
         now() - interval '58 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('35b97418-7ceb-4e49-bd18-2e7e8a3fd7d1',
         'e69d2bae-1b06-44c8-a8ba-1b3d93e4eb67',
         '30f666d4-b69c-4e1b-b717-d15e48fd2b99',
         '8edb58a526ed50bbd8bee8cc3f110b6e076d4342334d0065ce6dd3ac5ec6b6b9',
         2599,
         'USD',
         'SUCCEEDED',
         'mock-stripe',
         'pi_mock_0002',
         'visa',
         '4242',
         NULL,
         NULL,
         now() - interval '61 days',
         now() - interval '61 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('e253b688-fc6f-460e-ba07-14a0ebd4c0f1',
         'e69d2bae-1b06-44c8-a8ba-1b3d93e4eb67',
         '7390ead6-6eae-4bbf-8498-587508bbaf4a',
         '8edb58a526ed50bbd8bee8cc3f110b6e076d4342334d0065ce6dd3ac5ec6b6b9',
         2599,
         'USD',
         'SUCCEEDED',
         'mock-stripe',
         'pi_mock_0001',
         'visa',
         '4242',
         NULL,
         NULL,
         now() - interval '89 days',
         now() - interval '89 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('f294c35b-21be-457f-ace8-4981a7ba1880',
         'e69d2bae-1b06-44c8-a8ba-1b3d93e4eb67',
         'fe92ea7b-8578-4e6d-9be3-cc782ded5787',
         '8edb58a526ed50bbd8bee8cc3f110b6e076d4342334d0065ce6dd3ac5ec6b6b9',
         2599,
         'USD',
         'SUCCEEDED',
         'mock-stripe',
         'pi_mock_0013',
         'visa',
         '4242',
         NULL,
         NULL,
         now() - interval '96 days',
         now() - interval '96 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('8a3ce452-c71d-439c-8e59-ce0b1f389a56',
         'e69d2bae-1b06-44c8-a8ba-1b3d93e4eb67',
         'ffbce0f8-dc71-446a-b9fc-7406ce01baa1',
         'd0cf222761623922bc2fc82a9317f55d70b41d99b4023f1af3af9993f34c685e',
         1500,
         'EUR',
         'SUCCEEDED',
         'mock-stripe',
         'pi_mock_0014',
         'visa',
         '4242',
         NULL,
         NULL,
         now() - interval '104 days',
         now() - interval '104 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('428dcfd8-e944-4de9-95f6-ad9573e09b1d',
         'e69d2bae-1b06-44c8-a8ba-1b3d93e4eb67',
         'f4cd1485-a80d-4356-9c1e-9ed3f240432b',
         '8edb58a526ed50bbd8bee8cc3f110b6e076d4342334d0065ce6dd3ac5ec6b6b9',
         2599,
         'USD',
         'SUCCEEDED',
         'mock-stripe',
         'pi_mock_0015',
         'visa',
         '4242',
         NULL,
         NULL,
         now() - interval '112 days',
         now() - interval '112 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('cd8e7326-7648-4e24-bde4-becbaa84c473',
         'e69d2bae-1b06-44c8-a8ba-1b3d93e4eb67',
         '7348be2b-bf87-4505-bc23-4249e7696bb7',
         '937f33f76990cb72e3c5389317d857bad8510101d0fadabde89b8e16fb9ba8f1',
         1200,
         'USD',
         'FAILED',
         'mock-stripe',
         'pi_mock_0016',
         'mastercard',
         '0002',
         'card_declined',
         'The card was declined.',
         now() - interval '121 days',
         now() - interval '121 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('7981143f-c6f5-442e-bfe7-ed5ebd69bd5d',
         'e69d2bae-1b06-44c8-a8ba-1b3d93e4eb67',
         '8edb8b3f-1a58-48f2-a279-98093b187893',
         '7b75681f71bca5ee13abe134208eb7b4e51a315689e3be5c9036d1d0f5c552e7',
         12000,
         'GBP',
         'SUCCEEDED',
         'mock-stripe',
         'pi_mock_0017',
         'amex',
         '0005',
         NULL,
         NULL,
         now() - interval '130 days',
         now() - interval '130 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('9d7621ad-2482-418a-83fe-f1c8500aebf8',
         'e69d2bae-1b06-44c8-a8ba-1b3d93e4eb67',
         'cacada74-ff19-427b-b4f0-eda9039ce768',
         '8edb58a526ed50bbd8bee8cc3f110b6e076d4342334d0065ce6dd3ac5ec6b6b9',
         2599,
         'USD',
         'SUCCEEDED',
         'mock-stripe',
         'pi_mock_0018',
         'visa',
         '4242',
         NULL,
         NULL,
         now() - interval '139 days',
         now() - interval '139 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('f822c7fe-2396-45c8-b122-24f519738523',
         'e69d2bae-1b06-44c8-a8ba-1b3d93e4eb67',
         'c7a7989f-eeb8-4302-8b2b-eaf6ed6f238a',
         '66669a7c9dd12623e4539e169c2a327a44c906bb1c963faeddfc6e3db7788d66',
         4500,
         'USD',
         'SUCCEEDED',
         'mock-stripe',
         'pi_mock_0019',
         'visa',
         '4242',
         NULL,
         NULL,
         now() - interval '148 days',
         now() - interval '148 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('1fe9b71e-d1c1-4ad3-b41e-9cab376b2492',
         'e69d2bae-1b06-44c8-a8ba-1b3d93e4eb67',
         '1dcfb06d-4c88-41f0-849a-8c49a3ba3db7',
         '8edb58a526ed50bbd8bee8cc3f110b6e076d4342334d0065ce6dd3ac5ec6b6b9',
         2599,
         'USD',
         'SUCCEEDED',
         'mock-stripe',
         'pi_mock_0020',
         'visa',
         '4242',
         NULL,
         NULL,
         now() - interval '157 days',
         now() - interval '157 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('b067e24c-1116-4711-84e5-166595c8dab4',
         'e69d2bae-1b06-44c8-a8ba-1b3d93e4eb67',
         'c4335619-7c3a-48dc-ac7e-c668bbc86894',
         '01494685c3d681f9cd0192e11944384e983286141176a3cf6b21fdca50e3043e',
         5000,
         'USD',
         'SUCCEEDED',
         'mock-stripe',
         'pi_mock_0021',
         'mastercard',
         '4444',
         NULL,
         NULL,
         now() - interval '166 days',
         now() - interval '166 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('30eabd62-5575-47b1-9baa-4499597554ce',
         'e69d2bae-1b06-44c8-a8ba-1b3d93e4eb67',
         '856ce3df-8645-4c7a-8534-5834bfeb82bd',
         '8edb58a526ed50bbd8bee8cc3f110b6e076d4342334d0065ce6dd3ac5ec6b6b9',
         2599,
         'USD',
         'SUCCEEDED',
         'mock-stripe',
         'pi_mock_0022',
         'visa',
         '4242',
         NULL,
         NULL,
         now() - interval '175 days',
         now() - interval '175 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('4389c375-7936-49bc-8951-a2f3bbcc82b4',
         'e69d2bae-1b06-44c8-a8ba-1b3d93e4eb67',
         'bd79eceb-6d99-4f07-99f3-d3939f2a4a46',
         'd0cf222761623922bc2fc82a9317f55d70b41d99b4023f1af3af9993f34c685e',
         1500,
         'EUR',
         'SUCCEEDED',
         'mock-stripe',
         'pi_mock_0023',
         'visa',
         '4242',
         NULL,
         NULL,
         now() - interval '184 days',
         now() - interval '184 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('20562a02-e61b-44e6-b3e7-dbde3ae1962d',
         'e69d2bae-1b06-44c8-a8ba-1b3d93e4eb67',
         'dfcba000-8715-4a7b-82a7-695de5bbcbfc',
         '8edb58a526ed50bbd8bee8cc3f110b6e076d4342334d0065ce6dd3ac5ec6b6b9',
         2599,
         'USD',
         'SUCCEEDED',
         'mock-stripe',
         'pi_mock_0024',
         'visa',
         '4242',
         NULL,
         NULL,
         now() - interval '193 days',
         now() - interval '193 days');
INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES ('2a6d9eea-d27f-4f89-9ac8-0fdd46b7f8ae',
         'e69d2bae-1b06-44c8-a8ba-1b3d93e4eb67',
         '21908be1-5310-46e6-af2c-7497ea529fb0',
         '8edb58a526ed50bbd8bee8cc3f110b6e076d4342334d0065ce6dd3ac5ec6b6b9',
         2599,
         'USD',
         'SUCCEEDED',
         'mock-stripe',
         'pi_mock_0025',
         'visa',
         '4242',
         NULL,
         NULL,
         now() - interval '202 days',
         now() - interval '202 days');

INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('26776117-7977-4697-a8c2-37e6ff2fe422',
         '2a6d9eea-d27f-4f89-9ac8-0fdd46b7f8ae',
         'payment_started',
         '{"currency":"USD","amountCents":2599,"description":"Monthly premium","idempotencyKey":"21908be1-5310-46e6-af2c-7497ea529fb0"}'::jsonb,
         now() - interval '202 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('bc677bab-4ec4-4c20-81cf-7267ae8711d1',
         '2a6d9eea-d27f-4f89-9ac8-0fdd46b7f8ae',
         'payment_succeeded',
         '{"cardBrand":"visa","cardLast4":"4242","gatewayRef":"pi_mock_0025"}'::jsonb,
         now() - interval '202 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('026e7fca-8955-4cd4-8926-d9577b6f7635',
         '20562a02-e61b-44e6-b3e7-dbde3ae1962d',
         'payment_started',
         '{"currency":"USD","amountCents":2599,"description":"Monthly premium","idempotencyKey":"dfcba000-8715-4a7b-82a7-695de5bbcbfc"}'::jsonb,
         now() - interval '193 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('7ebaa467-3e40-4277-8cb2-817abd8a474c',
         '20562a02-e61b-44e6-b3e7-dbde3ae1962d',
         'payment_succeeded',
         '{"cardBrand":"visa","cardLast4":"4242","gatewayRef":"pi_mock_0024"}'::jsonb,
         now() - interval '193 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('d4ecf895-63dc-430f-a65b-e26d1dc93895',
         '4389c375-7936-49bc-8951-a2f3bbcc82b4',
         'payment_started',
         '{"currency":"EUR","amountCents":1500,"description":"Seat upgrade","idempotencyKey":"bd79eceb-6d99-4f07-99f3-d3939f2a4a46"}'::jsonb,
         now() - interval '184 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('8d4070b4-2ce8-40c3-8e8f-fe2bd4ee739e',
         '4389c375-7936-49bc-8951-a2f3bbcc82b4',
         'payment_succeeded',
         '{"cardBrand":"visa","cardLast4":"4242","gatewayRef":"pi_mock_0023"}'::jsonb,
         now() - interval '184 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('8933fb33-7f40-47fe-a80b-2bf8e536739d',
         '30eabd62-5575-47b1-9baa-4499597554ce',
         'payment_started',
         '{"currency":"USD","amountCents":2599,"description":"Monthly premium","idempotencyKey":"856ce3df-8645-4c7a-8534-5834bfeb82bd"}'::jsonb,
         now() - interval '175 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('023530fb-b3bb-4027-8ffd-e3c485c8ad77',
         '30eabd62-5575-47b1-9baa-4499597554ce',
         'payment_succeeded',
         '{"cardBrand":"visa","cardLast4":"4242","gatewayRef":"pi_mock_0022"}'::jsonb,
         now() - interval '175 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('ff0365ea-c0a7-40e3-8521-04fb064f495e',
         'b067e24c-1116-4711-84e5-166595c8dab4',
         'payment_started',
         '{"currency":"USD","amountCents":5000,"description":"Gift card","idempotencyKey":"c4335619-7c3a-48dc-ac7e-c668bbc86894"}'::jsonb,
         now() - interval '166 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('85c104c9-cd23-4f02-8d91-e15609831e45',
         'b067e24c-1116-4711-84e5-166595c8dab4',
         'payment_succeeded',
         '{"cardBrand":"mastercard","cardLast4":"4444","gatewayRef":"pi_mock_0021"}'::jsonb,
         now() - interval '166 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('ef2b90a0-3067-4310-bbb0-6c29b83ed684',
         '1fe9b71e-d1c1-4ad3-b41e-9cab376b2492',
         'payment_started',
         '{"currency":"USD","amountCents":2599,"description":"Monthly premium","idempotencyKey":"1dcfb06d-4c88-41f0-849a-8c49a3ba3db7"}'::jsonb,
         now() - interval '157 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('fd5c13e5-f2d6-4a02-9b75-27e4733d3298',
         '1fe9b71e-d1c1-4ad3-b41e-9cab376b2492',
         'payment_succeeded',
         '{"cardBrand":"visa","cardLast4":"4242","gatewayRef":"pi_mock_0020"}'::jsonb,
         now() - interval '157 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('a8896442-d790-41ba-b28c-6067763faf91',
         'f822c7fe-2396-45c8-b122-24f519738523',
         'payment_started',
         '{"currency":"USD","amountCents":4500,"description":"Annual fee","idempotencyKey":"c7a7989f-eeb8-4302-8b2b-eaf6ed6f238a"}'::jsonb,
         now() - interval '148 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('3c835f10-cb2b-4c45-af7a-171c9c3f0a6c',
         'f822c7fe-2396-45c8-b122-24f519738523',
         'payment_succeeded',
         '{"cardBrand":"visa","cardLast4":"4242","gatewayRef":"pi_mock_0019"}'::jsonb,
         now() - interval '148 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('7aadf270-57e8-4c98-9474-eaf7faa00c52',
         '9d7621ad-2482-418a-83fe-f1c8500aebf8',
         'payment_started',
         '{"currency":"USD","amountCents":2599,"description":"Monthly premium","idempotencyKey":"cacada74-ff19-427b-b4f0-eda9039ce768"}'::jsonb,
         now() - interval '139 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('a408dd08-3b05-451d-86ac-c8ee92d00286',
         '9d7621ad-2482-418a-83fe-f1c8500aebf8',
         'payment_succeeded',
         '{"cardBrand":"visa","cardLast4":"4242","gatewayRef":"pi_mock_0018"}'::jsonb,
         now() - interval '139 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('00d550a4-e02e-43ef-a97e-0d7e262ba788',
         '7981143f-c6f5-442e-bfe7-ed5ebd69bd5d',
         'payment_started',
         '{"currency":"GBP","amountCents":12000,"description":"Consultation","idempotencyKey":"8edb8b3f-1a58-48f2-a279-98093b187893"}'::jsonb,
         now() - interval '130 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('0b864e82-4bcc-41bf-8304-149de47909ee',
         '7981143f-c6f5-442e-bfe7-ed5ebd69bd5d',
         'payment_succeeded',
         '{"cardBrand":"amex","cardLast4":"0005","gatewayRef":"pi_mock_0017"}'::jsonb,
         now() - interval '130 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('2768207a-a20b-4e53-9a03-ec5392477c96',
         'cd8e7326-7648-4e24-bde4-becbaa84c473',
         'payment_started',
         '{"currency":"USD","amountCents":1200,"description":"Top-up","idempotencyKey":"7348be2b-bf87-4505-bc23-4249e7696bb7"}'::jsonb,
         now() - interval '121 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('cb3a301c-6d97-4522-bfa0-4553dae37394',
         'cd8e7326-7648-4e24-bde4-becbaa84c473',
         'payment_failed',
         '{"cardBrand":"mastercard","cardLast4":"0002","gatewayRef":"pi_mock_0016","failureCode":"card_declined"}'::jsonb,
         now() - interval '121 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('ab49f167-ee23-4c84-b392-e11eb9251f6a',
         '428dcfd8-e944-4de9-95f6-ad9573e09b1d',
         'payment_started',
         '{"currency":"USD","amountCents":2599,"description":"Monthly premium","idempotencyKey":"f4cd1485-a80d-4356-9c1e-9ed3f240432b"}'::jsonb,
         now() - interval '112 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('ce40b241-1b22-42ff-bb37-c1683160bc63',
         '428dcfd8-e944-4de9-95f6-ad9573e09b1d',
         'payment_succeeded',
         '{"cardBrand":"visa","cardLast4":"4242","gatewayRef":"pi_mock_0015"}'::jsonb,
         now() - interval '112 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('17af0af2-d649-4161-a56d-20649827e830',
         '8a3ce452-c71d-439c-8e59-ce0b1f389a56',
         'payment_started',
         '{"currency":"EUR","amountCents":1500,"description":"Seat upgrade","idempotencyKey":"ffbce0f8-dc71-446a-b9fc-7406ce01baa1"}'::jsonb,
         now() - interval '104 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('26bc9319-5699-4e5a-917c-35403345d052',
         '8a3ce452-c71d-439c-8e59-ce0b1f389a56',
         'payment_succeeded',
         '{"cardBrand":"visa","cardLast4":"4242","gatewayRef":"pi_mock_0014"}'::jsonb,
         now() - interval '104 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('a2eb58d5-9460-47e5-8c79-91cbf10f35e4',
         'f294c35b-21be-457f-ace8-4981a7ba1880',
         'payment_started',
         '{"currency":"USD","amountCents":2599,"description":"Monthly premium","idempotencyKey":"fe92ea7b-8578-4e6d-9be3-cc782ded5787"}'::jsonb,
         now() - interval '96 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('eea72bb6-6390-4a0a-a3d1-ac42deab155f',
         'f294c35b-21be-457f-ace8-4981a7ba1880',
         'payment_succeeded',
         '{"cardBrand":"visa","cardLast4":"4242","gatewayRef":"pi_mock_0013"}'::jsonb,
         now() - interval '96 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('1b8d8f06-b810-4cbb-9a06-a42ec7ccc156',
         'e253b688-fc6f-460e-ba07-14a0ebd4c0f1',
         'payment_started',
         '{"currency":"USD","amountCents":2599,"description":"Monthly premium","idempotencyKey":"7390ead6-6eae-4bbf-8498-587508bbaf4a"}'::jsonb,
         now() - interval '89 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('80b36acc-3c6c-4c57-930a-8bb4964197d4',
         'e253b688-fc6f-460e-ba07-14a0ebd4c0f1',
         'payment_succeeded',
         '{"cardBrand":"visa","cardLast4":"4242","gatewayRef":"pi_mock_0001"}'::jsonb,
         now() - interval '89 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('1aabc928-dcff-4e95-9bc0-8a7272251c49',
         '35b97418-7ceb-4e49-bd18-2e7e8a3fd7d1',
         'payment_started',
         '{"currency":"USD","amountCents":2599,"description":"Monthly premium","idempotencyKey":"30f666d4-b69c-4e1b-b717-d15e48fd2b99"}'::jsonb,
         now() - interval '61 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('8b01049c-af82-4714-b4e8-44982e3a601e',
         '35b97418-7ceb-4e49-bd18-2e7e8a3fd7d1',
         'payment_succeeded',
         '{"cardBrand":"visa","cardLast4":"4242","gatewayRef":"pi_mock_0002"}'::jsonb,
         now() - interval '61 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('669863da-6743-4762-b0f7-a8d632a11776',
         '1bb18572-d673-47b6-ae4e-da2cc234fb92',
         'payment_started',
         '{"currency":"USD","amountCents":1200,"description":"Top-up","idempotencyKey":"e5913771-e867-4525-a075-91ee960a2d59"}'::jsonb,
         now() - interval '58 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('1d46aae6-ffa0-41aa-aaa3-803520492332',
         '1bb18572-d673-47b6-ae4e-da2cc234fb92',
         'payment_failed',
         '{"cardBrand":"mastercard","cardLast4":"0002","gatewayRef":"pi_mock_0003","failureCode":"card_declined"}'::jsonb,
         now() - interval '58 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('b5341cca-fbb1-4635-93fd-0bdd385d3793',
         '7aecd504-12b3-4de0-8178-0c2aa5626f52',
         'payment_started',
         '{"currency":"USD","amountCents":4500,"description":"Annual fee","idempotencyKey":"61f2d2bc-8811-459e-882b-0bcbad908cba"}'::jsonb,
         now() - interval '44 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('b997cc9d-490d-4487-acd4-86cabc73b3c8',
         '7aecd504-12b3-4de0-8178-0c2aa5626f52',
         'payment_succeeded',
         '{"cardBrand":"visa","cardLast4":"4242","gatewayRef":"pi_mock_0004"}'::jsonb,
         now() - interval '44 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('2fbe197b-4f70-4bf2-ad57-c52b708db9c9',
         'dfc7cd0d-724b-4895-be0b-940cfe3e4890',
         'payment_started',
         '{"currency":"USD","amountCents":2599,"description":"Monthly premium","idempotencyKey":"b4a61ed2-7e25-4b24-98b6-6a0596cd09cf"}'::jsonb,
         now() - interval '40 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('d877a79a-5bcc-419f-9a5c-1c5cd56514c1',
         'dfc7cd0d-724b-4895-be0b-940cfe3e4890',
         'payment_succeeded',
         '{"cardBrand":"visa","cardLast4":"4242","gatewayRef":"pi_mock_0001"}'::jsonb,
         now() - interval '40 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('6f34da11-3f9f-46e6-9751-95dd40a0e9fc',
         '2412c12e-c2d4-4355-8492-470f8f91536a',
         'payment_started',
         '{"currency":"USD","amountCents":9900,"description":"Platform fee","idempotencyKey":"0d3ae306-5564-40c5-ab22-5db8b5e1bb45"}'::jsonb,
         now() - interval '35 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('a03dd917-1f67-45ff-8e73-5fcda579319b',
         '2412c12e-c2d4-4355-8492-470f8f91536a',
         'payment_succeeded',
         '{"cardBrand":"visa","cardLast4":"4242","gatewayRef":"pi_mock_0001"}'::jsonb,
         now() - interval '35 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('0c7ef02a-dcea-470c-bee0-eb2b11223a8e',
         'cfeca93c-744f-45fd-85b2-c2f36bdb080f',
         'payment_started',
         '{"currency":"USD","amountCents":2599,"description":"Monthly premium","idempotencyKey":"cd3cb904-ae16-4e10-8adb-90d72e5b2113"}'::jsonb,
         now() - interval '33 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('1af3fa41-cf2b-4281-813a-c6499903aa0e',
         'cfeca93c-744f-45fd-85b2-c2f36bdb080f',
         'payment_succeeded',
         '{"cardBrand":"amex","cardLast4":"0005","gatewayRef":"pi_mock_0005"}'::jsonb,
         now() - interval '33 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('0aa6df71-936a-492f-bdd6-e3e3006f9d4c',
         'c7e38ada-3e2e-42ed-8fa6-2b3d42489f61',
         'payment_started',
         '{"currency":"EUR","amountCents":7800,"description":"Travel cover","idempotencyKey":"3969c52f-a0b6-4be4-b313-0a8e84813c99"}'::jsonb,
         now() - interval '30 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('8b9f3871-1fe8-48fc-986e-d413c32b716f',
         'c7e38ada-3e2e-42ed-8fa6-2b3d42489f61',
         'payment_succeeded',
         '{"cardBrand":"amex","cardLast4":"0005","gatewayRef":"pi_mock_0002"}'::jsonb,
         now() - interval '30 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('a94302f5-fb34-473b-afc7-f5356db70386',
         'e7919c91-a468-4d35-a4e8-314fd5c2b4b3',
         'payment_started',
         '{"currency":"EUR","amountCents":1500,"description":"Seat upgrade","idempotencyKey":"b3376e2b-6ca8-4a05-a642-ac9e265b6faa"}'::jsonb,
         now() - interval '27 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('55dae8aa-315b-4841-95cf-f744260dd8aa',
         'e7919c91-a468-4d35-a4e8-314fd5c2b4b3',
         'payment_succeeded',
         '{"cardBrand":"visa","cardLast4":"4242","gatewayRef":"pi_mock_0006"}'::jsonb,
         now() - interval '27 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('86ab3063-763c-433d-afdd-581e12e59ffa',
         '3e553af8-a476-4d13-9bf1-81383e6f20b6',
         'payment_started',
         '{"currency":"USD","amountCents":2599,"description":"Monthly premium","idempotencyKey":"c289dd02-0a48-4e08-8d8e-dfa1012d9097"}'::jsonb,
         now() - interval '21 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('20bd2943-e705-4a4f-b0bb-f8d5d5715a47',
         '3e553af8-a476-4d13-9bf1-81383e6f20b6',
         'payment_failed',
         '{"cardBrand":"visa","cardLast4":"0069","gatewayRef":"pi_mock_0003","failureCode":"expired_card"}'::jsonb,
         now() - interval '21 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('7eb6177c-2d72-4a32-bfab-405b4faa613f',
         '5f755d06-e18d-4c72-98c5-53da5c26c1c0',
         'payment_started',
         '{"currency":"USD","amountCents":2599,"description":"Monthly premium","idempotencyKey":"84fc6039-33f6-40a0-bdfb-02e6816b2839"}'::jsonb,
         now() - interval '20 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('38607438-05bb-4c90-9131-4b205daaa373',
         '5f755d06-e18d-4c72-98c5-53da5c26c1c0',
         'payment_succeeded',
         '{"cardBrand":"visa","cardLast4":"4242","gatewayRef":"pi_mock_0002"}'::jsonb,
         now() - interval '20 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('6a50efa9-1b66-4735-bb3c-0b51cf3b9524',
         '142b3b09-242f-467f-9712-a3ade04c86ce',
         'payment_started',
         '{"currency":"USD","amountCents":2599,"description":"Monthly premium","idempotencyKey":"2b4fc4d5-7103-4939-81b5-a7d5c1da7e72"}'::jsonb,
         now() - interval '18 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('4eccbc8d-0e8b-47ab-a949-539a4cad518e',
         '142b3b09-242f-467f-9712-a3ade04c86ce',
         'payment_succeeded',
         '{"cardBrand":"visa","cardLast4":"4242","gatewayRef":"pi_mock_0007"}'::jsonb,
         now() - interval '18 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('f761657d-0f1d-418f-8787-d931e7930c46',
         '9abe6824-1da4-462a-8adf-2fc8f42d341c',
         'payment_started',
         '{"currency":"EUR","amountCents":1500,"description":"Seat upgrade","idempotencyKey":"50b9ee61-95d5-4dd0-8c7e-399a14ce0524"}'::jsonb,
         now() - interval '15 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('81e9dc85-16d8-48a4-acf1-e3ce3cc06dd9',
         '9abe6824-1da4-462a-8adf-2fc8f42d341c',
         'payment_succeeded',
         '{"cardBrand":"visa","cardLast4":"4242","gatewayRef":"pi_mock_0004"}'::jsonb,
         now() - interval '15 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('93451844-9a8d-4709-8508-cd95157e503c',
         '8cb8a1e9-1d63-4fb1-9e13-1a5e77673f21',
         'payment_started',
         '{"currency":"USD","amountCents":5000,"description":"Gift card","idempotencyKey":"5630fb1c-e938-4488-8155-2a5534540860"}'::jsonb,
         now() - interval '12 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('394bbfe9-67b8-4ac1-be29-bb3b5bbe42d4',
         '8cb8a1e9-1d63-4fb1-9e13-1a5e77673f21',
         'payment_succeeded',
         '{"cardBrand":"mastercard","cardLast4":"4444","gatewayRef":"pi_mock_0008"}'::jsonb,
         now() - interval '12 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('646e2ba8-9173-4171-807a-c847cf83b91b',
         '4370c1ae-5deb-4313-a2a8-7ed4321ae986',
         'payment_started',
         '{"currency":"GBP","amountCents":45000,"description":"Audit review","idempotencyKey":"0b59a7b5-e724-458e-b9e5-d0e8d419f133"}'::jsonb,
         now() - interval '10 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('259d3f34-b9b3-46c1-9ce8-3ebdead808e1',
         '4370c1ae-5deb-4313-a2a8-7ed4321ae986',
         'payment_succeeded',
         '{"cardBrand":"amex","cardLast4":"0005","gatewayRef":"pi_mock_0003"}'::jsonb,
         now() - interval '10 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('2e331872-aa79-43b5-a35e-3078fc9c43ef',
         '0604d411-981d-49b4-8f89-624633057522',
         'payment_started',
         '{"currency":"USD","amountCents":2599,"description":"Monthly premium","idempotencyKey":"086e3b25-d8bd-4810-9b6f-830f029268e2"}'::jsonb,
         now() - interval '9 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('eafec1f4-1d9d-4383-9900-eac748261393',
         '0604d411-981d-49b4-8f89-624633057522',
         'payment_succeeded',
         '{"cardBrand":"visa","cardLast4":"4242","gatewayRef":"pi_mock_0009"}'::jsonb,
         now() - interval '9 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('3c6a266b-ea21-4ca4-a474-2063219f237e',
         'ceb614c7-c46e-4ab4-959e-e66b2f36bc2c',
         'payment_started',
         '{"currency":"GBP","amountCents":12000,"description":"Consultation","idempotencyKey":"025a3b57-48ad-41d2-84e0-d086e15e6768"}'::jsonb,
         now() - interval '6 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('840c8ea0-5e3b-4529-ad50-53c891c90458',
         'ceb614c7-c46e-4ab4-959e-e66b2f36bc2c',
         'payment_succeeded',
         '{"cardBrand":"amex","cardLast4":"0005","gatewayRef":"pi_mock_0010"}'::jsonb,
         now() - interval '6 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('8b2b04fc-2f01-498f-a84e-f1f467060ab2',
         'cc6b946f-f4e2-4c22-8a1e-cd317deca652',
         'payment_started',
         '{"currency":"USD","amountCents":2599,"description":"Monthly premium","idempotencyKey":"740ff891-85ac-4ba0-9db1-2d26551f2989"}'::jsonb,
         now() - interval '5 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('704aa6bc-94c5-447f-abdf-df59f61322c4',
         'cc6b946f-f4e2-4c22-8a1e-cd317deca652',
         'payment_succeeded',
         '{"cardBrand":"visa","cardLast4":"4242","gatewayRef":"pi_mock_0005"}'::jsonb,
         now() - interval '5 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('192896be-f042-46e2-b596-fdea1ffeae37',
         'da679c3c-1610-4031-b4c8-789794e92484',
         'payment_started',
         '{"currency":"USD","amountCents":2599,"description":"Monthly premium","idempotencyKey":"0d7470fa-eab6-43a5-9b49-6525b8df9910"}'::jsonb,
         now() - interval '4 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('07c340da-034e-43db-8e3b-44389d0e03b8',
         'da679c3c-1610-4031-b4c8-789794e92484',
         'payment_failed',
         '{"cardBrand":"visa","cardLast4":"0002","gatewayRef":"pi_mock_0011","failureCode":"card_declined"}'::jsonb,
         now() - interval '4 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('9fda4470-e574-45e1-a298-eac263dce25a',
         '3e96c94e-8cf5-4c8a-86c4-de510e1f2d1d',
         'payment_started',
         '{"currency":"USD","amountCents":2599,"description":"Monthly premium","idempotencyKey":"4ecff183-3829-4b0c-baa6-d50ec4173b27"}'::jsonb,
         now() - interval '3 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('4e9fe921-6f19-4db9-abf3-c48463a3ba86',
         '3e96c94e-8cf5-4c8a-86c4-de510e1f2d1d',
         'payment_succeeded',
         '{"cardBrand":"visa","cardLast4":"4242","gatewayRef":"pi_mock_0004"}'::jsonb,
         now() - interval '3 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('0d20e6e0-6474-496f-941d-3e08b74e117a',
         'ff9873a9-b0fd-427a-8d2f-6db4bb04ede4',
         'payment_started',
         '{"currency":"GBP","amountCents":2200,"description":"Equipment hire","idempotencyKey":"1330f773-cf5d-4ffb-9d12-bbe1ede4cdbf"}'::jsonb,
         now() - interval '2 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('7a0755ca-55ba-4082-9e20-73b99ee221cf',
         'ff9873a9-b0fd-427a-8d2f-6db4bb04ede4',
         'payment_succeeded',
         '{"cardBrand":"mastercard","cardLast4":"4444","gatewayRef":"pi_mock_0006"}'::jsonb,
         now() - interval '2 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('d2c5f9c2-2de0-4cf7-8d36-202936125236',
         'ff755b5d-c5f2-49c3-913e-41c2a67f32b0',
         'payment_started',
         '{"currency":"USD","amountCents":2599,"description":"Monthly premium","idempotencyKey":"fc0b1a4a-5d06-43b5-b1aa-eca5f20b258d"}'::jsonb,
         now() - interval '1 days');
INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES ('67b55aff-b0b0-419e-99ac-b80b8d5f9cf0',
         'ff755b5d-c5f2-49c3-913e-41c2a67f32b0',
         'payment_succeeded',
         '{"cardBrand":"visa","cardLast4":"4242","gatewayRef":"pi_mock_0012"}'::jsonb,
         now() - interval '1 days');
