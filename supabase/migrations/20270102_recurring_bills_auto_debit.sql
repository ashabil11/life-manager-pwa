-- Migration: Add Auto-Debit support to recurring_bills

ALTER TABLE public.recurring_bills
  ADD COLUMN IF NOT EXISTS is_auto_debit BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS wallet_id UUID REFERENCES public.wallets(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS last_auto_debited_month TEXT;

CREATE INDEX IF NOT EXISTS idx_recurring_bills_auto_debit
  ON public.recurring_bills (is_active, is_auto_debit)
  WHERE is_active = true AND is_auto_debit = true;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.recurring_bills TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.recurring_bills TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.transactions TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.wallets TO service_role;
