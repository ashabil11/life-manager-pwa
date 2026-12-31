-- Migration: Cross-Space Debts Synchronization (Pribadi <-> Ruang Bersama)
-- Jalankan script ini di Supabase SQL Editor.

ALTER TABLE public.debts
  ADD COLUMN IF NOT EXISTS linked_debt_id uuid REFERENCES public.debts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS linked_wallet_id uuid REFERENCES public.wallets(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_debts_linked_debt_id
  ON public.debts(linked_debt_id);

CREATE INDEX IF NOT EXISTS idx_debts_linked_wallet_id
  ON public.debts(linked_wallet_id);
