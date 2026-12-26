import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  FileText,
  Lightbulb,
  Loader2,
  PieChart as PieChartIcon,
  Sparkles,
  TrendingUp,
  Wrench,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  formatRupiah,
  formatShortDate,
  getDaysRemaining,
  parseTransferDescription,
} from '../lib/format'
import {
  applyWorkspaceScope,
  useWorkspace,
} from '../context/WorkspaceContext'
import { generateMonthlyPdfReport } from '../lib/pdfReport'
import { supabase } from '../lib/supabase'
import SpendingHeatmap from './SpendingHeatmap'

const CHART_COLORS = [
  '#0f172a', // slate-900
  '#10b981', // emerald-500
  '#0284c7', // sky-600
  '#f59e0b', // amber-500
  '#e11d48', // rose-600
  '#64748b', // slate-500
  '#14b8a6', // teal-500
  '#f97316', // orange-500
]

function getMonthMeta(year, monthIndex) {
  const firstDay = new Date(year, monthIndex, 1)
  const lastDayDate = new Date(year, monthIndex + 1, 0)
  const daysInMonth = lastDayDate.getDate()
  const monthNum = String(monthIndex + 1).padStart(2, '0')

  const startDate = `${year}-${monthNum}-01`
  const endDate = `${year}-${monthNum}-${String(daysInMonth).padStart(2, '0')}`

  const startIso = new Date(year, monthIndex, 1, 0, 0, 0, 0).toISOString()
  const endIso = new Date(
    year,
    monthIndex,
    daysInMonth,
    23,
    59,
    59,
    999,
  ).toISOString()

  const label = firstDay.toLocaleDateString('id-ID', {
    month: 'long',
    year: 'numeric',
  })

  return {
    startDate,
    endDate,
    startIso,
    endIso,
    daysInMonth,
    label: label.charAt(0).toUpperCase() + label.slice(1),
  }
}

function formatCompactRupiah(value) {
  const num = Number(value) || 0
  if (num >= 1_000_000) {
    return `${(num / 1_000_000).toFixed(num % 1_000_000 === 0 ? 0 : 1)}jt`
  }
  if (num >= 1_000) {
    return `${Math.round(num / 1_000)}rb`
  }
  return String(num)
}

