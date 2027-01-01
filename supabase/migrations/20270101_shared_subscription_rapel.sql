-- Migration: Support multi-month (Rapel) payments on shared_subscriptions

ALTER TABLE public.shared_subscription_members
  ADD COLUMN IF NOT EXISTS paid_until TEXT;

ALTER TABLE public.shared_subscription_payments
  ADD COLUMN IF NOT EXISTS months_paid INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS covered_period TEXT;

CREATE INDEX IF NOT EXISTS idx_shared_sub_members_paid_until
  ON public.shared_subscription_members (paid_until)
  WHERE paid_until IS NOT NULL;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.shared_subscription_members TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shared_subscription_payments TO authenticated;
GRANT SELECT ON public.shared_subscription_members TO service_role;
GRANT SELECT ON public.shared_subscription_payments TO service_role;
