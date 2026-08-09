-- Existing deployments already recorded migration 002, so apply the RLS-safe
-- view setting separately as well.
ALTER VIEW public.v_monthly_income SET (security_invoker = on);
