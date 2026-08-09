-- Keep the legacy public.users row and the Auth-owned profile in sync.
-- This trigger runs in the Auth transaction, including when email confirmation
-- prevents the browser from receiving a session immediately.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  profile_name TEXT := COALESCE(NULLIF(NEW.raw_user_meta_data ->> 'name', ''), 'New user');
  profile_language TEXT := COALESCE(NULLIF(NEW.raw_user_meta_data ->> 'language', ''), 'EN');
  profile_work_types TEXT[] := COALESCE(
    ARRAY(
      SELECT jsonb_array_elements_text(
        COALESCE(NEW.raw_user_meta_data -> 'work_types', '[]'::jsonb)
      )
    ),
    ARRAY[]::TEXT[]
  );
  profile_location TEXT := NULLIF(NEW.raw_user_meta_data ->> 'location', '');
  profile_goal TEXT := NULLIF(NEW.raw_user_meta_data ->> 'goal', '');
BEGIN
  INSERT INTO public.users (user_id, name, language, location, work_types, goal)
  VALUES (NEW.id, profile_name, profile_language, profile_location, profile_work_types, profile_goal)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.profiles (id, name, language, work_types, location, goal)
  VALUES (NEW.id, profile_name, profile_language, profile_work_types, profile_location, profile_goal)
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();
