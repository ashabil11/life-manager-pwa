-- Migration: Add wallet_id (and ensure transaction_id, paid_at) on shared_subscription_payments
-- Jalankan script ini di Supabase SQL Editor.

ALTER TABLE public.shared_subscription_payments
  ADD COLUMN IF NOT EXISTS wallet_id uuid REFERENCES public.wallets(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS transaction_id uuid REFERENCES public.transactions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS paid_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_shared_sub_payments_wallet_id
  ON public.shared_subscription_payments(wallet_id);

CREATE INDEX IF NOT EXISTS idx_shared_sub_payments_transaction_id
  ON public.shared_subscription_payments(transaction_id);
