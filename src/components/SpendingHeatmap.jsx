import { useMemo, useState } from 'react'
import { CalendarDays } from 'lucide-react'
import { formatRupiah, formatShortDate } from '../lib/format'

const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']

export default function SpendingHeatmap({
  year,
  monthIndex,
  monthLabel,
  transactions = [],
  categories = [],
}) {
  const [selectedDate, setSelectedDate] = useState('')

  const categoryMap = useMemo(() => {
    const map = new Map()
    categories.forEach((c) => map.set(c.id, c.name))
    return map
  }, [categories])

  const { cells, dailyMap, maxDaily } = useMemo(() => {
    const firstDayOfMonth = new Date(year, monthIndex, 1)
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate()
    // Konversi Sunday=0..Saturday=6 menjadi Monday=0..Sunday=6
    const startOffset = (firstDayOfMonth.getDay() + 6) % 7
    const monthStr = String(monthIndex + 1).padStart(2, '0')

    const map = new Map()
    transactions.forEach((tx) => {
      if (tx.type !== 'expense') return
      const d = tx.transaction_date || ''
      if (!d) return
      if (!map.has(d)) map.set(d, { total: 0, items: [] })
      const entry = map.get(d)
      entry.total += Number(tx.amount) || 0
      entry.items.push(tx)
    })

    let maxVal = 0
    map.forEach((v) => {
      if (v.total > maxVal) maxVal = v.total
    })

    const grid = []
    for (let i = 0; i < startOffset; i += 1) {
      grid.push({ empty: true, key: `empty-${i}` })
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      const dateStr = `${year}-${monthStr}-${String(day).padStart(2, '0')}`
      const info = map.get(dateStr) || { total: 0, items: [] }
      grid.push({
        empty: false,
        key: dateStr,
        day,
        dateStr,
        total: info.total,
        count: info.items.length,
      })
    }

    return { cells: grid, dailyMap: map, maxDaily: maxVal }
  }, [year, monthIndex, transactions])

  const getIntensityClass = (total) => {
    if (total <= 0) {
      return 'bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-slate-800/70 dark:text-slate-400 dark:hover:bg-slate-800'
    }
    const ratio = maxDaily > 0 ? total / maxDaily : 0
    if (ratio <= 0.33) {
      return 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300'
    }
    if (ratio <= 0.66) {
      return 'bg-amber-100 text-amber-800 hover:bg-amber-200 dark:bg-amber-500/25 dark:text-amber-300'
    }
    return 'bg-rose-200 text-rose-800 hover:bg-rose-300 dark:bg-rose-500/30 dark:text-rose-200'
  }

  const selectedDayInfo = selectedDate ? dailyMap.get(selectedDate) : null

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarDays className="h-4 w-4 text-slate-500" />
          <h3 className="text-sm font-bold text-slate-900">
            Kalender Pengeluaran ({monthLabel})
          </h3>
        </div>
        <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
          <span>Rp 0</span>
          <span className="h-2.5 w-2.5 rounded-xs bg-slate-200 dark:bg-slate-700" />
          <span className="h-2.5 w-2.5 rounded-xs bg-emerald-200 dark:bg-emerald-500/30" />
          <span className="h-2.5 w-2.5 rounded-xs bg-amber-200 dark:bg-amber-500/40" />
          <span className="h-2.5 w-2.5 rounded-xs bg-rose-300 dark:bg-rose-500/50" />
          <span>Tinggi</span>
        </div>
      </div>

      {/* Header Hari */}
      <div className="mt-3 grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold text-slate-400">
        {WEEKDAYS.map((day) => (
          <div key={day}>{day}</div>
        ))}
      </div>

      {/* Grid Tanggal */}
      <div className="mt-1.5 grid grid-cols-7 gap-1.5">
        {cells.map((cell) => {
          if (cell.empty) {
            return <div key={cell.key} className="h-9 sm:h-11" />
          }
          const isSelected = selectedDate === cell.dateStr
          return (
            <button
              key={cell.key}
              type="button"
              onClick={() =>
                setSelectedDate((prev) =>
                  prev === cell.dateStr ? '' : cell.dateStr,
                )
              }
              title={`${cell.dateStr}: ${formatRupiah(cell.total)}`}
              className={`flex h-9 flex-col items-center justify-center rounded-xl text-xs font-semibold transition sm:h-11 ${getIntensityClass(
                cell.total,
              )} ${
                isSelected
                  ? 'ring-2 ring-slate-900 ring-offset-1 dark:ring-white'
                  : ''
              }`}
            >
              <span>{cell.day}</span>
              {cell.total > 0 && (
                <span className="hidden text-[9px] font-normal opacity-80 sm:block">
                  {cell.total >= 1_000_000
                    ? `${(cell.total / 1_000_000).toFixed(1)}jt`
                    : `${Math.round(cell.total / 1_000)}rb`}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* Rincian Tanggal Terpilih */}
      {selectedDate && (
        <div className="mt-3.5 rounded-xl border border-slate-200/80 bg-slate-50 p-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-900">
              {formatShortDate(selectedDate)}
            </span>
            <span className="font-bold text-rose-600">
              {formatRupiah(selectedDayInfo?.total || 0)}
            </span>
          </div>

          {!selectedDayInfo || selectedDayInfo.items.length === 0 ? (
            <p className="mt-1.5 text-xs text-slate-400">
              Tidak ada pengeluaran pada tanggal ini.
            </p>
          ) : (
            <div className="mt-2 space-y-1.5">
              {selectedDayInfo.items.map((tx) => (
                <div
                  key={tx.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-800">
                      {categoryMap.get(tx.category_id) || 'Pengeluaran'}
                    </p>
                    {tx.description && (
                      <p className="truncate text-[11px] text-slate-400">
                        {tx.description}
                      </p>
                    )}
                  </div>
                  <span className="shrink-0 font-semibold text-rose-600">
                    -{formatRupiah(tx.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
