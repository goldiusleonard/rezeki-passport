-- Demo accounts. The Supabase CLI runs this with database privileges; no service-role key is needed.
INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'aiman@demo.my', extensions.crypt('RezekiDemo2026!', extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('00000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'thin@demo.my', extensions.crypt('RezekiDemo2026!', extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO profiles (id, name, language, work_types, goal)
VALUES
  ('00000000-0000-4000-8000-000000000001', 'Aiman', 'BM', ARRAY['delivery_rider','weekend_food_seller'], 'personal_tracking'),
  ('00000000-0000-4000-8000-000000000002', 'Nadia', 'BM', ARRAY['freelance_service'], 'personal_tracking')
ON CONFLICT (id) DO NOTHING;

DELETE FROM income_records WHERE user_id IN ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002');
DELETE FROM commitments WHERE user_id = '00000000-0000-4000-8000-000000000001';

INSERT INTO income_records (user_id, occurred_on, amount, source_type, description, ai_extracted, confidence)
VALUES
  ('00000000-0000-4000-8000-000000000001','2026-04-05',920,'gig_platform','Delivery payout',false,null),
  ('00000000-0000-4000-8000-000000000001','2026-05-08',1100,'gig_platform','Delivery payout',false,null),
  ('00000000-0000-4000-8000-000000000001','2026-06-10',1250,'gig_platform','Delivery payout',false,null),
  ('00000000-0000-4000-8000-000000000002','2026-06-15',220,'e_wallet','Small freelance payment',false,null);

INSERT INTO commitments (user_id, name, category, amount, due_date, recurring, frequency, status)
VALUES
  ('00000000-0000-4000-8000-000000000001','Motorbike instalment','vehicle_transport',280,'2026-04-15',true,'monthly','upcoming'),
  ('00000000-0000-4000-8000-000000000001','Room rent','housing',450,'2026-04-01',true,'monthly','upcoming');
