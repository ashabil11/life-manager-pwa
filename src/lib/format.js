export function formatRupiah(amount) {
  const numeric = Number(amount) || 0
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(numeric)
}

export function getTodayDateString() {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function getCurrentDateTimeLocalString() {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  const hours = String(now.getHours()).padStart(2, '0')
  const minutes = String(now.getMinutes()).padStart(2, '0')
  return `${year}-${month}-${day}T${hours}:${minutes}`
}

export function getCurrentMonthRange() {
  const now = new Date()
  const year = now.getFullYear()
  const month = now.getMonth()
  const start = `${year}-${String(month + 1).padStart(2, '0')}-01`
  const lastDay = new Date(year, month + 1, 0).getDate()
  const end = `${year}-${String(month + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
  const label = now.toLocaleDateString('id-ID', {
    month: 'long',
    year: 'numeric',
  })
  return { start, end, label }
}

export function formatShortDate(dateString) {
  if (!dateString) return '-'
  const parsed = dateString.includes('T')
    ? new Date(dateString)
    : new Date(`${dateString}T00:00:00`)
  if (Number.isNaN(parsed.getTime())) return dateString
  return parsed.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function formatDateTime(dateTimeString) {
  if (!dateTimeString) return '-'
  const parsed = new Date(dateTimeString)
  if (Number.isNaN(parsed.getTime())) return dateTimeString
  return parsed.toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function addDaysToDateString(dateString, days) {
  if (!dateString) return getTodayDateString()
  const parsed = new Date(`${dateString}T00:00:00`)
  if (Number.isNaN(parsed.getTime())) return getTodayDateString()
  parsed.setDate(parsed.getDate() + (Number(days) || 0))
  const year = parsed.getFullYear()
  const month = String(parsed.getMonth() + 1).padStart(2, '0')
  const day = String(parsed.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function getDaysRemaining(targetDateString) {
  if (!targetDateString) return null
  const today = new Date(`${getTodayDateString()}T00:00:00`)
  const target = new Date(`${targetDateString}T00:00:00`)
  if (Number.isNaN(target.getTime())) return null
  const diffMs = target.getTime() - today.getTime()
  return Math.round(diffMs / (1000 * 60 * 60 * 24))
}

export function computeNextRecurrenceIso(dueAtIso, recurrence) {
  const base = dueAtIso ? new Date(dueAtIso) : new Date()
  const next = new Date(base.getTime())
  if (recurrence === 'daily') {
    next.setDate(next.getDate() + 1)
  } else if (recurrence === 'weekly') {
    next.setDate(next.getDate() + 7)
  } else if (recurrence === 'monthly') {
    next.setMonth(next.getMonth() + 1)
  }
  return next.toISOString()
}
