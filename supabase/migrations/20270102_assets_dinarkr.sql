-- Migration: Add DinarKR (Khoirur Roziqin) denomination, coin quantity, and unit price columns to assets

ALTER TABLE public.assets
  ADD COLUMN IF NOT EXISTS dinar_denomination TEXT,
  ADD COLUMN IF NOT EXISTS coin_quantity NUMERIC DEFAULT 1,
  ADD COLUMN IF NOT EXISTS last_unit_price NUMERIC;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.assets TO authenticated;
GRANT SELECT, UPDATE ON public.assets TO service_role;