export default function AnalysisTab({ userId, refreshKey = 0 }) {
  const { activeWorkspace } = useWorkspace()
  const now = new Date()
  const [selectedYear, setSelectedYear] = useState(now.getFullYear())
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth())

  const [transactions, setTransactions] = useState([])
  const [prevTransactions, setPrevTransactions] = useState([])
  const [categories, setCategories] = useState([])
  const [agendas, setAgendas] = useState([])
  const [serviceLogs, setServiceLogs] = useState([])
  const [serviceSchedules, setServiceSchedules] = useState([])

  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')

  // AI Financial Insight state
  const [aiInsight, setAiInsight] = useState(null)
  const [isLoadingAi, setIsLoadingAi] = useState(false)
  const [aiError, setAiError] = useState('')

  const monthMeta = useMemo(
    () => getMonthMeta(selectedYear, selectedMonth),
    [selectedYear, selectedMonth],
  )

  const prevMonthMeta = useMemo(() => {
    const prevY = selectedMonth === 0 ? selectedYear - 1 : selectedYear
    const prevM = selectedMonth === 0 ? 11 : selectedMonth - 1
    return getMonthMeta(prevY, prevM)
  }, [selectedYear, selectedMonth])

  const handlePrevMonth = () => {
    setAiInsight(null)
    setAiError('')
    if (selectedMonth === 0) {
      setSelectedYear((y) => y - 1)
      setSelectedMonth(11)
    } else {
      setSelectedMonth((m) => m - 1)
    }
  }

  const handleNextMonth = () => {
    setAiInsight(null)
    setAiError('')
    if (selectedMonth === 11) {
      setSelectedYear((y) => y + 1)
      setSelectedMonth(0)
    } else {
      setSelectedMonth((m) => m + 1)
    }
  }

  const fetchAnalysisData = useCallback(async () => {
    if (!supabase || !userId) return
    setIsLoading(true)
    setErrorMessage('')
    try {
      const [txRes, prevTxRes, catRes, agendaRes, logsRes, schedRes] =
        await Promise.all([
          applyWorkspaceScope(
            supabase
              .from('transactions')
              .select('id, type, amount, category_id, transaction_date, description')
              .gte('transaction_date', monthMeta.startDate)
              .lte('transaction_date', monthMeta.endDate),
            userId,
            activeWorkspace,
          ),
          applyWorkspaceScope(
            supabase
              .from('transactions')
              .select('id, type, amount, category_id')
              .gte('transaction_date', prevMonthMeta.startDate)
              .lte('transaction_date', prevMonthMeta.endDate),
            userId,
            activeWorkspace,
          ),
          supabase.from('categories').select('id, name, type'),
          supabase
            .from('agendas')
            .select('id, status, due_at')
            .gte('due_at', monthMeta.startIso)
            .lte('due_at', monthMeta.endIso),
          supabase
            .from('maintenance_logs')
            .select('id, cost, service_date')
            .gte('service_date', monthMeta.startDate)
            .lte('service_date', monthMeta.endDate),
          supabase
            .from('maintenance_schedules')
            .select('id, vehicle_name, service_type, next_service_date')
            .order('next_service_date', { ascending: true }),
        ])

      if (txRes.error) throw txRes.error
      if (prevTxRes.error) throw prevTxRes.error
      if (catRes.error) throw catRes.error
      if (agendaRes.error) throw agendaRes.error
      if (logsRes.error) throw logsRes.error
      if (schedRes.error) throw schedRes.error

      setTransactions(txRes.data ?? [])
      setPrevTransactions(prevTxRes.data ?? [])
      setCategories(catRes.data ?? [])
      setAgendas(agendaRes.data ?? [])
      setServiceLogs(logsRes.data ?? [])
      setServiceSchedules(schedRes.data ?? [])
    } catch (err) {
      setErrorMessage(
        err?.message || 'Gagal memuat data analisis dari Supabase.',
      )
    } finally {
      setIsLoading(false)
    }
  }, [userId, activeWorkspace, monthMeta, prevMonthMeta])

  useEffect(() => {
    fetchAnalysisData()
  }, [fetchAnalysisData, refreshKey])

  // 1. Ringkasan Keuangan, Kategori Pengeluaran, & Pengeluaran Mingguan
  const financeAnalytics = useMemo(() => {
    const categoryMap = new Map()
    categories.forEach((c) => categoryMap.set(c.id, c.name))

    let totalIncome = 0
    let totalExpense = 0
    const expenseByCat = new Map()

    const totalWeeks = monthMeta.daysInMonth > 28 ? 5 : 4
    const weeklyTotals = Array.from({ length: totalWeeks }, (_, idx) => ({
      week: `M${idx + 1}`,
      label: `Minggu ${idx + 1}`,
      amount: 0,
    }))

    transactions.forEach((tx) => {
      const amount = Number(tx.amount) || 0
      if (tx.type === 'income') {
        totalIncome += amount
      } else if (tx.type === 'expense') {
        totalExpense += amount

        const catName = categoryMap.get(tx.category_id) || 'Lainnya'
        expenseByCat.set(catName, (expenseByCat.get(catName) || 0) + amount)

        // Kelompokkan ke Minggu 1..4/5 berdasarkan tanggal
        const dayStr = (tx.transaction_date || '').split('-')[2]
        const dayNum = Number(dayStr) || 1
        const weekIdx = Math.min(Math.floor((dayNum - 1) / 7), totalWeeks - 1)
        weeklyTotals[weekIdx].amount += amount
      }
    })

    const netCashflow = totalIncome - totalExpense
    const savingRate =
      totalIncome > 0
        ? Math.round(((totalIncome - totalExpense) / totalIncome) * 100)
        : null

    const categoryBreakdown = Array.from(expenseByCat.entries())
      .map(([name, value], idx) => ({
        name,
        value,
        percentage:
          totalExpense > 0 ? Math.round((value / totalExpense) * 100) : 0,
        color: CHART_COLORS[idx % CHART_COLORS.length],
      }))
      .sort((a, b) => b.value - a.value)
      .map((item, idx) => ({
        ...item,
        color: CHART_COLORS[idx % CHART_COLORS.length],
      }))

    return {
      totalIncome,
      totalExpense,
      netCashflow,
      savingRate,
      categoryBreakdown,
      weeklyTotals,
    }
  }, [transactions, categories, monthMeta.daysInMonth])

  // 2. Produktivitas Agenda
  const agendaStats = useMemo(() => {
    const total = agendas.length
    let completed = 0
    agendas.forEach((a) => {
      if (a.status === 'completed') completed += 1
    })
    const pending = total - completed
    const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0
    return { total, completed, pending, completionRate }
  }, [agendas])

  // 3. Ringkasan Servis Kendaraan
  const serviceAnalytics = useMemo(() => {
    const totalServiceCost = serviceLogs.reduce(
      (sum, log) => sum + (Number(log.cost) || 0),
      0,
    )

    const upcomingSchedules = serviceSchedules
      .map((sched) => ({
        ...sched,
        daysRemaining: getDaysRemaining(sched.next_service_date),
      }))
      .filter(
        (sched) => sched.daysRemaining !== null && sched.daysRemaining <= 30,
      )
      .sort((a, b) => a.daysRemaining - b.daysRemaining)

    return {
      totalServiceCost,
      logCount: serviceLogs.length,
      upcomingSchedules,
    }
  }, [serviceLogs, serviceSchedules])

  // 4. Insight Singkat Bulan Ini
  const monthlyInsights = useMemo(() => {
    const points = []

    // Poin 1: Cashflow
    if (
      financeAnalytics.totalIncome === 0 &&
      financeAnalytics.totalExpense === 0
    ) {
      points.push(
        `Belum ada catatan transaksi keuangan pada bulan ${monthMeta.label}.`,
      )
    } else if (financeAnalytics.netCashflow > 0) {
      const rateText =
        financeAnalytics.savingRate !== null
          ? ` dengan rasio tabungan ${financeAnalytics.savingRate}%`
          : ''
      points.push(
        `Arus kas bulan ini surplus ${formatRupiah(financeAnalytics.netCashflow)}${rateText}.`,
      )
    } else if (financeAnalytics.netCashflow < 0) {
      points.push(
        `Arus kas bulan ini defisit ${formatRupiah(Math.abs(financeAnalytics.netCashflow))}; pengeluaran melebihi pemasukan.`,
      )
    } else {
      points.push('Arus kas bulan ini seimbang (pemasukan sama dengan pengeluaran).')
    }

    // Poin 2: Top Spending
    if (financeAnalytics.categoryBreakdown.length > 0) {
      const top = financeAnalytics.categoryBreakdown[0]
      points.push(
        `Pengeluaran terbesar ada di kategori "${top.name}" sebesar ${formatRupiah(top.value)} (${top.percentage}% dari total belanja).`,
      )
    }

    // Poin 3: Agenda & Servis
    if (agendaStats.total > 0) {
      points.push(
        `Tingkat penyelesaian agenda mencapai ${agendaStats.completionRate}% (${agendaStats.completed} dari ${agendaStats.total} agenda selesai).`,
      )
    } else if (serviceAnalytics.upcomingSchedules.length > 0) {
      points.push(
        `Terdapat ${serviceAnalytics.upcomingSchedules.length} jadwal servis kendaraan yang perlu diperhatikan dalam 30 hari ke depan.`,
      )
    } else {
      points.push(
        `Belum ada agenda terjadwal pada ${monthMeta.label}.`,
      )
    }

    return points
  }, [financeAnalytics, agendaStats, serviceAnalytics, monthMeta.label])

  // Badge Saving Rate
  const savingRateBadge = useMemo(() => {
    const rate = financeAnalytics.savingRate
    if (rate === null) {
      return {
        label: 'Belum ada pemasukan',
        className: 'bg-slate-800 text-slate-300',
      }
    }
    if (rate >= 20) {
      return {
        label: `Saving Rate ${rate}%`,
        className: 'bg-emerald-500/20 text-emerald-300',
      }
    }
    if (rate >= 1) {
      return {
        label: `Saving Rate ${rate}%`,
        className: 'bg-amber-500/20 text-amber-300',
      }
    }
    return {
      label: `Saving Rate ${rate}%`,
      className: 'bg-rose-500/20 text-rose-300',
    }
  }, [financeAnalytics.savingRate])

  const handleGenerateAiInsight = async () => {
    if (isLoadingAi) return
    setIsLoadingAi(true)
    setAiError('')
    try {
      const catMap = new Map()
      categories.forEach((c) => catMap.set(c.id, c.name))

      const currentByCat = {}
      financeAnalytics.categoryBreakdown.forEach((item) => {
        currentByCat[item.name] = item.value
      })

      let prevIncome = 0
      let prevExpense = 0
      const prevByCat = {}
      prevTransactions.forEach((tx) => {
        const amt = Number(tx.amount) || 0
        if (tx.type === 'income') {
          prevIncome += amt
        } else if (tx.type === 'expense') {
          prevExpense += amt
          const cName = catMap.get(tx.category_id) || 'Lainnya'
          prevByCat[cName] = (prevByCat[cName] || 0) + amt
        }
      })

      const response = await fetch('/api/financial-insight', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          monthLabel: monthMeta.label,
          prevMonthLabel: prevMonthMeta.label,
          currentSummary: {
            totalIncome: financeAnalytics.totalIncome,
            totalExpense: financeAnalytics.totalExpense,
            byCategory: currentByCat,
          },
          prevSummary: {
            totalIncome: prevIncome,
            totalExpense: prevExpense,
            byCategory: prevByCat,
          },
        }),
      })

      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(data?.error || 'Gagal membuat analisis AI.')
      }

      setAiInsight({
        highlights: data.highlights || [],
        tips: data.tips || [],
      })
    } catch (err) {
      setAiError(err?.message || 'Gagal menghubungi layanan Analisis AI.')
    } finally {
      setIsLoadingAi(false)
    }
  }

  const handleExportAnalysisPdf = async () => {
    const monthKey = monthMeta.startDate.slice(0, 7)
    const [txDetailRes, walletsRes] = await Promise.all([
      supabase
        .from('transactions')
        .select('id, type, amount, category_id, wallet_id, transaction_date, description')
        .gte('transaction_date', monthMeta.startDate)
        .lte('transaction_date', monthMeta.endDate)
        .order('transaction_date', { ascending: false }),
      supabase.from('wallets').select('id, name, initial_balance, is_archived'),
    ])

    const catMap = new Map()
    categories.forEach((c) => catMap.set(c.id, c.name))
    const wMap = new Map()
    ;(walletsRes.data ?? []).forEach((w) => wMap.set(w.id, w.name))

    const catCounts = new Map()
    ;(txDetailRes.data ?? []).forEach((tx) => {
      if (tx.type === 'expense') {
        const name = catMap.get(tx.category_id) || 'Lainnya'
        catCounts.set(name, (catCounts.get(name) || 0) + 1)
      }
    })

    const categoryRows = financeAnalytics.categoryBreakdown.map((c) => ({
      name: c.name,
      count: catCounts.get(c.name) || 0,
      total: c.value,
      percentage: c.percentage,
    }))

    const transactionRows = (txDetailRes.data ?? []).map((tx) => {
      const isTransfer = tx.type === 'transfer'
      const transferMeta = isTransfer
        ? parseTransferDescription(tx.description)
        : null
      const sourceWallet = wMap.get(tx.wallet_id) || 'Dompet'
      const destWallet = transferMeta?.destWalletId
        ? wMap.get(transferMeta.destWalletId) || 'Tujuan'
        : ''
      return {
        date: tx.transaction_date || '',
        category: isTransfer ? 'Transfer' : catMap.get(tx.category_id) || '-',
        wallet: isTransfer ? `${sourceWallet} -> ${destWallet}` : sourceWallet,
        note: isTransfer ? transferMeta?.note || '' : tx.description || '',
        typeLabel:
          tx.type === 'income'
            ? 'Pemasukan'
            : isTransfer
              ? 'Transfer'
              : 'Pengeluaran',
        amount: Number(tx.amount) || 0,
      }
    })

    generateMonthlyPdfReport({
      monthKey,
      monthLabel: monthMeta.label,
      totalIncome: financeAnalytics.totalIncome,
      totalExpense: financeAnalytics.totalExpense,
      netCashflow: financeAnalytics.netCashflow,
      walletsSummary: [],
      categoryRows,
      transactionRows,
    })
  }

  return (
    <div className="space-y-4">
      {/* Pemilih Bulan (Month Selector) + Tombol Analisis AI & Export PDF */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <section
          aria-label="Pemilih Bulan"
          className="flex flex-1 items-center justify-between rounded-2xl border border-slate-200/80 bg-white px-3 py-2.5 shadow-2xs"
        >
          <button
            id="analysis-prev-month"
            type="button"
            onClick={handlePrevMonth}
            aria-label="Bulan sebelumnya"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 active:scale-95"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>

          <div className="text-center">
            <p className="text-[11px] font-medium text-slate-400">
              Periode Analisis
            </p>
            <h2 className="text-sm font-bold text-slate-900">
              {monthMeta.label}
            </h2>
          </div>

          <button
            id="analysis-next-month"
            type="button"
            onClick={handleNextMonth}
            aria-label="Bulan berikutnya"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 active:scale-95"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </section>

        <div className="flex items-center gap-2">
          <button
            id="analysis-export-pdf-button"
            type="button"
            onClick={handleExportAnalysisPdf}
            disabled={isLoading}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50 disabled:opacity-60 sm:flex-none"
          >
            <FileText className="h-4 w-4 text-rose-500" />
            <span>Export PDF</span>
          </button>

          <button
            id="generate-ai-insight-button"
            type="button"
            onClick={handleGenerateAiInsight}
            disabled={isLoading || isLoadingAi}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 py-3 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-500 active:scale-[0.99] disabled:opacity-60 sm:flex-none"
          >
            {isLoadingAi ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Menganalisis...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                <span>Analisis AI</span>
              </>
            )}
          </button>
        </div>
      </div>

      {aiError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{aiError}</span>
        </div>
      )}

      {aiInsight && (
        <section className="rounded-2xl border border-emerald-500/30 bg-emerald-50/70 p-4 shadow-2xs dark:border-emerald-500/30 dark:bg-emerald-500/10">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-emerald-200">
              Review Keuangan AI ({monthMeta.label} vs {prevMonthMeta.label})
            </h3>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                Sorotan Utama
              </p>
              <ul className="space-y-1.5">
                {aiInsight.highlights.map((item, i) => (
                  <li
                    key={i}
                    className="flex items-start gap-2 text-xs leading-relaxed text-slate-700 dark:text-slate-200"
                  >
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                Saran Penghematan Praktis
              </p>
              <ul className="space-y-1.5">
                {aiInsight.tips.map((tip, i) => (
                  <li
                    key={i}
                    className="flex items-start gap-2 text-xs leading-relaxed text-slate-700 dark:text-slate-200"
                  >
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{errorMessage}</span>
        </div>
      )}

      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-16 text-slate-500">
          <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
          <p className="mt-2 text-xs font-medium">
            Memuat analisis {monthMeta.label}...
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Bagian 4 (di atas agar langsung terbaca): Insight Singkat Bulan Ini */}
          <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                <Lightbulb className="h-4 w-4" />
              </div>
              <h3 className="text-sm font-bold text-slate-900">
                Insight Singkat Bulan Ini
              </h3>
            </div>
            <ul className="mt-3 space-y-2">
              {monthlyInsights.map((point, index) => (
                <li
                  key={index}
                  className="flex items-start gap-2 text-xs leading-relaxed text-slate-600"
                >
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-900" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* Bagian 1A: Kartu Cashflow Bulanan */}
          <section className="rounded-2xl bg-slate-900 p-5 text-white shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-300">
                Selisih Bersih (Net Cashflow)
              </p>
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${savingRateBadge.className}`}
              >
                {savingRateBadge.label}
              </span>
            </div>

            <p
              className={`mt-1.5 text-2xl font-bold tracking-tight ${
                financeAnalytics.netCashflow < 0
                  ? 'text-rose-300'
                  : 'text-white'
              }`}
            >
              {financeAnalytics.netCashflow > 0 ? '+' : ''}
              {formatRupiah(financeAnalytics.netCashflow)}
            </p>

            <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-slate-800 pt-3.5">
              <div className="rounded-xl bg-slate-800/70 px-3 py-2.5">
                <div className="flex items-center gap-1.5 text-[11px] text-emerald-300">
                  <ArrowDownLeft className="h-3.5 w-3.5" />
                  <span>Total Pemasukan</span>
                </div>
                <p className="mt-1 truncate text-sm font-semibold text-white">
                  {formatRupiah(financeAnalytics.totalIncome)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-800/70 px-3 py-2.5">
                <div className="flex items-center gap-1.5 text-[11px] text-rose-300">
                  <ArrowUpRight className="h-3.5 w-3.5" />
                  <span>Total Pengeluaran</span>
                </div>
                <p className="mt-1 truncate text-sm font-semibold text-white">
                  {formatRupiah(financeAnalytics.totalExpense)}
                </p>
              </div>
            </div>
          </section>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Bagian 1B: Grafik Donat Pengeluaran per Kategori & Top Spending */}
          <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
            <div className="flex items-center gap-2">
              <PieChartIcon className="h-4 w-4 text-slate-500" />
              <h3 className="text-sm font-bold text-slate-900">
                Pengeluaran per Kategori
              </h3>
            </div>

            {financeAnalytics.categoryBreakdown.length === 0 ? (
              <div className="mt-3 rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-400">
                Belum ada pengeluaran tercatat di {monthMeta.label}.
              </div>
            ) : (
              <>
                <div className="mt-3 h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={financeAnalytics.categoryBreakdown}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={52}
                        outerRadius={80}
                        paddingAngle={2}
                      >
                        {financeAnalytics.categoryBreakdown.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(val) => formatRupiah(val)}
                        contentStyle={{
                          borderRadius: '12px',
                          border: '1px solid #e2e8f0',
                          fontSize: '12px',
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                {/* Daftar Peringkat Top Spending */}
                <div className="mt-3 border-t border-slate-100 pt-3">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Top Spending
                  </p>
                  <div className="space-y-2">
                    {financeAnalytics.categoryBreakdown.map((item) => (
                      <div
                        key={item.name}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: item.color }}
                          />
                          <span className="truncate font-medium text-slate-700">
                            {item.name}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="font-semibold text-slate-900">
                            {formatRupiah(item.value)}
                          </span>
                          <span className="w-9 text-right text-[11px] font-medium text-slate-400">
                            {item.percentage}%
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </section>

          {/* Bagian 1C: Grafik Batang Pengeluaran Mingguan */}
          <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-slate-500" />
              <h3 className="text-sm font-bold text-slate-900">
                Pengeluaran Mingguan
              </h3>
            </div>

            {financeAnalytics.totalExpense === 0 ? (
              <div className="mt-3 rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-400">
                Grafik mingguan akan muncul setelah ada transaksi pengeluaran.
              </div>
            ) : (
              <div className="mt-3 h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={financeAnalytics.weeklyTotals}
                    margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="#f1f5f9"
                    />
                    <XAxis
                      dataKey="week"
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={formatCompactRupiah}
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      labelFormatter={(_label, payload) =>
                        payload?.[0]?.payload?.label || _label
                      }
                      formatter={(val) => [formatRupiah(val), 'Pengeluaran']}
                      contentStyle={{
                        borderRadius: '12px',
                        border: '1px solid #e2e8f0',
                        fontSize: '12px',
                      }}
                    />
                    <Bar
                      dataKey="amount"
                      fill="#0f172a"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={36}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>
          </div>

          {/* Kalender Pengeluaran (Spending Heatmap) */}
          <SpendingHeatmap
            year={selectedYear}
            monthIndex={selectedMonth}
            monthLabel={monthMeta.label}
            transactions={transactions}
            categories={categories}
          />

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Bagian 2: Produktivitas Agenda */}
          <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarCheck className="h-4 w-4 text-slate-500" />
                <h3 className="text-sm font-bold text-slate-900">
                  Produktivitas Agenda
                </h3>
              </div>
              <span className="text-xs font-bold text-slate-900">
                {agendaStats.completionRate}%
              </span>
            </div>

            {agendaStats.total === 0 ? (
              <div className="mt-3 rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-400">
                Tidak ada agenda dengan jatuh tempo di {monthMeta.label}.
              </div>
            ) : (
              <div className="mt-3 space-y-3">
                {/* Progress Bar */}
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                    style={{ width: `${agendaStats.completionRate}%` }}
                  />
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-slate-50 px-2 py-2.5">
                    <p className="text-[11px] text-slate-400">Total</p>
                    <p className="mt-0.5 text-base font-bold text-slate-900">
                      {agendaStats.total}
                    </p>
                  </div>
                  <div className="rounded-xl bg-emerald-50/70 px-2 py-2.5">
                    <p className="text-[11px] text-emerald-700">Selesai</p>
                    <p className="mt-0.5 text-base font-bold text-emerald-700">
                      {agendaStats.completed}
                    </p>
                  </div>
                  <div className="rounded-xl bg-amber-50/70 px-2 py-2.5">
                    <p className="text-[11px] text-amber-700">Belum</p>
                    <p className="mt-0.5 text-base font-bold text-amber-700">
                      {agendaStats.pending}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Bagian 3: Ringkasan Servis Kendaraan */}
          <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs space-y-3">
            <div className="flex items-center gap-2">
              <Wrench className="h-4 w-4 text-slate-500" />
              <h3 className="text-sm font-bold text-slate-900">
                Ringkasan Servis Kendaraan
              </h3>
            </div>

            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-3">
              <div>
                <p className="text-[11px] text-slate-400">
                  Total Biaya Servis ({monthMeta.label})
                </p>
                <p className="mt-0.5 text-base font-bold text-slate-900">
                  {formatRupiah(serviceAnalytics.totalServiceCost)}
                </p>
              </div>
              <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 border border-slate-200/80">
                {serviceAnalytics.logCount} catatan
              </span>
            </div>

            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Jadwal Servis Mendatang (≤ 30 Hari / Terlewat)
              </p>

              {serviceAnalytics.upcomingSchedules.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 py-5 text-center text-xs text-slate-400">
                  Semua jadwal servis aman (tidak ada yang jatuh tempo dalam 30
                  hari ke depan).
                </div>
              ) : (
                <div className="space-y-2">
                  {serviceAnalytics.upcomingSchedules.map((sched) => {
                    const isOverdue = sched.daysRemaining < 0
                    const isSoon =
                      sched.daysRemaining >= 0 && sched.daysRemaining <= 7
                    const badgeClass = isOverdue
                      ? 'bg-rose-100 text-rose-700'
                      : isSoon
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-sky-50 text-sky-700'
                    const badgeText = isOverdue
                      ? `Terlewat ${Math.abs(sched.daysRemaining)}h`
                      : sched.daysRemaining === 0
                        ? 'Hari ini'
                        : `H-${sched.daysRemaining}`

                    return (
                      <div
                        key={sched.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-slate-900">
                            {sched.vehicle_name} — {sched.service_type}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            Target: {formatShortDate(sched.next_service_date)}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${badgeClass}`}
                        >
                          {badgeText}
                        </span>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </section>
          </div>
        </>
      )}
    </div>
  )
}
