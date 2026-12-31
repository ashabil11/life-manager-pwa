-- Migration: Ensure receipt_url on transactions & configure public 'receipts' Storage bucket + policies

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS receipt_url TEXT;

-- Create public 'receipts' bucket if it does not exist
INSERT INTO storage.buckets (id, name, public)
VALUES ('receipts', 'receipts', true)
ON CONFLICT (id) DO UPDATE SET public = true;

-- Storage policies for 'receipts' bucket
DROP POLICY IF EXISTS "Public read receipts" ON storage.objects;
CREATE POLICY "Public read receipts"
  ON storage.objects
  FOR SELECT
  TO public
  USING (bucket_id = 'receipts');

DROP POLICY IF EXISTS "Authenticated users upload own receipts" ON storage.objects;
CREATE POLICY "Authenticated users upload own receipts"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'receipts'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Authenticated users update own receipts" ON storage.objects;
CREATE POLICY "Authenticated users update own receipts"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'receipts'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Authenticated users delete own receipts" ON storage.objects;
CREATE POLICY "Authenticated users delete own receipts"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'receipts'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
