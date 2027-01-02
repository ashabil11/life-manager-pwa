import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  CalendarCheck,
  Check,
  Eye,
  EyeOff,
  Flame,
  HandCoins,
  HelpCircle,
  Loader2,
  Mic,
  MicOff,
  ReceiptText,
  Settings,
  Users,
  Wand2,
  Wrench,
} from 'lucide-react'
import { loadAiRules } from '../lib/aiRules'
import { AiHelpModal, AiRulesModal } from './AiRulesAndHelpModals'
import {
  computeNextRecurrenceIso,
  formatDateTime,
  formatRupiah,
  formatShortDate,
  getCurrentMonthRange,
  getDaysRemaining,
  getTodayDateString,
  parseTransferDescription,
} from '../lib/format'
import {
  applyWorkspaceScope,
  getWorkspaceFields,
  useWorkspace,
} from '../context/WorkspaceContext'
import { ensureDefaultCategories } from '../lib/defaultCategories'
import { supabase } from '../lib/supabase'
import SubscriptionIcon from './SubscriptionIcon'

export default function HomeTab({
  userId,
  refreshKey = 0,
  hideBalances = false,
  onToggleHideBalances,
  onNavigateTab,
  onFinanceChanged,
  notificationPrefs = { enabled: true, bills: true },
}) {
  const { activeWorkspace } = useWorkspace()
  const billsReminderEnabled =
    notificationPrefs?.enabled !== false && notificationPrefs?.bills !== false
  const [wallets, setWallets] = useState([])
  const [categories, setCategories] = useState([])
  const [transactions, setTransactions] = useState([])
  const [agendas, setAgendas] = useState([])
  const [schedules, setSchedules] = useState([])
  const [debts, setDebts] = useState([])
  const [bills, setBills] = useState([])
  const [sharedSubsDue, setSharedSubsDue] = useState([])
  const [habitProgress, setHabitProgress] = useState({ done: 0, total: 0 })

  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [toastMessage, setToastMessage] = useState('')
  const [completingAgendaId, setCompletingAgendaId] = useState(null)

  // Quick AI Magic Input di Beranda
  const [magicText, setMagicText] = useState('')
  const [aiRules, setAiRules] = useState(() => loadAiRules())
  const [isAiRulesModalOpen, setIsAiRulesModalOpen] = useState(false)
  const [isAiHelpModalOpen, setIsAiHelpModalOpen] = useState(false)
  const [isParsingMagic, setIsParsingMagic] = useState(false)
  const [isListening, setIsListening] = useState(false)
  const [parsedItems, setParsedItems] = useState([])
  const [isSavingParsed, setIsSavingParsed] = useState(false)

  const monthRange = useMemo(() => getCurrentMonthRange(), [])
  const currentMonthKey = monthRange.start.slice(0, 7)
  const todayStr = useMemo(() => getTodayDateString(), [])
  const todayDayOfMonth = new Date().getDate()

  const isSpeechSupported =
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition)

  const displayMoney = (amount) =>
    hideBalances ? 'Rp •••••••' : formatRupiah(amount)

  const showToast = (msg) => {
    setToastMessage(msg)
    setTimeout(() => setToastMessage(''), 3500)
  }

  const fetchHomeData = useCallback(async () => {
    if (!supabase || !userId) return
    setErrorMessage('')
    try {
      const endOfToday = new Date()
      endOfToday.setHours(23, 59, 59, 999)

      const [
        walletsRes,
        categoriesRes,
        txRes,
        agendasRes,
        schedulesRes,
        debtsRes,
        billsRes,
        habitsRes,
        habitLogsRes,
        sharedSubsRes,
      ] = await Promise.all([
        applyWorkspaceScope(
          supabase
            .from('wallets')
            .select('id, name, initial_balance, is_archived, icon'),
          userId,
          activeWorkspace,
        ).order('created_at', { ascending: true }),
        supabase
          .from('categories')
          .select('id, name, type')
          .order('created_at', { ascending: true }),
        applyWorkspaceScope(
          supabase
            .from('transactions')
            .select('id, type, amount, wallet_id, transaction_date, description'),
          userId,
          activeWorkspace,
        ),
        supabase
          .from('agendas')
          .select('*')
          .neq('status', 'completed')
          .lte('due_at', endOfToday.toISOString())
          .order('due_at', { ascending: true }),
        supabase
          .from('maintenance_schedules')
          .select('*')
          .order('next_service_date', { ascending: true })
          .limit(3),
        applyWorkspaceScope(
          supabase.from('debts').select('*').neq('status', 'paid'),
          userId,
          activeWorkspace,
        ).order('due_date', { ascending: true, nullsFirst: false }),
        applyWorkspaceScope(
          supabase.from('recurring_bills').select('*'),
          userId,
          activeWorkspace,
        ).order('due_day', { ascending: true }),
        supabase.from('habits').select('id'),
        supabase
          .from('habit_logs')
          .select('habit_id')
          .eq('completed_date', todayStr),
        applyWorkspaceScope(
          supabase.from('shared_subscriptions').select('*'),
          userId,
          activeWorkspace,
        ).order('billing_day', { ascending: true }),
      ])

      if (walletsRes.error) throw walletsRes.error
      if (categoriesRes.error) throw categoriesRes.error
      if (txRes.error) throw txRes.error
      if (agendasRes.error) throw agendasRes.error
      if (schedulesRes.error) throw schedulesRes.error
      if (debtsRes.error) throw debtsRes.error
      if (billsRes.error) throw billsRes.error

      const fetchedBills = billsRes.data ?? []
      let fetchedWallets = walletsRes.data ?? []

      // Auto-buat 1 dompet bawaan "Tunai" untuk akun baru di Mode Pribadi jika masih 0 dompet
      if (fetchedWallets.length === 0 && !activeWorkspace) {
        const { data: createdWallet, error: createWalletErr } = await supabase
          .from('wallets')
          .insert({
            user_id: userId,
            name: 'Tunai',
            initial_balance: 0,
            icon: 'cash',
            workspace_id: null,
          })
          .select('id, name, initial_balance, is_archived, icon')
          .single()
        if (!createWalletErr && createdWallet) {
          fetchedWallets = [createdWallet]
        }
      }

      let fetchedCategories = categoriesRes.data ?? []
      if (fetchedCategories.length === 0) {
        fetchedCategories = await ensureDefaultCategories(supabase, userId)
      }

      setWallets(fetchedWallets)
      setCategories(fetchedCategories)
      setTransactions(txRes.data ?? [])
      setAgendas(agendasRes.data ?? [])
      setSchedules(schedulesRes.data ?? [])
      setDebts(debtsRes.data ?? [])
      setBills(fetchedBills)

      // Hitung langganan bersama yang H-3 s/d lewat jatuh tempo dan masih ada yang belum bayar
      const fetchedSubs = sharedSubsRes.data ?? []
      if (fetchedSubs.length > 0) {
        const subIds = fetchedSubs.map((s) => s.id)
        const [sharedMembersRes, sharedPaymentsRes] = await Promise.all([
          supabase
            .from('shared_subscription_members')
            .select('*')
            .in('subscription_id', subIds),
          supabase
            .from('shared_subscription_payments')
            .select('*')
            .in('subscription_id', subIds)
            .eq('billing_month', currentMonthKey),
        ])
        const fetchedMembers = sharedMembersRes.data ?? []
        const paidMemberIds = new Set(
          (sharedPaymentsRes.data ?? [])
            .filter((p) => Boolean(p.is_paid))
            .map((p) => p.member_id),
        )
        const dueSharedSubs = fetchedSubs
          .filter(
            (s) =>
              s.is_active !== false &&
              (Number(s.billing_day) || 1) - todayDayOfMonth <= 3,
          )
          .map((s) => {
            const subMembers = fetchedMembers.filter(
              (m) => m.subscription_id === s.id,
            )
            const unpaidMembers = subMembers.filter(
              (m) => !paidMemberIds.has(m.id),
            )
            return {
              ...s,
              totalMembers: subMembers.length,
              unpaidCount: unpaidMembers.length,
            }
          })
          .filter((s) => s.unpaidCount > 0)
        setSharedSubsDue(dueSharedSubs)
      } else {
        setSharedSubsDue([])
      }

      const totalHabits = (habitsRes.data ?? []).length
      const doneHabitIds = new Set(
        (habitLogsRes.data ?? []).map((l) => l.habit_id),
      )
      setHabitProgress({ done: doneHabitIds.size, total: totalHabits })

      // Notifikasi Browser Tagihan H-3 (maksimal 1x sehari via localStorage)
      const dueSoon = fetchedBills.filter(
        (b) =>
          b.is_active !== false &&
          b.last_paid_month !== currentMonthKey &&
          (Number(b.due_day) || 1) - todayDayOfMonth <= 3,
      )
      if (
        billsReminderEnabled &&
        dueSoon.length > 0 &&
        typeof window !== 'undefined' &&
        'Notification' in window &&
        window.Notification.permission === 'granted'
      ) {
        try {
          const lastNotified = localStorage.getItem('lm_bill_notif_date')
          if (lastNotified !== todayStr) {
            localStorage.setItem('lm_bill_notif_date', todayStr)
            const names = dueSoon
              .slice(0, 2)
              .map((b) => b.name)
              .join(', ')
            new window.Notification('Pengingat Tagihan — My Life Manager', {
              body: `Ada ${dueSoon.length} tagihan jatuh tempo (<= 3 hari): ${names}`,
              icon: '/pwa-192x192.png',
            })
          }
        } catch {
          // Abaikan jika browser membatasi Notification constructor
        }
      }
    } catch (err) {
      setErrorMessage(
        err?.message || 'Gagal memuat ringkasan Beranda dari Supabase.',
      )
    } finally {
      setIsLoading(false)
    }
  }, [userId, activeWorkspace, todayStr, currentMonthKey, todayDayOfMonth])

  useEffect(() => {
    fetchHomeData()
  }, [fetchHomeData, refreshKey])

  // 1. Ringkasan Saldo
  const financeSummary = useMemo(() => {
    let totalIncomeAll = 0
    let totalExpenseAll = 0
    let monthlyIncome = 0
    let monthlyExpense = 0

    transactions.forEach((tx) => {
      const amount = Number(tx.amount) || 0
      const dateStr = tx.transaction_date || ''
      const inCurrentMonth =
        dateStr >= monthRange.start && dateStr <= monthRange.end

      if (tx.type === 'income') {
        totalIncomeAll += amount
        if (inCurrentMonth) monthlyIncome += amount
      } else if (tx.type === 'expense') {
        totalExpenseAll += amount
        if (inCurrentMonth) monthlyExpense += amount
      } else if (tx.type === 'transfer') {
        // Transfer tidak mengubah total saldo keseluruhan
        parseTransferDescription(tx.description)
      }
    })

    const totalInitial = wallets.reduce(
      (sum, w) => sum + (Number(w.initial_balance) || 0),
      0,
    )

    return {
      totalBalance: totalInitial + totalIncomeAll - totalExpenseAll,
      monthlyIncome,
      monthlyExpense,
    }
  }, [wallets, transactions, monthRange])

  // 4. Utang & Piutang Aktif
  const debtSummary = useMemo(() => {
    let totalHutang = 0
    let totalPiutang = 0
    debts.forEach((d) => {
      if (d.type === 'piutang') totalPiutang += Number(d.amount) || 0
      else totalHutang += Number(d.amount) || 0
    })
    const nearest = debts.find((d) => d.due_date) || debts[0] || null
    return { totalHutang, totalPiutang, nearest }
  }, [debts])

  // Quick Complete Agenda
  const handleCompleteAgenda = async (agenda) => {
    if (!supabase || !userId || completingAgendaId) return
    setCompletingAgendaId(agenda.id)
    setErrorMessage('')
    try {
      const { error: updateErr } = await supabase
        .from('agendas')
        .update({
          status: 'completed',
          completed_at: new Date().toISOString(),
        })
        .eq('id', agenda.id)
      if (updateErr) throw updateErr

      if (
        agenda.recurrence &&
        agenda.recurrence !== 'none' &&
        ['daily', 'weekly', 'monthly'].includes(agenda.recurrence)
      ) {
        const nextDueAt = computeNextRecurrenceIso(
          agenda.due_at,
          agenda.recurrence,
        )
        await supabase.from('agendas').insert({
          user_id: userId,
          title: agenda.title,
          notes: agenda.notes || null,
          due_at: nextDueAt,
          priority: agenda.priority || 'medium',
          recurrence: agenda.recurrence,
          status: 'pending',
        })
      }

      setAgendas((prev) => prev.filter((a) => a.id !== agenda.id))
      showToast(`Agenda "${agenda.title}" ditandai selesai.`)
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menyelesaikan agenda.')
    } finally {
      setCompletingAgendaId(null)
    }
  }

  // Quick AI Magic Input handlers
  const resolveCategoryId = (categoryName, type) => {
    const pool = categories.filter((c) => c.type === type)
    if (pool.length === 0) return null
    if (!categoryName) return pool[0].id
    const target = categoryName.toLowerCase()
    const matched =
      pool.find((c) => c.name.toLowerCase() === target) ||
      pool.find(
        (c) =>
          c.name.toLowerCase().includes(target) ||
          target.includes(c.name.toLowerCase()),
      )
    return matched ? matched.id : pool[0].id
  }

  const resolveWalletId = (walletName) => {
    if (wallets.length === 0) return null
    if (!walletName) return wallets[0].id
    const target = walletName.toLowerCase()
    const matched =
      wallets.find((w) => w.name.toLowerCase() === target) ||
      wallets.find(
        (w) =>
          w.name.toLowerCase().includes(target) ||
          target.includes(w.name.toLowerCase()),
      )
    return matched ? matched.id : wallets[0].id
  }

  const handleVoiceDictation = () => {
    if (!isSpeechSupported || isListening) return
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition
    const recognition = new SpeechRec()
    recognition.lang = 'id-ID'
    recognition.interimResults = false
    recognition.maxAlternatives = 1

    setIsListening(true)
    setErrorMessage('')

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || ''
      if (transcript) {
        setMagicText((prev) => (prev ? `${prev} ${transcript}` : transcript))
      }
    }
    recognition.onerror = () => {
      setErrorMessage(
        'Gagal menangkap suara. Pastikan izin mikrofon di browser aktif.',
      )
      setIsListening(false)
    }
    recognition.onend = () => setIsListening(false)
    recognition.start()
  }

  const handleMagicParse = async (e) => {
    e?.preventDefault()
    if (!magicText.trim() || isParsingMagic) return
    if (wallets.length === 0 || categories.length === 0) {
      setErrorMessage(
        'Buat dompet & kategori awal di tab Keuangan terlebih dahulu.',
      )
      return
    }
    setErrorMessage('')
    setParsedItems([])
    setIsParsingMagic(true)

    try {
      const response = await fetch('/api/ai/parse-transaction', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: magicText.trim(),
          aiRules,
          aliases: aiRules.aliases || '',
          categories: categories.map((c) => ({
            id: c.id,
            name: c.name,
            type: c.type,
          })),
          wallets: wallets.map((w) => ({ id: w.id, name: w.name })),
          today: getTodayDateString(),
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(data?.error || 'Gagal memproses kalimat dengan AI.')
      }

      const rawList = Array.isArray(data.items)
        ? data.items.filter(
            (i) => i.intent === 'transaction' || i.intent === 'reimburse',
          )
        : Array.isArray(data.transactions)
          ? data.transactions
          : []
      if (rawList.length === 0) {
        throw new Error('Tidak ada transaksi yang terdeteksi dari teks.')
      }

      setParsedItems(
        rawList.map((item, idx) => {
          const nextType = item.type === 'income' ? 'income' : 'expense'
          const catId =
            item.category_id || resolveCategoryId(item.category, nextType)
          const walId = item.wallet_id || resolveWalletId(item.wallet)
          return {
            ...item,
            _key: `${Date.now()}-${idx}`,
            type: nextType,
            notes: item.description || item.notes || '',
            category_id: catId,
            wallet_id: walId,
            category_label:
              categories.find((c) => c.id === catId)?.name ||
              item.category ||
              'Lainnya',
            wallet_label:
              wallets.find((w) => w.id === walId)?.name ||
              wallets[0]?.name ||
              'Dompet',
            transaction_date: item.date || getTodayDateString(),
          }
        }),
      )
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal memproses AI Magic Input.')
    } finally {
      setIsParsingMagic(false)
    }
  }

  const handleSaveParsed = async () => {
    if (!supabase || !userId || parsedItems.length === 0 || isSavingParsed) {
      return
    }
    setIsSavingParsed(true)
    setErrorMessage('')
    try {
      const payloads = parsedItems.map((item) => {
        const itemsJsonPayload =
          Array.isArray(item.sub_items) && item.sub_items.length > 0
            ? item.sub_items.map((s) => ({
                name: s.name,
                qty: Number(s.qty) || 1,
                amount: Math.round(Number(s.price) || 0),
              }))
            : null
        return {
          user_id: userId,
          wallet_id: item.wallet_id,
          category_id: item.category_id,
          type: item.type,
          amount: Number(item.amount),
          transaction_date: item.transaction_date,
          description: item.notes || null,
          ...(itemsJsonPayload ? { items_json: itemsJsonPayload } : {}),
          ...getWorkspaceFields(activeWorkspace, true),
        }
      })
      const { error } = await supabase.from('transactions').insert(payloads)
      if (error) throw error

      const count = payloads.length
      setParsedItems([])
      setMagicText('')
      showToast(`${count} transaksi berhasil disimpan!`)
      onFinanceChanged?.()
      await fetchHomeData()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menyimpan transaksi.')
    } finally {
      setIsSavingParsed(false)
    }
  }

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-slate-500">
        <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
        <p className="mt-2 text-xs font-medium">Memuat Beranda...</p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{errorMessage}</span>
        </div>
      )}

      {toastMessage && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-700">
          {toastMessage}
        </div>
      )}

      {/* Akses Cepat AI Magic Input */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
        <form onSubmit={handleMagicParse} className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wand2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Catat Cepat dengan AI
              </h2>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setIsAiHelpModalOpen(true)}
                aria-label="Panduan Cepat Voice AI"
                title="Panduan Cepat Voice AI"
                className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-emerald-600 dark:hover:bg-slate-800 dark:hover:text-emerald-400"
              >
                <HelpCircle className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setIsAiRulesModalOpen(true)}
                aria-label="Aturan & Kamus Voice AI"
                title="Aturan & Kamus Voice AI"
                className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-indigo-600 dark:hover:bg-slate-800 dark:hover:text-indigo-400"
              >
                <Settings className="h-4 w-4" />
              </button>
            </div>
          </div>

          <AiRulesModal
            isOpen={isAiRulesModalOpen}
            onClose={() => setIsAiRulesModalOpen(false)}
            rules={aiRules}
            onSaved={(next) => setAiRules(next)}
          />
          <AiHelpModal
            isOpen={isAiHelpModalOpen}
            onClose={() => setIsAiHelpModalOpen(false)}
            rules={aiRules}
            onOpenRules={() => setIsAiRulesModalOpen(true)}
          />

          <div className="flex items-center gap-2">
            <input
              id="home-magic-input"
              type="text"
              value={magicText}
              onChange={(e) => setMagicText(e.target.value)}
              placeholder='Ketik / dikte: "Ngopi 18rb dan bensin 30rb pakai Cash"'
              className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
            />
            {isSpeechSupported && (
              <button
                type="button"
                onClick={handleVoiceDictation}
                aria-label="Dikte suara"
                title="Dikte suara (id-ID)"
                className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition ${
                  isListening
                    ? 'border-rose-500 bg-rose-500 text-white animate-pulse'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {isListening ? (
                  <MicOff className="h-4 w-4" />
                ) : (
                  <Mic className="h-4 w-4" />
                )}
              </button>
            )}
            <button
              type="submit"
              disabled={isParsingMagic || !magicText.trim()}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              {isParsingMagic ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Wand2 className="h-3.5 w-3.5" />
              )}
              <span>Proses AI</span>
            </button>
          </div>
        </form>

        {parsedItems.length > 0 && (
          <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
            <div className="space-y-1.5">
              {parsedItems.map((item) => (
                <div
                  key={item._key}
                  className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900">
                      {item.notes || item.category_label}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {item.category_label} • {item.wallet_label}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 font-bold ${
                      item.type === 'income'
                        ? 'text-emerald-600'
                        : 'text-rose-600'
                    }`}
                  >
                    {item.type === 'income' ? '+' : '-'}
                    {formatRupiah(item.amount)}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleSaveParsed}
                disabled={isSavingParsed}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
              >
                {isSavingParsed ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <span>
                    Simpan {parsedItems.length > 1 ? `Semua (${parsedItems.length})` : 'Transaksi'}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setParsedItems([])}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Batal
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Pengingat Tagihan Jatuh Tempo <= 3 Hari */}
      {(() => {
        if (!billsReminderEnabled) return null
        const dueSoonBills = bills.filter(
          (b) =>
            b.is_active !== false &&
            b.last_paid_month !== currentMonthKey &&
            (Number(b.due_day) || 1) - todayDayOfMonth <= 3,
        )
        if (dueSoonBills.length === 0) return null
        return (
          <section className="rounded-2xl border border-amber-300/80 bg-amber-50/70 p-4 shadow-2xs dark:border-amber-500/30 dark:bg-amber-500/10">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ReceiptText className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-amber-200">
                  Tagihan Jatuh Tempo (&le; 3 Hari)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab?.('rencana')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:underline dark:text-amber-300"
              >
                <span>Bayar di Rencana</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {dueSoonBills.map((bill) => {
                const diff = (Number(bill.due_day) || 1) - todayDayOfMonth
                return (
                  <div
                    key={bill.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-white/90 px-3 py-2 text-xs dark:bg-slate-900/80"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900">
                        {bill.name}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {diff < 0
                          ? `Terlewat (tgl ${bill.due_day})`
                          : diff === 0
                            ? 'Jatuh tempo hari ini'
                            : `H-${diff} (tgl ${bill.due_day})`}
                      </p>
                    </div>
                    <span className="shrink-0 font-bold text-amber-700 dark:text-amber-300">
                      {displayMoney(bill.amount)}
                    </span>
                  </div>
                )
              })}
            </div>
          </section>
        )
      })()}

      {/* Pengingat Patungan / Langganan Bersama Jatuh Tempo <= 3 Hari */}
      {billsReminderEnabled && sharedSubsDue.length > 0 && (
        <section
          role="button"
          tabIndex={0}
          onClick={() => onNavigateTab?.('rencana', 'patungan')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              onNavigateTab?.('rencana', 'patungan')
            }
          }}
          className="cursor-pointer rounded-2xl border border-emerald-300/80 bg-emerald-50/70 p-4 shadow-2xs transition hover:border-emerald-400 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:hover:border-emerald-400/50"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-emerald-200">
                Pengingat Patungan (&le; 3 Hari)
              </h2>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <span>Kirim WA</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {sharedSubsDue.map((sub) => {
              const diff = (Number(sub.billing_day) || 1) - todayDayOfMonth
              return (
                <div
                  key={sub.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-white/90 px-3 py-2 text-xs dark:bg-slate-900/80"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <SubscriptionIcon
                      icon={sub.icon}
                      name={sub.name}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900 dark:text-white">
                        {sub.name}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {diff < 0
                          ? `Lewat jatuh tempo (tgl ${sub.billing_day})`
                          : diff === 0
                            ? 'Jatuh tempo hari ini'
                            : `H-${diff} (tgl ${sub.billing_day})`}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                    {sub.unpaidCount} belum bayar
                  </span>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {/* Ringkasan Progres Habit Hari Ini */}
      {habitProgress.total > 0 && (
        <section className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-2xs">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
              <Flame className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-900">
                  Progres Habit Hari Ini
                </span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  {habitProgress.done}/{habitProgress.total} Selesai
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                  style={{
                    width: `${Math.round(
                      (habitProgress.done / habitProgress.total) * 100,
                    )}%`,
                  }}
                />
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab?.('agenda')}
            className="shrink-0 rounded-xl border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
          >
            Buka
          </button>
        </section>
      )}

      {/* Grid 4 Kartu Ringkasan (1 kolom HP, 2 kolom Tablet/Laptop) */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Kartu A: Ringkasan Saldo */}
        <section className="rounded-2xl bg-slate-900 p-5 text-white shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-300">
              Total Saldo Keseluruhan
            </p>
            <button
              type="button"
              onClick={onToggleHideBalances}
              aria-label={
                hideBalances ? 'Tampilkan saldo' : 'Sembunyikan saldo'
              }
              className="rounded-lg p-1.5 text-slate-300 transition hover:bg-slate-800 hover:text-white"
            >
              {hideBalances ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
          <p className="mt-1 text-2xl font-bold tracking-tight">
            {displayMoney(financeSummary.totalBalance)}
          </p>

          <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-slate-800 pt-3.5">
            <div className="rounded-xl bg-slate-800/70 px-3 py-2.5">
              <div className="flex items-center gap-1.5 text-[11px] text-emerald-300">
                <ArrowDownLeft className="h-3.5 w-3.5" />
                <span>Pemasukan</span>
              </div>
              <p className="mt-1 truncate text-sm font-semibold text-white">
                {displayMoney(financeSummary.monthlyIncome)}
              </p>
            </div>
            <div className="rounded-xl bg-slate-800/70 px-3 py-2.5">
              <div className="flex items-center gap-1.5 text-[11px] text-rose-300">
                <ArrowUpRight className="h-3.5 w-3.5" />
                <span>Pengeluaran</span>
              </div>
              <p className="mt-1 truncate text-sm font-semibold text-white">
                {displayMoney(financeSummary.monthlyExpense)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab?.('keuangan')}
            className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-300 hover:text-white"
          >
            <span>Lihat detail Keuangan</span>
            <ArrowRight className="h-3 w-3" />
          </button>
        </section>

        {/* Kartu B: Agenda Hari Ini */}
        <section className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarCheck className="h-4 w-4 text-slate-500" />
                <h2 className="text-sm font-bold text-slate-900">
                  Agenda Hari Ini &amp; Terlewat
                </h2>
              </div>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                {agendas.length}
              </span>
            </div>

            {agendas.length === 0 ? (
              <p className="mt-4 text-xs text-slate-400">
                Semua agenda hari ini sudah selesai!
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {agendas.slice(0, 4).map((agenda) => (
                  <div
                    key={agenda.id}
                    className="flex items-start gap-2.5 rounded-xl bg-slate-50 px-3 py-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => handleCompleteAgenda(agenda)}
                      disabled={completingAgendaId === agenda.id}
                      aria-label={`Tandai ${agenda.title} selesai`}
                      className="mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded border border-slate-300 bg-white text-emerald-600 hover:border-emerald-600 disabled:opacity-50"
                    >
                      {completingAgendaId === agenda.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Check className="h-3 w-3 opacity-0 hover:opacity-100" />
                      )}
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-slate-900">
                        {agenda.title}
                      </p>
                      {agenda.due_at && (
                        <p className="text-[11px] text-slate-400">
                          {formatDateTime(agenda.due_at)}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab?.('agenda')}
            className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-900"
          >
            <span>Buka semua Agenda</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </section>

        {/* Kartu C: Servis Terdekat */}
        <section className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
          <div>
            <div className="flex items-center gap-2">
              <Wrench className="h-4 w-4 text-slate-500" />
              <h2 className="text-sm font-bold text-slate-900">
                Servis Terdekat
              </h2>
            </div>

            {schedules.length === 0 ? (
              <p className="mt-4 text-xs text-slate-400">
                Belum ada jadwal servis kendaraan.
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {schedules.map((sched) => {
                  const days = getDaysRemaining(sched.next_service_date)
                  const isOverdue = days !== null && days < 0
                  const isSoon = days !== null && days >= 0 && days <= 7
                  const badgeClass = isOverdue
                    ? 'bg-rose-100 text-rose-700'
                    : isSoon
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-100 text-emerald-700'
                  const badgeText =
                    days === null
                      ? '-'
                      : isOverdue
                        ? `Terlewat ${Math.abs(days)}h`
                        : days === 0
                          ? 'Hari ini'
                          : `H-${days}`

                  return (
                    <div
                      key={sched.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2.5"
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

          <button
            type="button"
            onClick={() => onNavigateTab?.('servis')}
            className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-900"
          >
            <span>Kelola jadwal Servis</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </section>

        {/* Kartu D: Utang & Piutang Aktif */}
        <section className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
          <div>
            <div className="flex items-center gap-2">
              <HandCoins className="h-4 w-4 text-slate-500" />
              <h2 className="text-sm font-bold text-slate-900">
                Utang &amp; Piutang Aktif
              </h2>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-rose-50/70 px-3 py-2.5 dark:bg-rose-500/10">
                <p className="text-[11px] text-rose-700 dark:text-rose-300">
                  Total Utang
                </p>
                <p className="mt-0.5 truncate text-sm font-bold text-rose-700 dark:text-rose-300">
                  {displayMoney(debtSummary.totalHutang)}
                </p>
              </div>
              <div className="rounded-xl bg-emerald-50/70 px-3 py-2.5 dark:bg-emerald-500/10">
                <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                  Total Piutang
                </p>
                <p className="mt-0.5 truncate text-sm font-bold text-emerald-700 dark:text-emerald-300">
                  {displayMoney(debtSummary.totalPiutang)}
                </p>
              </div>
            </div>

            {debtSummary.nearest ? (
              <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2.5 text-xs">
                <p className="text-[11px] text-slate-400">
                  Jatuh tempo terdekat:
                </p>
                <p className="mt-0.5 font-semibold text-slate-900">
                  {debtSummary.nearest.type === 'piutang' ? 'Piutang' : 'Utang'}{' '}
                  — {debtSummary.nearest.person_name} (
                  {displayMoney(debtSummary.nearest.amount)})
                </p>
                {debtSummary.nearest.due_date && (
                  <p className="text-[11px] text-slate-400">
                    Tempo: {formatShortDate(debtSummary.nearest.due_date)}
                  </p>
                )}
              </div>
            ) : (
              <p className="mt-3 text-xs text-slate-400">
                Tidak ada utang atau piutang aktif.
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab?.('rencana')}
            className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-900"
          >
            <span>Lihat di Rencana</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </section>
      </div>
    </div>
  )
}
