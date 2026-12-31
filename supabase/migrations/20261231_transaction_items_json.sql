-- Migration: Add items_json (JSONB) to public.transactions for digital receipt sub-items
-- Supports storing itemized breakdown inside a single parent transaction

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS items_json JSONB;
