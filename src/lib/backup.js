import { getTodayDateString } from './format'

const BACKUP_TABLES = [
  'wallets',
  'categories',
  'custom_categories',
  'transactions',
  'budgets',
  'savings_goals',
  'debts',
  'recurring_bills',
  'agendas',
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
    version: '1.0',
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
