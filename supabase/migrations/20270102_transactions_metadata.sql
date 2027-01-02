-- Migration: Add structured JSONB metadata column to transactions for cross-workspace transfer receipts

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS metadata JSONB;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.transactions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.transactions TO service_role;
