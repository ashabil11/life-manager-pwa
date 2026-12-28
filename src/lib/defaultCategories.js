export const DEFAULT_CATEGORY_TREE = [
  // Expense (7 Kategori Utama)
  {
    type: 'expense',
    name: 'Makan & Minum',
    subs: ['Makan Harian', 'Kopi & Jajan', 'Bahan Masak'],
  },
  {
    type: 'expense',
    name: 'Transport & Kendaraan',
    subs: ['BBM', 'Servis & Perawatan', 'Parkir & Transport'],
  },
  {
    type: 'expense',
    name: 'Tagihan & Rumah',
    subs: ['Utilitas & Internet', 'Langganan Digital', 'Kebutuhan Rumah'],
  },
  {
    type: 'expense',
    name: 'Gaya Hidup & Hobi',
    subs: ['Perawatan & Pakaian', 'Hobi & Proyek', 'Hiburan & Wisata'],
  },
  {
    type: 'expense',
    name: 'Pasangan & Sosial',
    subs: ['Kencan & Bersama', 'Keluarga & Sedekah', 'Hadiah & Kondangan'],
  },
  {
    type: 'expense',
    name: 'Kesehatan & Edukasi',
    subs: ['Kesehatan & Obat', 'Pendidikan & Buku'],
  },
  {
    type: 'expense',
    name: 'Keuangan & Lainnya',
    subs: ['Admin & Pajak', 'Cicilan & Utang', 'Lain-lain'],
  },

  // Income (4 Kategori Utama)
  {
    type: 'income',
    name: 'Gaji & Tunjangan',
    subs: ['Gaji Pokok', 'Bonus & THR'],
  },
  {
    type: 'income',
    name: 'Usaha & Proyek',
    subs: ['Usaha / Jualan', 'Freelance & Honor'],
  },
  {
    type: 'income',
    name: 'Patungan & Reimburse',
    subs: ['Patungan Masuk', 'Reimburse / Talangan'],
  },
  {
    type: 'income',
    name: 'Lainnya',
    subs: ['Investasi & Cashback', 'Hadiah & Lain-lain'],
  },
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
        .select('id, name, type, parent_id')
        .eq('user_id', userId)
        .order('created_at', { ascending: true })

      if (fetchErr) throw fetchErr
      if (existing && existing.length > 0) {
        return existing
      }

      // 1. Insert semua Kategori Utama (parent_id: null)
      const parentPayloads = DEFAULT_CATEGORY_TREE.map((cat) => ({
        user_id: userId,
        name: cat.name,
        type: cat.type,
        parent_id: null,
        is_default: true,
      }))

      const { data: insertedParents, error: parentErr } = await supabase
        .from('categories')
        .insert(parentPayloads)
        .select('id, name, type, parent_id')

      if (parentErr) throw parentErr

      // 2. Insert semua Sub-Kategori yang terhubung ke parent_id masing-masing
      const parentLookup = new Map(
        (insertedParents || []).map((p) => [`${p.type}::${p.name}`, p.id]),
      )

      const subPayloads = []
      for (const cat of DEFAULT_CATEGORY_TREE) {
        const pid = parentLookup.get(`${cat.type}::${cat.name}`)
        if (!pid) continue
        for (const subName of cat.subs) {
          subPayloads.push({
            user_id: userId,
            name: subName,
            type: cat.type,
            parent_id: pid,
            is_default: true,
          })
        }
      }

      let insertedSubs = []
      if (subPayloads.length > 0) {
        const { data: subsData, error: subErr } = await supabase
          .from('categories')
          .insert(subPayloads)
          .select('id, name, type, parent_id')
        if (!subErr && subsData) {
          insertedSubs = subsData
        }
      }

      return [...(insertedParents || []), ...insertedSubs]
    } catch {
      return []
    } finally {
      seedingPromiseByUser.delete(userId)
    }
  })()

  seedingPromiseByUser.set(userId, task)
  return task
}
