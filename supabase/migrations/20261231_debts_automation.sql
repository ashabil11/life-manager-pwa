-- Migration: Automate Debts (Utang/Piutang) with internal source_wallet_id, paid_amount, and debt_payments
-- Jalankan script ini di Supabase SQL Editor.

-- 1. Tambahkan kolom source_wallet_id dan paid_amount pada tabel debts
ALTER TABLE public.debts
  ADD COLUMN IF NOT EXISTS source_wallet_id uuid REFERENCES public.wallets(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS paid_amount numeric NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_debts_source_wallet_id
  ON public.debts(source_wallet_id);

-- 2. Buat tabel debt_payments untuk melacak riwayat cicilan & referensi transaksi
CREATE TABLE IF NOT EXISTS public.debt_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  debt_id uuid NOT NULL REFERENCES public.debts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  workspace_id uuid REFERENCES public.workspaces(id) ON DELETE CASCADE,
  wallet_id uuid REFERENCES public.wallets(id) ON DELETE SET NULL,
  amount numeric NOT NULL DEFAULT 0,
  admin_fee numeric NOT NULL DEFAULT 0,
  payment_date date NOT NULL DEFAULT CURRENT_DATE,
  transaction_id uuid REFERENCES public.transactions(id) ON DELETE SET NULL,
  admin_transaction_id uuid REFERENCES public.transactions(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_debt_payments_debt_id
  ON public.debt_payments(debt_id);

-- Aktifkan RLS untuk debt_payments
ALTER TABLE public.debt_payments ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'debt_payments' AND policyname = 'Users can manage own or workspace debt_payments'
  ) THEN
    CREATE POLICY "Users can manage own or workspace debt_payments"
      ON public.debt_payments
      FOR ALL
      USING (
        user_id = auth.uid()
        OR (
          workspace_id IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM public.workspace_members wm
            WHERE wm.workspace_id = debt_payments.workspace_id
              AND wm.user_id = auth.uid()
          )
        )
      )
      WITH CHECK (
        user_id = auth.uid()
        OR (
          workspace_id IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM public.workspace_members wm
            WHERE wm.workspace_id = debt_payments.workspace_id
              AND wm.user_id = auth.uid()
          )
        )
      );
  END IF;
END $$;

-- Pastikan kolom notes tersedia pada debt_payments
ALTER TABLE public.debt_payments
  ADD COLUMN IF NOT EXISTS notes text;
