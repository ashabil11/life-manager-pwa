-- Migration: 2-Level Categories & Sub-Categories (My Life Manager)
-- Jalankan script ini di Supabase SQL Editor.

-- 1. Tambahkan kolom self-referencing pada tabel categories (backward-compatible)
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS parent_id uuid REFERENCES public.categories(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS icon text,
  ADD COLUMN IF NOT EXISTS is_default boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_categories_parent_id
  ON public.categories(parent_id);

-- 2. Tambahkan kolom subcategory_id pada tabel transactions (nullable, aman untuk data lama)
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS subcategory_id uuid REFERENCES public.categories(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_transactions_subcategory_id
  ON public.transactions(subcategory_id);

-- 3. Fungsi bantu untuk seed Kategori Utama & Sub-Kategori default bagi user tertentu
--    (Aman dijalankan berulang kali: tidak menduplikasi nama kategori yang sudah ada)
CREATE OR REPLACE FUNCTION public.seed_default_categories_for_user(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_parent_id uuid;
  v_tree jsonb := '[
    {"type":"expense","name":"Makan & Minum","subs":["Makan Harian","Kopi & Jajan","Bahan Masak"]},
    {"type":"expense","name":"Transport & Kendaraan","subs":["BBM","Servis & Perawatan","Parkir & Transport"]},
    {"type":"expense","name":"Tagihan & Rumah","subs":["Utilitas & Internet","Langganan Digital","Kebutuhan Rumah"]},
    {"type":"expense","name":"Gaya Hidup & Hobi","subs":["Perawatan & Pakaian","Hobi & Proyek","Hiburan & Wisata"]},
    {"type":"expense","name":"Pasangan & Sosial","subs":["Kencan & Bersama","Keluarga & Sedekah","Hadiah & Kondangan"]},
    {"type":"expense","name":"Kesehatan & Edukasi","subs":["Kesehatan & Obat","Pendidikan & Buku"]},
    {"type":"expense","name":"Keuangan & Lainnya","subs":["Admin & Pajak","Cicilan & Utang","Lain-lain"]},
    {"type":"income","name":"Gaji & Tunjangan","subs":["Gaji Pokok","Bonus & THR"]},
    {"type":"income","name":"Usaha & Proyek","subs":["Usaha / Jualan","Freelance & Honor"]},
    {"type":"income","name":"Patungan & Reimburse","subs":["Patungan Masuk","Reimburse / Talangan"]},
    {"type":"income","name":"Lainnya","subs":["Investasi & Cashback","Hadiah & Lain-lain"]}
  ]'::jsonb;
  v_cat jsonb;
  v_sub text;
BEGIN
  FOR v_cat IN SELECT * FROM jsonb_array_elements(v_tree) LOOP
    SELECT id INTO v_parent_id
    FROM public.categories
    WHERE user_id = p_user_id
      AND parent_id IS NULL
      AND type = v_cat->>'type'
      AND lower(name) = lower(v_cat->>'name')
    LIMIT 1;

    IF v_parent_id IS NULL THEN
      INSERT INTO public.categories (user_id, name, type, parent_id, is_default)
      VALUES (p_user_id, v_cat->>'name', v_cat->>'type', NULL, true)
      RETURNING id INTO v_parent_id;
    END IF;

    FOR v_sub IN SELECT jsonb_array_elements_text(v_cat->'subs') LOOP
      IF NOT EXISTS (
        SELECT 1 FROM public.categories
        WHERE user_id = p_user_id
          AND parent_id = v_parent_id
          AND lower(name) = lower(v_sub)
      ) THEN
        INSERT INTO public.categories (user_id, name, type, parent_id, is_default)
        VALUES (p_user_id, v_sub, v_cat->>'type', v_parent_id, true);
      END IF;
    END LOOP;
  END LOOP;
END;
$$;

-- Opsional: jalankan seed untuk semua user yang belum memiliki sub-kategori:
-- SELECT public.seed_default_categories_for_user(id) FROM auth.users;
