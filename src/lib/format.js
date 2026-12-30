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

const TRANSFER_PREFIX_REGEX = /^\[TRANSFER_TO:([^\]]+)\]\s*(.*)$/

export function encodeTransferDescription(destWalletId, note = '') {
  const trimmed = (note || '').trim()
  return trimmed
    ? `[TRANSFER_TO:${destWalletId}] ${trimmed}`
    : `[TRANSFER_TO:${destWalletId}]`
}

export function parseTransferDescription(description) {
  if (!description) return { destWalletId: null, note: '' }
  const match = String(description).match(TRANSFER_PREFIX_REGEX)
  if (!match) return { destWalletId: null, note: description }
  return {
    destWalletId: match[1] || null,
    note: match[2] || '',
  }
}

export function exportTransactionsToCsv(rows, filename = 'laporan-transaksi.csv') {
  const headers = ['Tanggal', 'Tipe', 'Kategori', 'Dompet', 'Nominal', 'Catatan']
  const escapeCell = (value) => {
    const str = String(value ?? '')
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`
    }
    return str
  }

  const lines = [
    headers.map(escapeCell).join(','),
    ...rows.map((r) =>
      [r.date, r.type, r.category, r.wallet, r.amount, r.note]
        .map(escapeCell)
        .join(','),
    ),
  ]

  const csvContent = `\uFEFF${lines.join('\r\n')}`
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.setAttribute('download', filename)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

export function compressReceiptImage(file, maxWidth = 1200, quality = 0.7) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('File bukan gambar yang valid.'))
      img.onload = () => {
        let { width, height } = img
        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width)
          width = maxWidth
        }

        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          reject(new Error('Canvas tidak tersedia di browser ini.'))
          return
        }
        ctx.drawImage(img, 0, 0, width, height)
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error('Gagal mengompresi gambar struk.'))
              return
            }
            resolve(blob)
          },
          'image/jpeg',
          quality,
        )
      }
      img.src = reader.result
    }
    reader.readAsDataURL(file)
  })
}



/**
 * Memformat angka/string digit menjadi format ribuan Indonesia (contoh: 200000 -> "200.000").
 */
export function formatNumberInput(value) {
  const digits = String(value ?? '').replace(/\D/g, '')
  if (!digits) return ''
  return new Intl.NumberFormat('id-ID').format(Number(digits))
}

const TERBILANG_SATUAN = [
  '',
  'satu',
  'dua',
  'tiga',
  'empat',
  'lima',
  'enam',
  'tujuh',
  'delapan',
  'sembilan',
  'sepuluh',
  'sebelas',
]

function terbilangCore(n) {
  const num = Math.floor(Math.abs(Number(n) || 0))
  if (num < 12) return TERBILANG_SATUAN[num]
  if (num < 20) return `${terbilangCore(num - 10)} belas`
  if (num < 100) {
    const tens = Math.floor(num / 10)
    const rem = num % 10
    return `${TERBILANG_SATUAN[tens]} puluh${rem ? ` ${terbilangCore(rem)}` : ''}`
  }
  if (num < 200) {
    const rem = num - 100
    return `seratus${rem ? ` ${terbilangCore(rem)}` : ''}`
  }
  if (num < 1000) {
    const hundreds = Math.floor(num / 100)
    const rem = num % 100
    return `${TERBILANG_SATUAN[hundreds]} ratus${rem ? ` ${terbilangCore(rem)}` : ''}`
  }
  if (num < 2000) {
    const rem = num - 1000
    return `seribu${rem ? ` ${terbilangCore(rem)}` : ''}`
  }
  if (num < 1000000) {
    const thousands = Math.floor(num / 1000)
    const rem = num % 1000
    return `${terbilangCore(thousands)} ribu${rem ? ` ${terbilangCore(rem)}` : ''}`
  }
  if (num < 1000000000) {
    const millions = Math.floor(num / 1000000)
    const rem = num % 1000000
    return `${terbilangCore(millions)} juta${rem ? ` ${terbilangCore(rem)}` : ''}`
  }
  if (num < 1000000000000) {
    const billions = Math.floor(num / 1000000000)
    const rem = num % 1000000000
    return `${terbilangCore(billions)} miliar${rem ? ` ${terbilangCore(rem)}` : ''}`
  }
  const trillions = Math.floor(num / 1000000000000)
  const rem = num % 1000000000000
  return `${terbilangCore(trillions)} triliun${rem ? ` ${terbilangCore(rem)}` : ''}`
}

/**
 * Mengubah angka nominal menjadi teks Terbilang Rupiah dalam Bahasa Indonesia.
 * Contoh: 1250000 -> "Satu juta dua ratus lima puluh ribu rupiah"
 */
export function terbilangRupiah(angka) {
  const num = Math.floor(Math.abs(Number(angka) || 0))
  if (num <= 0) return ''
  const raw = terbilangCore(num).replace(/\s+/g, ' ').trim()
  if (!raw) return ''
  const capitalized = raw.charAt(0).toUpperCase() + raw.slice(1)
  return `${capitalized} rupiah`
}

/**
 * Single Source of Truth untuk menghitung saldo real-time tiap dompet
 * dari initial_balance + income - expense - transfer keluar + transfer masuk.
 */
export function computeWalletBalances(wallets = [], transactions = []) {
  const map = new Map()
  for (const w of wallets) {
    if (w?.id != null) {
      map.set(w.id, Number(w.initial_balance) || 0)
    }
  }
  for (const tx of transactions) {
    const amt = Number(tx.amount) || 0
    if (tx.type === 'income') {
      map.set(tx.wallet_id, (map.get(tx.wallet_id) ?? 0) + amt)
    } else if (tx.type === 'expense') {
      map.set(tx.wallet_id, (map.get(tx.wallet_id) ?? 0) - amt)
    } else if (tx.type === 'transfer') {
      const { destWalletId } = parseTransferDescription(tx.description)
      const targetId = destWalletId || tx.to_wallet_id || null
      map.set(tx.wallet_id, (map.get(tx.wallet_id) ?? 0) - amt)
      if (targetId) {
        map.set(targetId, (map.get(targetId) ?? 0) + amt)
      }
    }
  }
  return map
}
