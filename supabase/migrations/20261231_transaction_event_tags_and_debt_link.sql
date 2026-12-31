-- Migration: Add event_tag and converted_to_debt_id to public.transactions
-- Supports grouping multiple expenses by event tag and converting them to debts/split bills without double-counting

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS event_tag TEXT,
  ADD COLUMN IF NOT EXISTS converted_to_debt_id UUID REFERENCES public.debts(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_transactions_event_tag
  ON public.transactions (event_tag)
  WHERE event_tag IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_transactions_converted_to_debt_id
  ON public.transactions (converted_to_debt_id)
  WHERE converted_to_debt_id IS NOT NULL;
