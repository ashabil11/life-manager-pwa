-- Migration: Add purchase_price and daily gold price auto-update columns to assets

ALTER TABLE public.assets
  ADD COLUMN IF NOT EXISTS purchase_price NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS weight_grams NUMERIC,
  ADD COLUMN IF NOT EXISTS auto_update_price BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS price_source TEXT DEFAULT 'antam_buyback',
  ADD COLUMN IF NOT EXISTS last_price_per_gram NUMERIC,
  ADD COLUMN IF NOT EXISTS price_updated_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_assets_auto_update_price
  ON public.assets (auto_update_price)
  WHERE auto_update_price = true;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.assets TO authenticated;
GRANT SELECT, UPDATE ON public.assets TO service_role;
