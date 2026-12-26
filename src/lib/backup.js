import { getTodayDateString } from './format'

export const BACKUP_TABLES = [
  'wallets',
  'categories',
  'custom_categories',
  'transactions',
  'budgets',
  'savings_goals',
  'debts',
  'recurring_bills',
  'assets',
  'agendas',
  'habits',
  'habit_logs',
  'maintenance_schedules',
  'maintenance_logs',
]

export async function downloadFullJsonBackup(supabase, userId) {
  if (!supabase || !userId) {
    throw new Error('Koneksi Supabase atau sesi pengguna tidak tersedia.')
  }

  const results = await Promise.all(
    BACKUP_TABLES.map(async (table) => {
      const { data, error } = await supabase.from(table).select('*')
      if (error) {
        return { table, data: [], error: error.message }
      }
      return { table, data: data ?? [], error: null }
    }),
  )

  const dataMap = {}
  const counts = {}
  let totalRecords = 0

  results.forEach(({ table, data }) => {
    dataMap[table] = data
    counts[table] = data.length
    totalRecords += data.length
  })

  const today = getTodayDateString()
  const filename = `mylife-manager-backup-${today}.json`

  const backupPayload = {
    app: 'My Life Manager PWA',
    version: '1.1',
    exported_at: new Date().toISOString(),
    user_id: userId,
    total_records: totalRecords,
    counts,
    data: dataMap,
  }

  const blob = new Blob([JSON.stringify(backupPayload, null, 2)], {
    type: 'application/json;charset=utf-8',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.setAttribute('download', filename)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)

  return { totalRecords, counts, filename }
}

export async function parseBackupJsonFile(file) {
  const text = await file.text()
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('File bukan JSON yang valid.')
  }

  if (!parsed || typeof parsed !== 'object' || !parsed.data || typeof parsed.data !== 'object') {
    throw new Error('Format file backup tidak dikenali (tidak ada properti "data").')
  }

  const tableCounts = {}
  let totalRecords = 0
  BACKUP_TABLES.forEach((table) => {
    const rows = Array.isArray(parsed.data[table]) ? parsed.data[table] : []
    if (rows.length > 0) {
      tableCounts[table] = rows.length
      totalRecords += rows.length
    }
  })

  return {
    exportedAt: parsed.exported_at || null,
    totalRecords,
    tableCounts,
    data: parsed.data,
  }
}

export async function restoreFullJsonBackup(supabase, userId, parsedBackup) {
  if (!supabase || !userId) {
    throw new Error('Koneksi Supabase atau sesi pengguna tidak tersedia.')
  }

  let restoredCount = 0
  const errors = []

  // Restore berurutan agar foreign key (wallets/categories/habits -> transactions/habit_logs) aman
  for (const table of BACKUP_TABLES) {
    const rows = Array.isArray(parsedBackup?.data?.[table])
      ? parsedBackup.data[table]
      : []
    if (rows.length === 0) continue

    const sanitizedRows = rows.map((row) => ({
      ...row,
      user_id: userId,
    }))

    const { error } = await supabase
      .from(table)
      .upsert(sanitizedRows, { onConflict: 'id' })

    if (error) {
      errors.push(`${table}: ${error.message}`)
    } else {
      restoredCount += sanitizedRows.length
    }
  }

  if (errors.length > 0 && restoredCount === 0) {
    throw new Error(`Gagal me-restore data: ${errors[0]}`)
  }

  return { restoredCount, errors }
}
