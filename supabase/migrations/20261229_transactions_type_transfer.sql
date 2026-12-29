-- Migration: Ensure transactions_type_check allows 'transfer' and category_id is nullable
-- Jalankan script ini di Supabase SQL Editor.

ALTER TABLE public.transactions
  DROP CONSTRAINT IF EXISTS transactions_type_check;

ALTER TABLE public.transactions
  ADD CONSTRAINT transactions_type_check
  CHECK (type IN ('income', 'expense', 'transfer'));

-- Pastikan category_id boleh NULL untuk transaksi bertipe 'transfer'
ALTER TABLE public.transactions
  ALTER COLUMN category_id DROP NOT NULL;
