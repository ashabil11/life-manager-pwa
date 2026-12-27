export const DEFAULT_EXPENSE_CATEGORIES = [
  'Makan & Minum',
  'Belanja Harian',
  'Transportasi & Bensin',
  'Tagihan & Utilitas',
  'Kesehatan',
  'Hiburan & Hobi',
  'Belanja Pribadi',
  'Pendidikan',
  'Keluarga & Sosial',
  'Lainnya',
]

export const DEFAULT_INCOME_CATEGORIES = [
  'Gaji',
  'Bonus & THR',
  'Usaha / Freelance',
  'Patungan / Reimburse',
  'Investasi',
  'Lainnya',
]

export const DEFAULT_SEED_CATEGORIES = [
  ...DEFAULT_EXPENSE_CATEGORIES.map((name) => ({ name, type: 'expense' })),
  ...DEFAULT_INCOME_CATEGORIES.map((name) => ({ name, type: 'income' })),
]

// In-memory lock per userId untuk mencegah duplikasi saat React StrictMode / pemanggilan paralel
const seedingPromiseByUser = new Map()

export async function ensureDefaultCategories(supabase, userId) {
  if (!supabase || !userId) return []
  if (seedingPromiseByUser.has(userId)) {
    return seedingPromiseByUser.get(userId)
  }

  const task = (async () => {
    try {
      const { data: existing, error: fetchErr } = await supabase
        .from('categories')
        .select('id, name, type')
        .eq('user_id', userId)
        .order('created_at', { ascending: true })

      if (fetchErr) throw fetchErr
      if (existing && existing.length > 0) {
        return existing
      }

      const payloads = DEFAULT_SEED_CATEGORIES.map((c) => ({
        user_id: userId,
        name: c.name,
        type: c.type,
      }))

      const { data: inserted, error: insertErr } = await supabase
        .from('categories')
        .insert(payloads)
        .select('id, name, type')

      if (insertErr) throw insertErr
      return inserted ?? []
    } catch {
      return []
    } finally {
      seedingPromiseByUser.delete(userId)
    }
  })()

  seedingPromiseByUser.set(userId, task)
  return task
}
