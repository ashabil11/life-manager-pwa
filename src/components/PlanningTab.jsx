import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coins,
  Edit3,
  HandCoins,
  Landmark,
  Loader2,
  PiggyBank,
  Plus,
  ReceiptText,
  Share2,
  Target,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import {
  encodeTransferDescription,
  formatNumberInput,
  formatRupiah,
  formatShortDate,
  getCurrentMonthRange,
  getTodayDateString,
  terbilangRupiah,
} from '../lib/format'
import {
  applyWorkspaceScope,
  getWorkspaceFields,
  useWorkspace,
} from '../context/WorkspaceContext'
import { supabase } from '../lib/supabase'
import CurrencyInput from './CurrencyInput'
import AddExpenseToEventModal from './AddExpenseToEventModal'
import CalculatorSection from './CalculatorSection'
import NetWorthSection from './NetWorthSection'
import ShareEventModal from './ShareEventModal'
import SharedSubscriptionsSection from './SharedSubscriptionsSection'
import SplitBillItemModal from './SplitBillItemModal'

const SUB_TABS = [
  { id: 'anggaran', label: 'Anggaran', icon: Target },
  { id: 'tabungan', label: 'Tabungan', icon: PiggyBank },
  { id: 'utang', label: 'Utang/Piutang', icon: HandCoins },
  { id: 'tagihan', label: 'Tagihan', icon: ReceiptText },
  { id: 'patungan', label: 'Patungan', icon: Users },
  { id: 'aset', label: 'Aset & Net Worth', icon: Landmark },
  { id: 'kalkulator', label: 'Kalkulator', icon: Calculator },
]

function generateShareToken(length = 12) {
  const chars =
    'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
  const bytes = new Uint8Array(length)
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256)
    }
  }
  return Array.from(bytes, (b) => chars[b % chars.length]).join('')
}

function parseLegacyEventMeta(description = '') {
  const raw = (description || '').trim()
  const match = raw.match(
    /^Patungan\s+(.+?)(?:\s*\((\d+)\s*orang\))?(?:\s*[—-]\s*Rincian\s*\(\d+\s*item\):\s*(.+))?$/i,
  )
  if (!match) {
    return {
      title: raw.replace(/^Patungan[:\s-]*/i, '').trim() || 'Patungan Acara',
      peopleCount: null,
      itemsJson: [],
    }
  }

  const title = (match[1] || '').replace(/[:\s-]+$/, '').trim() || 'Patungan Acara'
  const peopleCount = match[2] ? parseInt(match[2], 10) : null
  const itemsRaw = match[3] || ''
  const itemsJson = []

  if (itemsRaw) {
    const itemRegex = /([^,]+?)\s*\(([0-9.]+)\)/g
    let m
    while ((m = itemRegex.exec(itemsRaw)) !== null) {
      const name = (m[1] || '').trim()
      const amt = parseInt((m[2] || '').replace(/\./g, ''), 10) || 0
      if (name && amt > 0) {
        itemsJson.push({ name, amount: amt })
      }
    }
  }

  return { title, peopleCount, itemsJson }
}

export default function PlanningTab({
  userId,
  refreshKey = 0,
  hideBalances = false,
  onFinanceChanged,
  initialSubTab = null,
}) {
  const { activeWorkspace, workspaces } = useWorkspace()
  const primarySharedWorkspace = workspaces?.[0] || null
  const [subTab, setSubTab] = useState(initialSubTab || 'anggaran')

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab)
    }
  }, [initialSubTab])
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [toastMessage, setToastMessage] = useState('')

  // Shared finance metadata
  const [wallets, setWallets] = useState([])
  const [sharedWorkspaceWallets, setSharedWorkspaceWallets] = useState([])
  const [categories, setCategories] = useState([])
  const [monthExpenses, setMonthExpenses] = useState([])

  // 1. Budgets state
  const [budgets, setBudgets] = useState([])
  const [isBudgetModalOpen, setIsBudgetModalOpen] = useState(false)
  const [editingBudget, setEditingBudget] = useState(null)
  const [budgetCategory, setBudgetCategory] = useState('')
  const [budgetLimit, setBudgetLimit] = useState('')
  const [isSavingBudget, setIsSavingBudget] = useState(false)

  // 2. Savings Goals state
  const [goals, setGoals] = useState([])
  const [isGoalModalOpen, setIsGoalModalOpen] = useState(false)
  const [editingGoal, setEditingGoal] = useState(null)
  const [goalName, setGoalName] = useState('')
  const [goalTarget, setGoalTarget] = useState('')
  const [goalCurrent, setGoalCurrent] = useState('0')
  const [goalDeadline, setGoalDeadline] = useState('')
  const [isSavingGoal, setIsSavingGoal] = useState(false)

  // Top-up Tabungan modal
  const [topUpGoal, setTopUpGoal] = useState(null)
  const [topUpAmount, setTopUpAmount] = useState('')
  const [topUpDeductWallet, setTopUpDeductWallet] = useState(true)
  const [topUpWalletId, setTopUpWalletId] = useState('')
  const [isSavingTopUp, setIsSavingTopUp] = useState(false)

  // 3. Debts state
  const [debts, setDebts] = useState([])
  const [debtPayments, setDebtPayments] = useState([])
  const [expandedDebtPaymentsId, setExpandedDebtPaymentsId] = useState(null)
  const [deletingPaymentId, setDeletingPaymentId] = useState(null)
  const [debtFilter, setDebtFilter] = useState('unpaid')
  const [isDebtModalOpen, setIsDebtModalOpen] = useState(false)
  const [debtType, setDebtType] = useState('hutang')
  const [debtPerson, setDebtPerson] = useState('')
  const [debtAmount, setDebtAmount] = useState('')
  const [debtDescription, setDebtDescription] = useState('')
  const [debtDueDate, setDebtDueDate] = useState('')
  const [debtFromInternalWallet, setDebtFromInternalWallet] = useState(false)
  const [debtSourceWalletId, setDebtSourceWalletId] = useState('')
  const [debtDestWalletId, setDebtDestWalletId] = useState('')
  const [debtAutoTransfer, setDebtAutoTransfer] = useState(true)
  const [debtFromSharedSpace, setDebtFromSharedSpace] = useState(false)
  const [debtSharedSourceWalletId, setDebtSharedSourceWalletId] = useState('')
  const [debtPersonalDestWalletId, setDebtPersonalDestWalletId] = useState('')
  const [debtCreditPersonalWallet, setDebtCreditPersonalWallet] = useState(true)
  const [piutangSourceWalletId, setPiutangSourceWalletId] = useState('')
  const [piutangAutoDeduct, setPiutangAutoDeduct] = useState(true)
  const [isSavingDebt, setIsSavingDebt] = useState(false)

  // Settle / Bayar Cicilan Debt modal
  const [settlingDebt, setSettlingDebt] = useState(null)
  const [sharingEventId, setSharingEventId] = useState(null)
  const [addingExpenseEventId, setAddingExpenseEventId] = useState(null)
  const [isSplitBillModalOpen, setIsSplitBillModalOpen] = useState(false)
  const [coveringEventGroup, setCoveringEventGroup] = useState(null)
  const [coverPayerDebtId, setCoverPayerDebtId] = useState('')
  const [coverCustomPayer, setCoverCustomPayer] = useState('')
  const [coverWalletId, setCoverWalletId] = useState('')
  const [coverAmount, setCoverAmount] = useState('')
  const [coverDate, setCoverDate] = useState(getTodayDateString())
  const [coverShowSurplus, setCoverShowSurplus] = useState(false)
  const [coverSurplusMode, setCoverSurplusMode] = useState('personal') // 'personal' | 'titipan'
  const [coverTitipanName, setCoverTitipanName] = useState('')
  const [isCoveringEvent, setIsCoveringEvent] = useState(false)
  const [expandedEventGroups, setExpandedEventGroups] = useState(() => new Set())
  const [creatingLinkGroupKey, setCreatingLinkGroupKey] = useState(null)
  const [eventGroupPendingDelete, setEventGroupPendingDelete] = useState(null)
  const [isDeletingEventGroup, setIsDeletingEventGroup] = useState(false)
  const [settleWalletId, setSettleWalletId] = useState('')
  const [settleAmount, setSettleAmount] = useState('')
  const [settleAdminFee, setSettleAdminFee] = useState('0')
  const [settleDate, setSettleDate] = useState(getTodayDateString)
  const [settleAutoRecord, setSettleAutoRecord] = useState(true)
  const [isSettlingDebt, setIsSettlingDebt] = useState(false)

  // 4. Recurring Bills state
  const [bills, setBills] = useState([])
  const [isBillModalOpen, setIsBillModalOpen] = useState(false)
  const [editingBill, setEditingBill] = useState(null)
  const [billName, setBillName] = useState('')
  const [billAmount, setBillAmount] = useState('')
  const [billCategory, setBillCategory] = useState('')
  const [billDueDay, setBillDueDay] = useState('1')
  const [billNotes, setBillNotes] = useState('')
  const [billIsAutoDebit, setBillIsAutoDebit] = useState(false)
  const [billWalletId, setBillWalletId] = useState('')
  const [billCategoryId, setBillCategoryId] = useState('')
  const [isSavingBill, setIsSavingBill] = useState(false)

  // Pay Bill modal
  const [payingBill, setPayingBill] = useState(null)
  const [payBillAmount, setPayBillAmount] = useState('')
  const [payBillWalletId, setPayBillWalletId] = useState('')
  const [isPayingBill, setIsPayingBill] = useState(false)

  const monthRange = useMemo(() => getCurrentMonthRange(), [])
  const currentMonthKey = monthRange.start.slice(0, 7)
  const todayDayOfMonth = new Date().getDate()

  const displayMoney = (amount) =>
    hideBalances ? 'Rp •••••••' : formatRupiah(amount)

  const showToast = (msg) => {
    setToastMessage(msg)
    setTimeout(() => setToastMessage(''), 3500)
  }

  const fetchPlanningData = useCallback(async () => {
    if (!supabase || !userId) return
    setErrorMessage('')
    try {
      const [
        walletsRes,
        categoriesRes,
        txRes,
        budgetsRes,
        goalsRes,
        debtsRes,
        billsRes,
      ] = await Promise.all([
        applyWorkspaceScope(
          supabase.from('wallets').select('id, name, is_archived'),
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
            .select('id, amount, category_id, type, transaction_date')
            .eq('type', 'expense')
            .gte('transaction_date', monthRange.start)
            .lte('transaction_date', monthRange.end),
          userId,
          activeWorkspace,
        ),
        applyWorkspaceScope(
          supabase.from('budgets').select('*'),
          userId,
          activeWorkspace,
        ).order('created_at', { ascending: true }),
        applyWorkspaceScope(
          supabase.from('savings_goals').select('*'),
          userId,
          activeWorkspace,
        ).order('created_at', { ascending: false }),
        applyWorkspaceScope(
          supabase.from('debts').select('*'),
          userId,
          activeWorkspace,
        )
          .order('due_date', { ascending: true, nullsFirst: false })
          .order('created_at', { ascending: false }),
        applyWorkspaceScope(
          supabase.from('recurring_bills').select('*'),
          userId,
          activeWorkspace,
        ).order('due_day', { ascending: true }),
      ])

      if (walletsRes.error) throw walletsRes.error
      if (categoriesRes.error) throw categoriesRes.error
      if (txRes.error) throw txRes.error
      if (budgetsRes.error) throw budgetsRes.error
      if (goalsRes.error) throw goalsRes.error
      if (debtsRes.error) throw debtsRes.error
      if (billsRes.error) throw billsRes.error

      setWallets((walletsRes.data ?? []).filter((w) => !w.is_archived))
      setCategories(categoriesRes.data ?? [])
      setMonthExpenses(txRes.data ?? [])
      setBudgets(budgetsRes.data ?? [])
      setGoals(goalsRes.data ?? [])
      setDebts(debtsRes.data ?? [])
      setBills(billsRes.data ?? [])

      // Ambil riwayat cicilan (best-effort jika tabel debt_payments sudah dimigrasi)
      const { data: dpData, error: dpErr } = await applyWorkspaceScope(
        supabase.from('debt_payments').select('*'),
        userId,
        activeWorkspace,
      )
        .order('payment_date', { ascending: false })
        .order('created_at', { ascending: false })
      if (!dpErr && dpData) {
        setDebtPayments(dpData)
      } else {
        setDebtPayments([])
      }

      // Jika sedang di Mode Pribadi dan user tergabung di Ruang Bersama, ambil daftar dompet Ruang Bersama
      if (!activeWorkspace && primarySharedWorkspace?.id) {
        const { data: swData } = await supabase
          .from('wallets')
          .select('id, name, is_archived')
          .eq('workspace_id', primarySharedWorkspace.id)
          .order('created_at', { ascending: true })
        setSharedWorkspaceWallets((swData ?? []).filter((w) => !w.is_archived))
      } else {
        setSharedWorkspaceWallets([])
      }
    } catch (err) {
      setErrorMessage(
        err?.message || 'Gagal memuat data perencanaan dari Supabase.',
      )
    } finally {
      setIsLoading(false)
    }
  }, [userId, activeWorkspace, monthRange.start, monthRange.end])

  useEffect(() => {
    fetchPlanningData()
  }, [fetchPlanningData, refreshKey])

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense'),
    [categories],
  )

  const spentByCategoryName = useMemo(() => {
    const idToName = new Map()
    categories.forEach((c) => idToName.set(c.id, c.name))

    const totals = new Map()
    monthExpenses.forEach((tx) => {
      if (tx.type !== 'expense') return
      const name = idToName.get(tx.category_id)
      if (!name) return
      totals.set(name, (totals.get(name) || 0) + (Number(tx.amount) || 0))
    })
    return totals
  }, [categories, monthExpenses])

  // Helper: ensure category exists by name & type (returns category_id)
  const ensureCategoryId = async (name, type) => {
    const existing = categories.find(
      (c) => c.type === type && c.name.toLowerCase() === name.toLowerCase(),
    )
    if (existing) return existing.id

    const { data, error } = await supabase
      .from('categories')
      .insert({ user_id: userId, name, type })
      .select('id')
      .single()

    if (!error && data?.id) {
      return data.id
    }

    const fallback = categories.find((c) => c.type === type)
    return fallback?.id ?? null
  }

  // ==================== 1. BUDGETS HANDLERS ====================
  const openAddBudgetModal = () => {
    setEditingBudget(null)
    setBudgetCategory(expenseCategories[0]?.name ?? '')
    setBudgetLimit('')
    setIsBudgetModalOpen(true)
  }

  const openEditBudgetModal = (budget) => {
    setEditingBudget(budget)
    setBudgetCategory(budget.category || '')
    setBudgetLimit(String(budget.monthly_limit ?? ''))
    setIsBudgetModalOpen(true)
  }

  const handleSaveBudget = async (e) => {
    e.preventDefault()
    if (!supabase || !userId || isSavingBudget) return
    const trimmedCat = budgetCategory.trim()
    const numericLimit = Number(budgetLimit)
    if (!trimmedCat || !numericLimit || numericLimit <= 0) {
      setErrorMessage('Kategori dan batas anggaran (> 0) wajib diisi.')
      return
    }

    setIsSavingBudget(true)
    setErrorMessage('')
    try {
      if (editingBudget) {
        const { error } = await supabase
          .from('budgets')
          .update({ category: trimmedCat, monthly_limit: numericLimit })
          .eq('id', editingBudget.id)
        if (error) throw error
      } else {
        const { error } = await supabase.from('budgets').insert({
          user_id: userId,
          category: trimmedCat,
          monthly_limit: numericLimit,
          ...getWorkspaceFields(activeWorkspace),
        })
        if (error) throw error
      }
      setIsBudgetModalOpen(false)
      await fetchPlanningData()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menyimpan anggaran.')
    } finally {
      setIsSavingBudget(false)
    }
  }

  const handleDeleteBudget = async (id) => {
    if (!supabase) return
    try {
      const { error } = await supabase.from('budgets').delete().eq('id', id)
      if (error) throw error
      setBudgets((prev) => prev.filter((b) => b.id !== id))
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menghapus anggaran.')
    }
  }

  // ==================== 2. SAVINGS GOALS HANDLERS ====================
  const openAddGoalModal = () => {
    setEditingGoal(null)
    setGoalName('')
    setGoalTarget('')
    setGoalCurrent('0')
    setGoalDeadline('')
    setIsGoalModalOpen(true)
  }

  const openEditGoalModal = (goal) => {
    setEditingGoal(goal)
    setGoalName(goal.name || '')
    setGoalTarget(String(goal.target_amount ?? ''))
    setGoalCurrent(String(goal.current_amount ?? 0))
    setGoalDeadline(goal.deadline || '')
    setIsGoalModalOpen(true)
  }

  const handleSaveGoal = async (e) => {
    e.preventDefault()
    if (!supabase || !userId || isSavingGoal) return
    const trimmedName = goalName.trim()
    const targetAmt = Number(goalTarget)
    const currentAmt = Number(goalCurrent) || 0
    if (!trimmedName || !targetAmt || targetAmt <= 0) {
      setErrorMessage('Nama target dan nominal target (> 0) wajib diisi.')
      return
    }

    setIsSavingGoal(true)
    setErrorMessage('')
    try {
      const status = currentAmt >= targetAmt ? 'completed' : 'active'
      const payload = {
        name: trimmedName,
        target_amount: targetAmt,
        current_amount: currentAmt,
        deadline: goalDeadline || null,
        status,
      }

      if (editingGoal) {
        const { error } = await supabase
          .from('savings_goals')
          .update(payload)
          .eq('id', editingGoal.id)
        if (error) throw error
      } else {
        const { error } = await supabase
          .from('savings_goals')
          .insert({
            ...payload,
            user_id: userId,
            ...getWorkspaceFields(activeWorkspace),
          })
        if (error) throw error
      }
      setIsGoalModalOpen(false)
      await fetchPlanningData()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menyimpan target tabungan.')
    } finally {
      setIsSavingGoal(false)
    }
  }

  const handleDeleteGoal = async (id) => {
    if (!supabase) return
    try {
      const { error } = await supabase
        .from('savings_goals')
        .delete()
        .eq('id', id)
      if (error) throw error
      setGoals((prev) => prev.filter((g) => g.id !== id))
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menghapus target tabungan.')
    }
  }

  const openTopUpModal = (goal) => {
    setTopUpGoal(goal)
    setTopUpAmount('')
    setTopUpDeductWallet(wallets.length > 0)
    setTopUpWalletId(wallets[0]?.id ?? '')
  }

  const handleTopUpGoal = async (e) => {
    e.preventDefault()
    if (!supabase || !userId || !topUpGoal || isSavingTopUp) return
    const addAmt = Number(topUpAmount)
    if (!addAmt || addAmt <= 0) {
      setErrorMessage('Nominal pengisian tabungan harus lebih dari 0.')
      return
    }

    setIsSavingTopUp(true)
    setErrorMessage('')
    try {
      const newCurrent = (Number(topUpGoal.current_amount) || 0) + addAmt
      const targetAmt = Number(topUpGoal.target_amount) || 0
      const nextStatus = newCurrent >= targetAmt ? 'completed' : 'active'

      const { error: goalErr } = await supabase
        .from('savings_goals')
        .update({
          current_amount: newCurrent,
          status: nextStatus,
        })
        .eq('id', topUpGoal.id)
      if (goalErr) throw goalErr

      if (topUpDeductWallet && topUpWalletId) {
        const categoryId = await ensureCategoryId('Tabungan', 'expense')
        const { error: txErr } = await supabase.from('transactions').insert({
          user_id: userId,
          wallet_id: topUpWalletId,
          category_id: categoryId,
          type: 'expense',
          amount: addAmt,
          transaction_date: getTodayDateString(),
          description: `Isi Tabungan: ${topUpGoal.name}`,
          ...getWorkspaceFields(activeWorkspace, true),
        })
        if (txErr) throw txErr
        onFinanceChanged?.()
      }

      setTopUpGoal(null)
      showToast(`Tabungan "${topUpGoal.name}" berhasil ditambah ${formatRupiah(addAmt)}.`)
      await fetchPlanningData()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal mengisi tabungan.')
    } finally {
      setIsSavingTopUp(false)
    }
  }

  // ==================== 3. DEBTS HANDLERS ====================
  const openAddDebtModal = () => {
    setDebtType('hutang')
    setDebtPerson('')
    setDebtAmount('')
    setDebtDescription('')
    setDebtDueDate('')
    setDebtFromInternalWallet(false)
    setDebtSourceWalletId(wallets[0]?.id ?? '')
    setDebtDestWalletId(wallets[1]?.id ?? wallets[0]?.id ?? '')
    setDebtAutoTransfer(true)
    setDebtFromSharedSpace(false)
    setDebtSharedSourceWalletId(sharedWorkspaceWallets[0]?.id ?? '')
    setDebtPersonalDestWalletId(wallets[0]?.id ?? '')
    setDebtCreditPersonalWallet(wallets.length > 0)
    setPiutangSourceWalletId(wallets[0]?.id ?? '')
    setPiutangAutoDeduct(wallets.length > 0)
    setIsDebtModalOpen(true)
  }

  const handleSaveDebt = async (e) => {
    e.preventDefault()
    if (!supabase || !userId || isSavingDebt) return
    const trimmedPerson = debtPerson.trim()
    const numericAmount = Number(debtAmount)
    if (!trimmedPerson || !numericAmount || numericAmount <= 0) {
      setErrorMessage('Nama orang dan nominal (> 0) wajib diisi.')
      return
    }

    const useCrossSpaceShared =
      !activeWorkspace &&
      debtType === 'hutang' &&
      debtFromSharedSpace &&
      Boolean(primarySharedWorkspace?.id) &&
      Boolean(debtSharedSourceWalletId)

    const useInternalSource =
      !useCrossSpaceShared &&
      debtType === 'hutang' &&
      debtFromInternalWallet &&
      Boolean(debtSourceWalletId)
    const usePiutangDeduct =
      debtType === 'piutang' && piutangAutoDeduct && Boolean(piutangSourceWalletId)

    if (useInternalSource && debtAutoTransfer) {
      if (!debtDestWalletId || debtDestWalletId === debtSourceWalletId) {
        setErrorMessage('Dompet penerima harus berbeda dari dompet sumber.')
        return
      }
    }

    setIsSavingDebt(true)
    setErrorMessage('')
    try {
      // === ALUR KHUSUS: PINJAM DARI RUANG BERSAMA (SINKRON 2 ARAH) ===
      if (useCrossSpaceShared) {
        const actorName = primarySharedWorkspace.display_name || 'Pasangan'
        const descSuffix = debtDescription.trim()
          ? ` - ${debtDescription.trim()}`
          : ''

        // 1. Buat Piutang di Ruang Bersama
        const { data: sharedPiutang, error: spErr } = await supabase
          .from('debts')
          .insert({
            user_id: userId,
            workspace_id: primarySharedWorkspace.id,
            type: 'piutang',
            person_name: `${actorName} - Pinjam Pribadi`,
            amount: numericAmount,
            paid_amount: 0,
            source_wallet_id: debtSharedSourceWalletId,
            linked_wallet_id: debtSharedSourceWalletId,
            description: debtDescription.trim() || null,
            due_date: debtDueDate || null,
            status: 'unpaid',
          })
          .select('id')
          .single()
        if (spErr) throw spErr

        // 2. Catat Pengeluaran di Dompet Ruang Bersama (saldo Ruang Bersama berkurang)
        const { categoryId: expCatId, subcategoryId: expSubId } =
          await resolveCategoryAndSub(
            'expense',
            'keuangan',
            'lain',
            'Lain-lain',
          )
        const { error: sharedTxErr } = await supabase
          .from('transactions')
          .insert({
            user_id: userId,
            workspace_id: primarySharedWorkspace.id,
            created_by_name: actorName,
            wallet_id: debtSharedSourceWalletId,
            category_id: expCatId,
            subcategory_id: expSubId,
            type: 'expense',
            amount: numericAmount,
            transaction_date: getTodayDateString(),
            description: `Pinjam Pribadi: ${actorName}${descSuffix}`,
          })
        if (sharedTxErr) throw sharedTxErr

        // 3. Buat Utang di Ruang Pribadi yang tertaut ke Piutang Ruang Bersama
        const { data: personalUtang, error: puErr } = await supabase
          .from('debts')
          .insert({
            user_id: userId,
            workspace_id: null,
            type: 'hutang',
            person_name: trimmedPerson,
            amount: numericAmount,
            paid_amount: 0,
            linked_debt_id: sharedPiutang.id,
            linked_wallet_id: debtSharedSourceWalletId,
            description: debtDescription.trim() || null,
            due_date: debtDueDate || null,
            status: 'unpaid',
          })
          .select('id')
          .single()
        if (puErr) throw puErr

        // 4. Tautkan balik linked_debt_id pada Piutang di Ruang Bersama
        await supabase
          .from('debts')
          .update({ linked_debt_id: personalUtang.id })
          .eq('id', sharedPiutang.id)

        // 5. Jika "Masukkan dana ke dompet pribadi" aktif -> catat Pemasukan di Dompet Pribadi
        if (debtCreditPersonalWallet && debtPersonalDestWalletId) {
          const { categoryId: incCatId, subcategoryId: incSubId } =
            await resolveCategoryAndSub(
              'income',
              'patungan',
              'reimburse',
              'Reimburse / Talangan',
            )
          const { error: pTxErr } = await supabase.from('transactions').insert({
            user_id: userId,
            workspace_id: null,
            wallet_id: debtPersonalDestWalletId,
            category_id: incCatId,
            subcategory_id: incSubId,
            type: 'income',
            amount: numericAmount,
            transaction_date: getTodayDateString(),
            description: `Pinjam dari ${primarySharedWorkspace.name}${descSuffix}`,
          })
          if (pTxErr) throw pTxErr
        }

        onFinanceChanged?.()
        setIsDebtModalOpen(false)
        showToast(
          `Pinjaman dari ${primarySharedWorkspace.name} berhasil dicatat & disinkronkan di kedua ruang!`,
        )
        await fetchPlanningData()
        return
      }

      const sourceWalletForRecord = useInternalSource
        ? debtSourceWalletId
        : debtType === 'piutang' && piutangSourceWalletId
          ? piutangSourceWalletId
          : null

      const { error } = await supabase.from('debts').insert({
        user_id: userId,
        type: debtType,
        person_name: trimmedPerson,
        amount: numericAmount,
        paid_amount: 0,
        source_wallet_id: sourceWalletForRecord,
        description: debtDescription.trim() || null,
        due_date: debtDueDate || null,
        status: 'unpaid',
        ...getWorkspaceFields(activeWorkspace),
      })
      if (error) throw error

      // 1. Jika Utang bersumber dari dompet sendiri & auto-transfer aktif -> buat Transfer
      if (useInternalSource && debtAutoTransfer && debtDestWalletId) {
        const srcName =
          wallets.find((w) => w.id === debtSourceWalletId)?.name || 'Dompet'
        const { error: txErr } = await supabase.from('transactions').insert({
          user_id: userId,
          wallet_id: debtSourceWalletId,
          category_id: null,
          type: 'transfer',
          amount: numericAmount,
          transaction_date: getTodayDateString(),
          description: encodeTransferDescription(
            debtDestWalletId,
            `Pinjam dari ${srcName} - ${trimmedPerson}`,
          ),
          ...getWorkspaceFields(activeWorkspace, true),
        })
        if (txErr) throw txErr
        onFinanceChanged?.()
      }

      // 2. Jika Piutang & otomatis potong saldo dompet sumber -> buat Expense (Keuangan & Lainnya -> Lain-lain)
      if (usePiutangDeduct) {
        const { categoryId, subcategoryId } = await resolveCategoryAndSub(
          'expense',
          'keuangan',
          'lain',
          'Lain-lain',
        )
        const descSuffix = debtDescription.trim()
          ? ` - ${debtDescription.trim()}`
          : ''
        const { error: txErr } = await supabase.from('transactions').insert({
          user_id: userId,
          wallet_id: piutangSourceWalletId,
          category_id: categoryId,
          subcategory_id: subcategoryId,
          type: 'expense',
          amount: numericAmount,
          transaction_date: getTodayDateString(),
          description: `Talangan / Piutang: ${trimmedPerson}${descSuffix}`,
          ...getWorkspaceFields(activeWorkspace, true),
        })
        if (txErr) throw txErr
        onFinanceChanged?.()
      }

      setIsDebtModalOpen(false)
      showToast(
        useInternalSource && debtAutoTransfer
          ? 'Utang dicatat & transfer saldo berhasil dibuat!'
          : usePiutangDeduct
            ? 'Piutang dicatat & saldo dompet sumber otomatis dipotong!'
            : 'Catatan utang/piutang disimpan.',
      )
      await fetchPlanningData()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menyimpan catatan utang/piutang.')
    } finally {
      setIsSavingDebt(false)
    }
  }

  const handleDeleteDebt = async (id) => {
    if (!supabase) return
    try {
      const { error } = await supabase.from('debts').delete().eq('id', id)
      if (error) throw error
      setDebts((prev) => prev.filter((d) => d.id !== id))
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menghapus catatan.')
    }
  }

  const paymentsByDebtId = useMemo(() => {
    const map = {}
    for (const p of debtPayments) {
      if (!map[p.debt_id]) map[p.debt_id] = []
      map[p.debt_id].push(p)
    }
    return map
  }, [debtPayments])

  const handleDeleteDebtPayment = async (debt, payment) => {
    if (!supabase || deletingPaymentId) return
    setDeletingPaymentId(payment.id)
    setErrorMessage('')
    try {
      // Hapus transaksi terkait jika ada
      if (payment.transaction_id) {
        const { error: txErr } = await supabase
          .from('transactions')
          .delete()
          .eq('id', payment.transaction_id)
        if (txErr) throw txErr
      }
      if (payment.admin_transaction_id) {
        await supabase
          .from('transactions')
          .delete()
          .eq('id', payment.admin_transaction_id)
      }

      // Hapus baris cicilan
      const { error: dpErr } = await supabase
        .from('debt_payments')
        .delete()
        .eq('id', payment.id)
      if (dpErr) throw dpErr

      // Kurangi paid_amount dan kembalikan status ke unpaid
      const nextPaid = Math.max(
        0,
        (Number(debt.paid_amount) || 0) - (Number(payment.amount) || 0),
      )
      const { error: updErr } = await supabase
        .from('debts')
        .update({
          paid_amount: nextPaid,
          status: 'unpaid',
          paid_at: null,
        })
        .eq('id', debt.id)
      if (updErr) throw updErr

      onFinanceChanged?.()
      showToast('Cicilan dibatalkan & saldo dompet dikembalikan.')
      await fetchPlanningData()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal membatalkan cicilan.')
    } finally {
      setDeletingPaymentId(null)
    }
  }

  const openSettleModal = (debt) => {
    const remaining = Math.max(
      0,
      (Number(debt.amount) || 0) - (Number(debt.paid_amount) || 0),
    )
    const defaultPayWallet =
      wallets.find((w) => w.id !== debt.source_wallet_id)?.id ||
      wallets[0]?.id ||
      ''
    setSettlingDebt(debt)
    setSettleWalletId(defaultPayWallet)
    setSettleAmount(String(remaining || debt.amount || ''))
    setSettleAdminFee('0')
    setSettleDate(getTodayDateString())
    setSettleAutoRecord(wallets.length > 0)
  }

  const resolveCategoryAndSub = async (type, parentKeyword, subKeyword, fallbackName) => {
    const { data: allCats } = await supabase
      .from('categories')
      .select('id, name, type, parent_id')
      .eq('type', type)
    const list = allCats || []
    const parents = list.filter((c) => !c.parent_id)
    const matchedParent =
      parents.find((c) =>
        c.name.toLowerCase().includes(parentKeyword.toLowerCase()),
      ) || parents[0]

    let categoryId = matchedParent?.id || null
    let subcategoryId = null

    if (categoryId && subKeyword) {
      const matchedSub = list.find(
        (c) =>
          c.parent_id === categoryId &&
          c.name.toLowerCase().includes(subKeyword.toLowerCase()),
      )
      subcategoryId = matchedSub?.id || null
    }

    if (!categoryId) {
      categoryId = await ensureCategoryId(fallbackName, type)
    }

    return { categoryId, subcategoryId }
  }

  const handleConfirmSettleDebt = async (e) => {
    e.preventDefault()
    if (!supabase || !userId || !settlingDebt || isSettlingDebt) return

    const payAmount = Number(settleAmount) || 0
    const adminFee = Number(settleAdminFee) || 0
    const payDate = settleDate || getTodayDateString()
    const remainingAmt = Math.max(
      0,
      (Number(settlingDebt.amount) || 0) -
        (Number(settlingDebt.paid_amount) || 0),
    )

    if (payAmount <= 0) {
      setErrorMessage('Nominal pembayaran harus lebih dari 0.')
      return
    }
    if (remainingAmt > 0 && payAmount > remainingAmt) {
      setErrorMessage(
        `Nominal tidak boleh melebihi sisa (${formatRupiah(remainingAmt)}).`,
      )
      return
    }
    if (settleAutoRecord && !settleWalletId) {
      setErrorMessage('Pilih dompet pembayaran terlebih dahulu.')
      return
    }
    if (
      settleAutoRecord &&
      settlingDebt.type !== 'piutang' &&
      settlingDebt.source_wallet_id &&
      settleWalletId === settlingDebt.source_wallet_id
    ) {
      setErrorMessage(
        'Dompet pembayaran harus berbeda dari dompet sumber utang.',
      )
      return
    }

    setIsSettlingDebt(true)
    setErrorMessage('')
    try {
      const isPiutang = settlingDebt.type === 'piutang'
      const willBeFull =
        (Number(settlingDebt.paid_amount) || 0) + payAmount >=
        (Number(settlingDebt.amount) || 0)
      let mainTxId = null
      let adminTxId = null

      if (settleAutoRecord && settleWalletId) {
        if (isPiutang) {
          const { categoryId, subcategoryId } = await resolveCategoryAndSub(
            'income',
            'patungan',
            'reimburse',
            'Pelunasan Piutang',
          )
          const { data: txData, error: txErr } = await supabase
            .from('transactions')
            .insert({
              user_id: userId,
              wallet_id: settleWalletId,
              category_id: categoryId,
              subcategory_id: subcategoryId,
              type: 'income',
              amount: payAmount,
              transaction_date: payDate,
              description: `Bayar Piutang (${willBeFull ? 'Lunas' : 'Cicilan'}): ${settlingDebt.person_name}`,
              ...getWorkspaceFields(activeWorkspace, true),
            })
            .select('id')
            .single()
          if (txErr) throw txErr
          mainTxId = txData?.id || null
        } else if (settlingDebt.source_wallet_id) {
          // Utang ke dompet sendiri (misal Tabungan Bersama) -> Transfer kembali
          const { data: txData, error: txErr } = await supabase
            .from('transactions')
            .insert({
              user_id: userId,
              wallet_id: settleWalletId,
              category_id: null,
              type: 'transfer',
              amount: payAmount,
              transaction_date: payDate,
              description: encodeTransferDescription(
                settlingDebt.source_wallet_id,
                `Bayar Utang: ${settlingDebt.person_name}`,
              ),
              ...getWorkspaceFields(activeWorkspace, true),
            })
            .select('id')
            .single()
          if (txErr) throw txErr
          mainTxId = txData?.id || null
        } else {
          // Utang pihak luar / SPayLater -> Expense Keuangan & Lainnya -> Cicilan & Utang
          const { categoryId, subcategoryId } = await resolveCategoryAndSub(
            'expense',
            'keuangan',
            'cicilan',
            'Cicilan & Utang',
          )
          const { data: txData, error: txErr } = await supabase
            .from('transactions')
            .insert({
              user_id: userId,
              wallet_id: settleWalletId,
              category_id: categoryId,
              subcategory_id: subcategoryId,
              type: 'expense',
              amount: payAmount,
              transaction_date: payDate,
              description: `Bayar Utang/Tagihan: ${settlingDebt.person_name}`,
              ...getWorkspaceFields(activeWorkspace, true),
            })
            .select('id')
            .single()
          if (txErr) throw txErr
          mainTxId = txData?.id || null
        }

        // Biaya Admin / Bunga terpisah jika > 0
        if (adminFee > 0) {
          const { categoryId, subcategoryId } = await resolveCategoryAndSub(
            'expense',
            'keuangan',
            'admin',
            'Admin & Pajak',
          )
          const { data: adminTx, error: adminErr } = await supabase
            .from('transactions')
            .insert({
              user_id: userId,
              wallet_id: settleWalletId,
              category_id: categoryId,
              subcategory_id: subcategoryId,
              type: 'expense',
              amount: adminFee,
              transaction_date: payDate,
              description: `Admin/Bunga: ${settlingDebt.person_name}`,
              ...getWorkspaceFields(activeWorkspace, true),
            })
            .select('id')
            .single()
          if (adminErr) throw adminErr
          adminTxId = adminTx?.id || null
        }

        // Simpan riwayat cicilan ke debt_payments (opsional/best-effort)
        await supabase.from('debt_payments').insert({
          debt_id: settlingDebt.id,
          user_id: userId,
          wallet_id: settleWalletId,
          amount: payAmount,
          admin_fee: adminFee,
          payment_date: payDate,
          transaction_id: mainTxId,
          admin_transaction_id: adminTxId,
          ...getWorkspaceFields(activeWorkspace),
        })

        onFinanceChanged?.()
      }

      const prevPaid = Number(settlingDebt.paid_amount) || 0
      const totalAmt = Number(settlingDebt.amount) || 0
      const nextPaid = prevPaid + payAmount
      const isNowFullyPaid = nextPaid >= totalAmt

      const { error: updateErr } = await supabase
        .from('debts')
        .update({
          paid_amount: nextPaid,
          status: isNowFullyPaid ? 'paid' : 'unpaid',
          paid_at: isNowFullyPaid ? new Date().toISOString() : null,
        })
        .eq('id', settlingDebt.id)
      if (updateErr) throw updateErr

      // Sinkronisasi 2 arah lintas ruang (Pribadi <-> Ruang Bersama)
      if (settlingDebt.linked_debt_id) {
        const { data: linkedDebt } = await supabase
          .from('debts')
          .select('id, amount, paid_amount, workspace_id, person_name, type')
          .eq('id', settlingDebt.linked_debt_id)
          .maybeSingle()

        if (linkedDebt) {
          const prevLinkedPaid = Number(linkedDebt.paid_amount) || 0
          const linkedTotalAmt = Number(linkedDebt.amount) || 0
          const nextLinkedPaid = prevLinkedPaid + payAmount
          const isLinkedFullyPaid = nextLinkedPaid >= linkedTotalAmt
          let linkedTxId = null

          // Jika user membayar Utang Pribadi -> kembalikan dana ke dompet Ruang Bersama
          if (
            !isPiutang &&
            settleAutoRecord &&
            settlingDebt.linked_wallet_id &&
            linkedDebt.workspace_id
          ) {
            const { categoryId: incCatId, subcategoryId: incSubId } =
              await resolveCategoryAndSub(
                'income',
                'patungan',
                'reimburse',
                'Reimburse / Talangan',
              )
            const { data: linkedTx } = await supabase
              .from('transactions')
              .insert({
                user_id: userId,
                wallet_id: settlingDebt.linked_wallet_id,
                category_id: incCatId,
                subcategory_id: incSubId,
                type: 'income',
                amount: payAmount,
                transaction_date: payDate,
                description: `Pengembalian Pinjaman (${isLinkedFullyPaid ? 'Lunas' : 'Cicilan'}): ${linkedDebt.person_name}`,
                workspace_id: linkedDebt.workspace_id,
                created_by_name: primarySharedWorkspace?.display_name || null,
              })
              .select('id')
              .single()
            linkedTxId = linkedTx?.id || null

            await supabase.from('debt_payments').insert({
              debt_id: linkedDebt.id,
              user_id: userId,
              wallet_id: settlingDebt.linked_wallet_id,
              amount: payAmount,
              admin_fee: 0,
              payment_date: payDate,
              transaction_id: linkedTxId,
              workspace_id: linkedDebt.workspace_id,
            })
          }

          await supabase
            .from('debts')
            .update({
              paid_amount: nextLinkedPaid,
              status: isLinkedFullyPaid ? 'paid' : 'unpaid',
              paid_at: isLinkedFullyPaid ? new Date().toISOString() : null,
            })
            .eq('id', linkedDebt.id)
        }
      }

      setSettlingDebt(null)
      showToast(
        settlingDebt.linked_debt_id
          ? isNowFullyPaid
            ? `${isPiutang ? 'Piutang' : 'Utang'} ${settlingDebt.person_name} lunas & tersinkron di kedua ruang!`
            : `Cicilan ${formatRupiah(payAmount)} tercatat & tersinkron di kedua ruang!`
          : isNowFullyPaid
            ? `${isPiutang ? 'Piutang' : 'Utang'} ${settlingDebt.person_name} lunas & saldo diperbarui!`
            : `Cicilan ${formatRupiah(payAmount)} untuk ${settlingDebt.person_name} berhasil dicatat!`,
      )
      await fetchPlanningData()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal memproses pembayaran utang.')
    } finally {
      setIsSettlingDebt(false)
    }
  }

  const debtSummary = useMemo(() => {
    let totalHutang = 0
    let totalPiutang = 0
    let unpaidCount = 0
    let paidCount = 0
    debts.forEach((d) => {
      if (d.status === 'paid') {
        paidCount += 1
      } else {
        unpaidCount += 1
        const remaining = Math.max(
          0,
          (Number(d.amount) || 0) - (Number(d.paid_amount) || 0),
        )
        if (d.type === 'piutang') totalPiutang += remaining
        else totalHutang += remaining
      }
    })
    return { totalHutang, totalPiutang, unpaidCount, paidCount }
  }, [debts])

  const filteredDebts = useMemo(
    () =>
      debts.filter((d) =>
        debtFilter === 'paid' ? d.status === 'paid' : d.status !== 'paid',
      ),
    [debts, debtFilter],
  )

  const { patunganEventGroups, regularFilteredDebts } = useMemo(() => {
    const groupMap = new Map()
    const groupedDebtIds = new Set()

    for (const d of debts) {
      if (d.type !== 'piutang') continue
      const desc = (d.description || '').trim()
      const hasEventId = Boolean(d.shared_event_id)
      const isLegacyPatungan = !hasEventId && /^Patungan\s+/i.test(desc)
      if (!hasEventId && !isLegacyPatungan) continue

      const key = hasEventId ? `event:${d.shared_event_id}` : `legacy:${desc}`
      if (!groupMap.has(key)) {
        const meta = parseLegacyEventMeta(desc)
        groupMap.set(key, {
          key,
          sharedEventId: d.shared_event_id || null,
          title: meta.title,
          parsedPeopleCount: meta.peopleCount,
          itemsJson: meta.itemsJson,
          allDebts: [],
        })
      }
      groupMap.get(key).allDebts.push(d)
    }

    const groups = []
    for (const group of groupMap.values()) {
      // Untuk data legacy tanpa shared_event_id, kelompokkan jika ada >= 2 kartu atau mengandung rincian orang
      const isValidGroup =
        Boolean(group.sharedEventId) ||
        group.allDebts.length >= 2 ||
        Boolean(group.parsedPeopleCount)
      if (!isValidGroup) continue

      const visibleDebts = group.allDebts.filter((d) =>
        debtFilter === 'paid' ? d.status === 'paid' : d.status !== 'paid',
      )
      for (const d of group.allDebts) {
        groupedDebtIds.add(d.id)
      }
      if (visibleDebts.length === 0) continue

      const paidCount = group.allDebts.filter((d) => d.status === 'paid').length
      const totalCount = group.allDebts.length
      const perPersonAmount = Number(group.allDebts[0]?.amount) || 0
      const peopleCount = Math.max(
        totalCount,
        group.parsedPeopleCount || totalCount,
      )
      const itemsSum = group.itemsJson.reduce(
        (sum, item) => sum + (Number(item.amount) || 0),
        0,
      )
      const calculatedTotal = Math.round(perPersonAmount * peopleCount)
      const totalAmount =
        calculatedTotal > 0 ? calculatedTotal : itemsSum

      const totalCollected = group.allDebts.reduce(
        (sum, d) => sum + (Number(d.paid_amount) || 0),
        0,
      )
      const targetCollect = group.allDebts.reduce(
        (sum, d) => sum + (Number(d.amount) || 0),
        0,
      )
      const allPaid = totalCount > 0 && paidCount === totalCount
      const totalRemaining = allPaid
        ? 0
        : Math.max(0, targetCollect - totalCollected)
      const progressPct = allPaid
        ? 100
        : targetCollect > 0
          ? Math.min(100, Math.round((totalCollected / targetCollect) * 100))
          : 0

      groups.push({
        ...group,
        visibleDebts,
        paidCount,
        totalCount,
        perPersonAmount,
        peopleCount,
        totalAmount,
        totalCollected,
        targetCollect,
        totalRemaining,
        progressPct,
      })
    }

    const regular = filteredDebts.filter((d) => !groupedDebtIds.has(d.id))
    return { patunganEventGroups: groups, regularFilteredDebts: regular }
  }, [debts, filteredDebts, debtFilter])

  const toggleEventGroupExpanded = (groupKey) => {
    setExpandedEventGroups((prev) => {
      const next = new Set(prev)
      if (next.has(groupKey)) next.delete(groupKey)
      else next.add(groupKey)
      return next
    })
  }

  const handleShareOrCreateEventLink = async (group) => {
    if (!supabase || !userId) {
      showToast('Sesi pengguna belum siap. Coba muat ulang halaman.')
      return
    }
    if (group.sharedEventId) {
      setSharingEventId(group.sharedEventId)
      return
    }

    setCreatingLinkGroupKey(group.key)
    setErrorMessage('')
    try {
      const wsFields = getWorkspaceFields(activeWorkspace)
      const payload = {
        share_token: generateShareToken(12),
        user_id: userId,
        workspace_id: wsFields?.workspace_id ?? null,
        title: (group.title || 'Patungan Acara').trim(),
        total_amount: Math.round(Number(group.totalAmount) || 0),
        people_count: Math.max(1, Math.round(Number(group.peopleCount) || 1)),
        include_self: Boolean(group.peopleCount > group.totalCount),
        per_person_amount: Math.round(Number(group.perPersonAmount) || 0),
        items_json: Array.isArray(group.itemsJson) ? group.itemsJson : [],
        payment_info: null,
        is_public: true,
      }

      const { data: createdEvent, error: eventErr } = await supabase
        .from('shared_events')
        .insert(payload)
        .select('*')
        .single()
      if (eventErr) throw eventErr
      if (!createdEvent?.id) {
        throw new Error(
          'Server tidak mengembalikan ID acara. Periksa RLS policy tabel shared_events.',
        )
      }

      const debtIds = group.allDebts.map((d) => d.id)
      if (debtIds.length > 0) {
        const { error: linkErr } = await supabase
          .from('debts')
          .update({ shared_event_id: createdEvent.id })
          .in('id', debtIds)
        if (linkErr) throw linkErr
      }

      // Langsung buka modal Share segera setelah berhasil
      setSharingEventId(createdEvent.id)
      showToast('Link publik acara berhasil dibuat!')
      await fetchPlanningData()
    } catch (err) {
      console.error('[Buat Link Patungan]', err)
      const msg =
        err?.message || 'Gagal membuat link publik untuk acara patungan ini.'
      setErrorMessage(`Gagal membuat link: ${msg}`)
      showToast(`Gagal membuat link: ${msg}`)
    } finally {
      setCreatingLinkGroupKey(null)
    }
  }

  const handleConfirmDeleteEventGroup = async () => {
    if (!supabase || !eventGroupPendingDelete || isDeletingEventGroup) return
    setIsDeletingEventGroup(true)
    setErrorMessage('')
    try {
      const group = eventGroupPendingDelete
      const debtIds = group.allDebts.map((d) => d.id)

      // Reset converted_to_debt_id pada transaksi terkait agar bisa dipilih lagi bila perlu
      if (debtIds.length > 0) {
        await supabase
          .from('transactions')
          .update({ converted_to_debt_id: null })
          .in('converted_to_debt_id', debtIds)

        const { error: delDebtsErr } = await supabase
          .from('debts')
          .delete()
          .in('id', debtIds)
        if (delDebtsErr) throw delDebtsErr
      }

      if (group.sharedEventId) {
        await supabase
          .from('shared_events')
          .delete()
          .eq('id', group.sharedEventId)
      }

      setEventGroupPendingDelete(null)
      showToast(
        `${debtIds.length} catatan acara "${group.title}" berhasil dihapus.`,
      )
      await fetchPlanningData()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menghapus grup acara patungan.')
    } finally {
      setIsDeletingEventGroup(false)
    }
  }

  const openCoverEventModal = (group) => {
    const unpaidDebts = group.allDebts.filter((d) => d.status !== 'paid')
    setCoveringEventGroup(group)
    setCoverPayerDebtId(unpaidDebts[0]?.id || 'custom')
    setCoverCustomPayer('')
    setCoverWalletId(wallets[0]?.id || '')
    setCoverAmount(String(Math.round(group.totalRemaining || 0)))
    setCoverDate(getTodayDateString())
    setCoverShowSurplus(false)
    setCoverSurplusMode('personal')
    setCoverTitipanName(`Kas Sisa — ${group.title}`)
  }

  const handleConfirmCoverEventRemaining = async (e) => {
    e.preventDefault()
    if (!supabase || !userId || !coveringEventGroup || isCoveringEvent) return

    const numericCover = Number(coverAmount) || 0
    if (numericCover <= 0) {
      setErrorMessage('Nominal cover harus lebih dari 0.')
      return
    }
    if (!coverWalletId) {
      setErrorMessage('Pilih dompet tujuan masuknya dana terlebih dahulu.')
      return
    }

    const payerDebt =
      coverPayerDebtId && coverPayerDebtId !== 'custom'
        ? coveringEventGroup.allDebts.find((d) => d.id === coverPayerDebtId)
        : null
    const payerName = payerDebt
      ? payerDebt.person_name
      : coverCustomPayer.trim()

    if (!payerName) {
      setErrorMessage('Pilih atau ketik nama pembayar / donatur.')
      return
    }

    setIsCoveringEvent(true)
    setErrorMessage('')
    try {
      const payDate = coverDate || getTodayDateString()
      const nowIso = new Date().toISOString()

      // 1. Catat 1x transaksi Pemasukan ke dompet tujuan (anti double-counting)
      const { categoryId, subcategoryId } = await resolveCategoryAndSub(
        'income',
        'patungan',
        'reimburse',
        'Patungan Masuk',
      )
      const { data: txData, error: txErr } = await supabase
        .from('transactions')
        .insert({
          user_id: userId,
          wallet_id: coverWalletId,
          category_id: categoryId,
          subcategory_id: subcategoryId,
          type: 'income',
          amount: numericCover,
          transaction_date: payDate,
          description: `Cover Sisa Patungan ${coveringEventGroup.title} oleh ${payerName}`,
          ...getWorkspaceFields(activeWorkspace, true),
        })
        .select('id')
        .single()
      if (txErr) throw txErr

      // 2. Update kartu pembayar (izinkan overpayment: paid_amount > amount)
      if (payerDebt) {
        const nextPaid = (Number(payerDebt.paid_amount) || 0) + numericCover
        const baseDesc = (payerDebt.description || '').trim()
        const nextDesc = baseDesc.includes('+Cover sisa acara')
          ? baseDesc
          : `${baseDesc}${baseDesc ? ' • ' : ''}+Cover sisa acara`
        const { error: payerErr } = await supabase
          .from('debts')
          .update({
            paid_amount: nextPaid,
            status: 'paid',
            paid_at: nowIso,
            description: nextDesc,
          })
          .eq('id', payerDebt.id)
        if (payerErr) throw payerErr

        await supabase.from('debt_payments').insert({
          debt_id: payerDebt.id,
          user_id: userId,
          wallet_id: coverWalletId,
          amount: numericCover,
          admin_fee: 0,
          payment_date: payDate,
          transaction_id: txData?.id || null,
          ...getWorkspaceFields(activeWorkspace),
        })
      }

      // 3. Tandai semua anggota lain yang belum lunas sebagai Lunas (tanpa ubah paid_amount / tanpa mutasi dompet)
      const otherUnpaid = coveringEventGroup.allDebts.filter(
        (d) => d.status !== 'paid' && d.id !== payerDebt?.id,
      )
      for (const d of otherUnpaid) {
        const rem = Math.max(
          0,
          (Number(d.amount) || 0) - (Number(d.paid_amount) || 0),
        )
        const baseDesc = (d.description || '').trim()
        const coverNote = `Sisa ${formatRupiah(rem)} di-cover oleh ${payerName}`
        const nextDesc = baseDesc
          ? `${baseDesc} • ${coverNote}`
          : coverNote
        await supabase
          .from('debts')
          .update({
            status: 'paid',
            paid_at: nowIso,
            description: nextDesc,
          })
          .eq('id', d.id)
      }

      if (coveringEventGroup.sharedEventId) {
        await supabase
          .from('shared_events')
          .update({ show_surplus: Boolean(coverShowSurplus) })
          .eq('id', coveringEventGroup.sharedEventId)
      }

      const surplusAmt = Math.max(
        0,
        numericCover - (Number(coveringEventGroup.totalRemaining) || 0),
      )
      const shouldCreateTitipan =
        surplusAmt > 0 && coverSurplusMode === 'titipan'

      if (shouldCreateTitipan) {
        const targetWalletName =
          wallets.find((w) => w.id === coverWalletId)?.name || 'Dompet'
        const titipanTitle =
          coverTitipanName.trim() || `Kas Sisa — ${coveringEventGroup.title}`
        const { error: titipanErr } = await supabase.from('debts').insert({
          user_id: userId,
          type: 'hutang',
          person_name: titipanTitle,
          amount: surplusAmt,
          paid_amount: 0,
          source_wallet_id: null,
          shared_event_id: null,
          description: `Dana titipan surplus dari acara "${coveringEventGroup.title}" (kelebihan cover oleh ${payerName}). Tersimpan di ${targetWalletName}.`,
          status: 'unpaid',
          ...getWorkspaceFields(activeWorkspace),
        })
        if (titipanErr) throw titipanErr
      }

      onFinanceChanged?.()
      setCoveringEventGroup(null)
      showToast(
        shouldCreateTitipan
          ? `Acara lunas! Surplus ${formatRupiah(surplusAmt)} dicatat sebagai Dana Titipan.`
          : `Sisa acara "${coveringEventGroup.title}" (${formatRupiah(numericCover)}) di-cover oleh ${payerName} — Lunas 100%!`,
      )
      await fetchPlanningData()
    } catch (err) {
      setErrorMessage(
        err?.message || 'Gagal memproses cover sisa kekurangan acara.',
      )
    } finally {
      setIsCoveringEvent(false)
    }
  }

  // ==================== 4. RECURRING BILLS HANDLERS ====================
  const openAddBillModal = () => {
    setEditingBill(null)
    setBillName('')
    setBillAmount('')
    const firstCat = expenseCategories[0]
    setBillCategory(firstCat?.name ?? 'Lainnya')
    setBillCategoryId(firstCat?.id ?? '')
    setBillDueDay('1')
    setBillNotes('')
    setBillIsAutoDebit(false)
    setBillWalletId(wallets[0]?.id ?? '')
    setIsBillModalOpen(true)
  }

  const openEditBillModal = (bill) => {
    setEditingBill(bill)
    setBillName(bill.name || '')
    setBillAmount(String(bill.amount ?? ''))
    const matchedCat =
      expenseCategories.find((c) => c.id === bill.category_id) ||
      expenseCategories.find((c) => c.name === bill.category)
    setBillCategory(bill.category || matchedCat?.name || 'Lainnya')
    setBillCategoryId(bill.category_id || matchedCat?.id || '')
    setBillDueDay(String(bill.due_day ?? 1))
    setBillNotes(bill.notes || '')
    setBillIsAutoDebit(Boolean(bill.is_auto_debit))
    setBillWalletId(bill.wallet_id || wallets[0]?.id || '')
    setIsBillModalOpen(true)
  }

  const handleSaveBill = async (e) => {
    e.preventDefault()
    if (!supabase || !userId || isSavingBill) return
    const trimmedName = billName.trim()
    const numericAmt = Number(billAmount)
    const numericDay = Math.min(31, Math.max(1, Number(billDueDay) || 1))
    if (!trimmedName || !numericAmt || numericAmt <= 0) {
      setErrorMessage('Nama tagihan dan nominal (> 0) wajib diisi.')
      return
    }
    if (billIsAutoDebit && !billWalletId) {
      setErrorMessage('Pilih Dompet Sumber untuk mengaktifkan Auto-Debit.')
      return
    }

    setIsSavingBill(true)
    setErrorMessage('')
    try {
      const resolvedCategoryId =
        billCategoryId ||
        expenseCategories.find((c) => c.name === billCategory)?.id ||
        null

      const payload = {
        name: trimmedName,
        amount: numericAmt,
        category: billCategory.trim() || 'Lainnya',
        category_id: resolvedCategoryId,
        due_day: numericDay,
        notes: billNotes.trim() || null,
        is_active: true,
        is_auto_debit: billIsAutoDebit,
        wallet_id: billIsAutoDebit ? billWalletId : null,
      }
      if (editingBill) {
        const { error } = await supabase
          .from('recurring_bills')
          .update(payload)
          .eq('id', editingBill.id)
        if (error) throw error
      } else {
        const { error } = await supabase
          .from('recurring_bills')
          .insert({
            ...payload,
            user_id: userId,
            ...getWorkspaceFields(activeWorkspace),
          })
        if (error) throw error
      }
      setIsBillModalOpen(false)
      await fetchPlanningData()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menyimpan tagihan rutin.')
    } finally {
      setIsSavingBill(false)
    }
  }

  const handleDeleteBill = async (id) => {
    if (!supabase) return
    try {
      const { error } = await supabase
        .from('recurring_bills')
        .delete()
        .eq('id', id)
      if (error) throw error
      setBills((prev) => prev.filter((b) => b.id !== id))
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menghapus tagihan.')
    }
  }

  const openPayBillModal = (bill) => {
    setPayingBill(bill)
    setPayBillAmount(String(bill.amount ?? ''))
    setPayBillWalletId(wallets[0]?.id ?? '')
  }

  const handleConfirmPayBill = async (e) => {
    e.preventDefault()
    if (!supabase || !userId || !payingBill || isPayingBill) return
    const numericAmt = Number(payBillAmount)
    if (!numericAmt || numericAmt <= 0) {
      setErrorMessage('Nominal pembayaran harus lebih dari 0.')
      return
    }

    setIsPayingBill(true)
    setErrorMessage('')
    try {
      if (payBillWalletId) {
        const categoryId = await ensureCategoryId(
          payingBill.category || 'Tagihan',
          'expense',
        )
        const { error: txErr } = await supabase.from('transactions').insert({
          user_id: userId,
          wallet_id: payBillWalletId,
          category_id: categoryId,
          type: 'expense',
          amount: numericAmt,
          transaction_date: getTodayDateString(),
          description: `Tagihan: ${payingBill.name}${payingBill.notes ? ` (${payingBill.notes})` : ''}`,
        })
        if (txErr) throw txErr
        onFinanceChanged?.()
      }

      const { error: updateErr } = await supabase
        .from('recurring_bills')
        .update({ last_paid_month: currentMonthKey })
        .eq('id', payingBill.id)
      if (updateErr) throw updateErr

      setPayingBill(null)
      showToast(`Tagihan "${payingBill.name}" berhasil dibayar & dicatat!`)
      await fetchPlanningData()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal memproses pembayaran tagihan.')
    } finally {
      setIsPayingBill(false)
    }
  }

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-slate-500">
        <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
        <p className="mt-2 text-xs font-medium">Memuat data perencanaan...</p>
      </div>
    )
  }

  return (
    <div className="space-y-5">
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

      {/* Sub-tab Selector */}
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-200/70 p-1.5 sm:grid-cols-3 lg:grid-cols-6">
        {SUB_TABS.map((tab) => {
          const Icon = tab.icon
          const active = subTab === tab.id
          return (
            <button
              key={tab.id}
              id={`planning-subtab-${tab.id}`}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold transition ${
                active
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          )
        })}
      </div>

      {/* ==================== SUB-TAB 1: ANGGARAN ==================== */}
      {subTab === 'anggaran' && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Anggaran Bulan {monthRange.label}
              </h2>
              <p className="text-[11px] text-slate-400">
                Peringatan otomatis saat pengeluaran kategori mencapai &ge; 80%
              </p>
            </div>
            <button
              id="add-budget-button"
              type="button"
              onClick={openAddBudgetModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Anggaran</span>
            </button>
          </div>

          {budgets.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-10 text-center text-xs text-slate-400">
              Belum ada batas anggaran bulanan. Klik &quot;+ Anggaran&quot; untuk
              mengatur batas pengeluaran per kategori.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {budgets.map((budget) => {
                const limit = Number(budget.monthly_limit) || 0
                const spent = spentByCategoryName.get(budget.category) || 0
                const pct = limit > 0 ? Math.round((spent / limit) * 100) : 0
                const clampedPct = Math.min(pct, 100)

                const barColor =
                  pct >= 100
                    ? 'bg-rose-500'
                    : pct >= 80
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                const badgeClass =
                  pct >= 100
                    ? 'bg-rose-100 text-rose-700'
                    : pct >= 80
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-100 text-emerald-700'

                return (
                  <div
                    key={budget.id}
                    className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-bold text-slate-900">
                          {budget.category}
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {displayMoney(spent)} / {displayMoney(limit)}
                        </p>
                      </div>

                      <div className="flex items-center gap-1">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${badgeClass}`}
                        >
                          {pct}%
                        </span>
                        <button
                          type="button"
                          onClick={() => openEditBudgetModal(budget)}
                          aria-label={`Edit anggaran ${budget.category}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBudget(budget.id)}
                          aria-label={`Hapus anggaran ${budget.category}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                        style={{ width: `${clampedPct}%` }}
                      />
                    </div>

                    <p className="mt-2 text-[11px] text-slate-400">
                      {spent >= limit
                        ? `Melebihi batas sebesar ${displayMoney(spent - limit)}`
                        : `Sisa anggaran: ${displayMoney(limit - spent)}`}
                    </p>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      )}

      {/* ==================== SUB-TAB 2: TABUNGAN ==================== */}
      {subTab === 'tabungan' && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Target Tabungan
              </h2>
              <p className="text-[11px] text-slate-400">
                {goals.length} target tercatat
              </p>
            </div>
            <button
              id="add-goal-button"
              type="button"
              onClick={openAddGoalModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Target</span>
            </button>
          </div>

          {goals.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-10 text-center text-xs text-slate-400">
              Belum ada target tabungan. Klik &quot;+ Target&quot; untuk mulai
              menabung.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {goals.map((goal) => {
                const target = Number(goal.target_amount) || 0
                const current = Number(goal.current_amount) || 0
                const pct = target > 0 ? Math.round((current / target) * 100) : 0
                const remaining = Math.max(0, target - current)
                const isCompleted =
                  goal.status === 'completed' || current >= target

                return (
                  <div
                    key={goal.id}
                    className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="truncate text-sm font-bold text-slate-900">
                            {goal.name}
                          </h3>
                          {isCompleted && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3 w-3" />
                              Tercapai
                            </span>
                          )}
                        </div>
                        {goal.deadline && (
                          <p className="mt-0.5 text-[11px] text-slate-400">
                            Target: {formatShortDate(goal.deadline)}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditGoalModal(goal)}
                          aria-label={`Edit target ${goal.name}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteGoal(goal.id)}
                          aria-label={`Hapus target ${goal.name}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-3 flex items-baseline justify-between text-xs">
                      <span className="font-bold text-slate-900">
                        {displayMoney(current)}
                      </span>
                      <span className="text-slate-400">
                        dari {displayMoney(target)} ({pct}%)
                      </span>
                    </div>

                    <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isCompleted ? 'bg-emerald-500' : 'bg-sky-500'
                        }`}
                        style={{ width: `${Math.min(pct, 100)}%` }}
                      />
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-400">
                        {isCompleted
                          ? 'Target tabungan telah terpenuhi!'
                          : `Kurang ${displayMoney(remaining)}`}
                      </span>
                      {!isCompleted && (
                        <button
                          type="button"
                          onClick={() => openTopUpModal(goal)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800"
                        >
                          <Coins className="h-3.5 w-3.5" />
                          <span>Isi Tabungan</span>
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      )}

      {/* ==================== SUB-TAB 3: UTANG / PIUTANG ==================== */}
      {subTab === 'utang' && (
        <section className="space-y-4">
          {/* Ringkasan Total Utang & Piutang Belum Lunas */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-rose-200/80 bg-rose-50/60 p-4">
              <p className="text-xs font-medium text-rose-700">
                Total Utang Belum Lunas
              </p>
              <p className="mt-1 text-xl font-bold text-rose-700">
                {displayMoney(debtSummary.totalHutang)}
              </p>
            </div>
            <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/60 p-4">
              <p className="text-xs font-medium text-emerald-700">
                Total Piutang Belum Lunas
              </p>
              <p className="mt-1 text-xl font-bold text-emerald-700">
                {displayMoney(debtSummary.totalPiutang)}
              </p>
            </div>
          </div>

          {/* Filter & Tambah */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl bg-slate-200/70 p-1">
              <button
                type="button"
                onClick={() => setDebtFilter('unpaid')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  debtFilter === 'unpaid'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Belum Lunas ({debtSummary.unpaidCount})
              </button>
              <button
                type="button"
                onClick={() => setDebtFilter('paid')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  debtFilter === 'paid'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Lunas ({debtSummary.paidCount})
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsSplitBillModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
              >
                <ReceiptText className="h-3.5 w-3.5" />
                <span>Split Bill Struk</span>
              </button>
              <button
                id="add-debt-button"
                type="button"
                onClick={openAddDebtModal}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Catat</span>
              </button>
            </div>
          </div>

          {filteredDebts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-10 text-center text-xs text-slate-400">
              {debtFilter === 'unpaid'
                ? 'Tidak ada catatan utang/piutang yang belum lunas.'
                : 'Belum ada riwayat utang/piutang yang lunas.'}
            </div>
          ) : (
            (() => {
              const renderDebtCard = (debt) => {
                const isPiutang = debt.type === 'piutang'
                const isPaid = debt.status === 'paid'
                const totalAmt = Number(debt.amount) || 0
                const paidAmt = Number(debt.paid_amount) || 0
                const remainingAmt = Math.max(0, totalAmt - paidAmt)
                const paidPct =
                  totalAmt > 0
                    ? Math.min(100, Math.round((paidAmt / totalAmt) * 100))
                    : 0
                const sourceWallet = debt.source_wallet_id
                  ? wallets.find((w) => w.id === debt.source_wallet_id)
                  : null

                return (
                  <div
                    key={debt.id}
                    className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs dark:border-slate-800/80 dark:bg-slate-900/90"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                              isPiutang
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                                : 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                            }`}
                          >
                            {isPiutang ? 'Piutang' : 'Utang'}
                          </span>
                          {sourceWallet && (
                            <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:bg-sky-500/20 dark:text-sky-300">
                              Dari: {sourceWallet.name}
                            </span>
                          )}
                          {debt.linked_debt_id && (
                            <span className="rounded-full bg-fuchsia-100 px-2 py-0.5 text-[10px] font-semibold text-fuchsia-700 dark:bg-fuchsia-500/20 dark:text-fuchsia-300">
                              Sinkron Ruang Bersama
                            </span>
                          )}
                          {isPaid && (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              Lunas
                            </span>
                          )}
                        </div>
                        <h3 className="mt-1.5 truncate text-sm font-bold text-slate-900 dark:text-white">
                          {debt.person_name}
                        </h3>
                        {debt.description && (
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {debt.description}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        {debt.shared_event_id && (
                          <button
                            type="button"
                            onClick={() =>
                              setSharingEventId(debt.shared_event_id)
                            }
                            aria-label="Bagikan rincian patungan"
                            title="Bagikan rincian patungan (WA & Link Publik)"
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
                          >
                            <Share2 className="h-3 w-3" />
                            <span>Bagikan</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteDebt(debt.id)}
                          aria-label={`Hapus catatan ${debt.person_name}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Progress Cicilan jika sudah dibayar sebagian */}
                    {paidAmt > 0 && !isPaid && (
                      <div className="mt-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                          <span className="font-medium text-slate-500 dark:text-slate-400">
                            Terbayar {displayMoney(paidAmt)} /{' '}
                            {displayMoney(totalAmt)} • Sisa{' '}
                            {displayMoney(remainingAmt)}
                          </span>
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                            {paidPct}%
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div
                            className="h-full rounded-full bg-emerald-500 transition-all"
                            style={{ width: `${paidPct}%` }}
                          />
                        </div>
                      </div>
                    )}

                    <div className="mt-3 flex items-center justify-between gap-2">
                      <div>
                        <p
                          className={`text-base font-bold ${
                            isPiutang
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {isPaid
                            ? displayMoney(totalAmt)
                            : displayMoney(remainingAmt)}
                        </p>
                        {debt.due_date && (
                          <p className="text-[11px] text-slate-400">
                            Jatuh tempo: {formatShortDate(debt.due_date)}
                          </p>
                        )}
                      </div>

                      {!isPaid && (
                        <button
                          type="button"
                          onClick={() => openSettleModal(debt)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition hover:border-slate-900 hover:bg-slate-900 hover:text-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-emerald-500 dark:hover:bg-emerald-600 dark:hover:text-white"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>
                            {isPiutang ? 'Terima / Cicil' : 'Bayar / Cicil'}
                          </span>
                        </button>
                      )}
                    </div>

                    {/* Accordion Riwayat Cicilan */}
                    {(() => {
                      const history = paymentsByDebtId[debt.id] || []
                      if (history.length === 0) return null
                      const isExpanded = expandedDebtPaymentsId === debt.id
                      return (
                        <div className="mt-3 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedDebtPaymentsId(
                                isExpanded ? null : debt.id,
                              )
                            }
                            className="text-[11px] font-semibold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                          >
                            {isExpanded
                              ? 'Sembunyikan Riwayat Cicilan ▲'
                              : `Lihat Riwayat Cicilan (${history.length}) ▼`}
                          </button>
                          {isExpanded && (
                            <div className="mt-2 space-y-1.5">
                              {history.map((pay) => {
                                const wName =
                                  wallets.find((w) => w.id === pay.wallet_id)
                                    ?.name || 'Dompet'
                                return (
                                  <div
                                    key={pay.id}
                                    className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-2.5 py-1.5 text-[11px] dark:bg-slate-800/70"
                                  >
                                    <div className="min-w-0">
                                      <p className="font-semibold text-slate-800 dark:text-slate-200">
                                        {displayMoney(pay.amount)} • {wName}
                                      </p>
                                      <p className="text-[10px] text-slate-400">
                                        {formatShortDate(pay.payment_date)}
                                      </p>
                                    </div>
                                    <button
                                      type="button"
                                      disabled={deletingPaymentId === pay.id}
                                      onClick={() =>
                                        handleDeleteDebtPayment(debt, pay)
                                      }
                                      title="Batalkan cicilan ini"
                                      aria-label="Batalkan cicilan"
                                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                                    >
                                      {deletingPaymentId === pay.id ? (
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                      ) : (
                                        <Trash2 className="h-3.5 w-3.5" />
                                      )}
                                    </button>
                                  </div>
                                )
                              })}
                            </div>
                          )}
                        </div>
                      )
                    })()}
                  </div>
                )
              }

              return (
                <div className="space-y-4">
                  {/* Grup Patungan Acara (Collapsible) */}
                  {patunganEventGroups.map((group) => {
                    const isExpanded = expandedEventGroups.has(group.key)
                    const pct = group.progressPct
                    const isCreatingLink = creatingLinkGroupKey === group.key

                    return (
                      <div
                        key={group.key}
                        className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-4 dark:border-emerald-500/30 dark:bg-emerald-500/5"
                      >
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-emerald-700 uppercase dark:bg-emerald-500/20 dark:text-emerald-300">
                                <Users className="h-3 w-3" />
                                <span>Patungan Acara</span>
                              </span>
                              {group.totalRemaining <= 0 && (
                                <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                  Lunas 100%
                                </span>
                              )}
                              {!group.sharedEventId && (
                                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
                                  Belum Ada Link
                                </span>
                              )}
                            </div>
                            <h3 className="mt-1.5 text-sm font-extrabold text-slate-900 dark:text-white">
                              {group.title}
                            </h3>
                            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                              Terkumpul{' '}
                              <span className="font-bold text-emerald-700 dark:text-emerald-400">
                                {formatRupiah(group.totalCollected)}
                              </span>{' '}
                              / {formatRupiah(group.targetCollect)}
                              {group.totalRemaining > 0 && (
                                <>
                                  {' '}
                                  •{' '}
                                  <span className="font-bold text-rose-600 dark:text-rose-400">
                                    Kurang {formatRupiah(group.totalRemaining)}
                                  </span>
                                </>
                              )}
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                              {group.paidCount} / {group.totalCount} orang lunas
                              • {pct}% • Total Acara{' '}
                              {formatRupiah(group.totalAmount)} (
                              {formatRupiah(group.perPersonAmount)}/org)
                            </p>
                            <div className="mt-2 h-2 w-full max-w-sm overflow-hidden rounded-full bg-emerald-200/70 dark:bg-slate-800">
                              <div
                                className="h-full rounded-full bg-emerald-500 transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={isCreatingLink}
                              onClick={() => handleShareOrCreateEventLink(group)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-500 disabled:opacity-60"
                            >
                              {isCreatingLink ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Share2 className="h-3.5 w-3.5" />
                              )}
                              <span>
                                {group.sharedEventId
                                  ? 'Bagikan'
                                  : 'Buat Link & Bagikan'}
                              </span>
                            </button>

                            {group.totalRemaining > 0 && (
                              <button
                                type="button"
                                onClick={() => openCoverEventModal(group)}
                                className="inline-flex items-center gap-1 rounded-xl bg-amber-500 px-3 py-2 text-xs font-bold text-slate-950 shadow-xs transition hover:bg-amber-400"
                              >
                                <Coins className="h-3.5 w-3.5" />
                                <span>Cover Sisa</span>
                              </button>
                            )}

                            {group.sharedEventId && (
                              <button
                                type="button"
                                onClick={() =>
                                  setAddingExpenseEventId(group.sharedEventId)
                                }
                                className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50 dark:border-emerald-500/30 dark:bg-slate-900 dark:text-emerald-300 dark:hover:bg-emerald-500/15"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                <span>Tambah Belanja</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => setEventGroupPendingDelete(group)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 dark:border-rose-500/30 dark:bg-slate-900 dark:text-rose-400 dark:hover:bg-rose-500/15"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Hapus Acara</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => toggleEventGroupExpanded(group.key)}
                              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                            >
                              <span>
                                {isExpanded
                                  ? 'Tutup'
                                  : `Lihat (${group.visibleDebts.length})`}
                              </span>
                              {isExpanded ? (
                                <ChevronUp className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="mt-3.5 grid grid-cols-1 gap-3 border-t border-emerald-200/70 pt-3.5 md:grid-cols-2 dark:border-emerald-500/20">
                            {group.visibleDebts.map(renderDebtCard)}
                          </div>
                        )}
                      </div>
                    )
                  })}

                  {/* Utang / Piutang Reguler */}
                  {regularFilteredDebts.length > 0 && (
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      {regularFilteredDebts.map(renderDebtCard)}
                    </div>
                  )}
                </div>
              )
            })()
          )}
        </section>
      )}

      {/* ==================== SUB-TAB 4: TAGIHAN RUTIN ==================== */}
      {subTab === 'tagihan' && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Tagihan Rutin ({monthRange.label})
              </h2>
              <p className="text-[11px] text-slate-400">
                {bills.length} tagihan bulanan tercatat
              </p>
            </div>
            <button
              id="add-bill-button"
              type="button"
              onClick={openAddBillModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Tagihan</span>
            </button>
          </div>

          {bills.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-10 text-center text-xs text-slate-400">
              Belum ada tagihan rutin (listrik, WiFi, langganan, dll). Klik
              &quot;+ Tagihan&quot; untuk menambahkan.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {bills.map((bill) => {
                const isAutoDebitedThisMonth =
                  bill.last_auto_debited_month === currentMonthKey
                const isPaid =
                  bill.last_paid_month === currentMonthKey ||
                  isAutoDebitedThisMonth
                const dueDay = Number(bill.due_day) || 1
                const diffDays = dueDay - todayDayOfMonth
                const isOverdue = !isPaid && diffDays < 0
                const isSoon = !isPaid && diffDays >= 0 && diffDays <= 3
                const autoWalletName = bill.wallet_id
                  ? wallets.find((w) => w.id === bill.wallet_id)?.name || 'Dompet'
                  : null
                const shortMonthLabel = (() => {
                  const [y, m] = currentMonthKey.split('-').map(Number)
                  if (!y || !m) return currentMonthKey
                  return new Intl.DateTimeFormat('id-ID', {
                    month: 'short',
                    year: 'numeric',
                  }).format(new Date(y, m - 1, 1))
                })()

                const badgeClass = isPaid
                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                  : isOverdue
                    ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                    : isSoon
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'

                const badgeText = isAutoDebitedThisMonth
                  ? `Tercatat ${shortMonthLabel}`
                  : isPaid
                    ? 'Sudah Dibayar'
                    : isOverdue
                      ? `Terlewat (tgl ${dueDay})`
                      : isSoon
                        ? diffDays === 0
                          ? 'Jatuh tempo hari ini'
                          : `H-${diffDays} (tgl ${dueDay})`
                        : `Jatuh Tempo tgl ${dueDay}`

                return (
                  <div
                    key={bill.id}
                    className={`rounded-2xl border bg-white p-4 shadow-2xs dark:bg-slate-900/90 ${
                      isOverdue
                        ? 'border-rose-200 dark:border-rose-500/30'
                        : isSoon
                          ? 'border-amber-200 dark:border-amber-500/30'
                          : 'border-slate-200/80 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${badgeClass}`}
                          >
                            {badgeText}
                          </span>
                          {bill.is_auto_debit && (
                            <span className="inline-block rounded-full bg-indigo-100 px-2.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                              Auto-Debit{autoWalletName ? ` • ${autoWalletName}` : ''}
                            </span>
                          )}
                        </div>
                        <h3 className="mt-1.5 truncate text-sm font-bold text-slate-900 dark:text-white">
                          {bill.name}
                        </h3>
                        <p className="text-[11px] text-slate-400">
                          {bill.category || 'Tagihan'}
                          {bill.notes ? ` • ${bill.notes}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditBillModal(bill)}
                          aria-label={`Edit tagihan ${bill.name}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBill(bill.id)}
                          aria-label={`Hapus tagihan ${bill.name}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2">
                      <p className="text-base font-bold text-slate-900">
                        {displayMoney(bill.amount)}
                      </p>
                      {!isPaid && (
                        <button
                          type="button"
                          onClick={() => openPayBillModal(bill)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Bayar Sekarang</span>
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      )}

      {/* ==================== SUB-TAB 5: PATUNGAN / LANGGANAN BERSAMA ==================== */}
      {subTab === 'patungan' && (
        <SharedSubscriptionsSection
          userId={userId}
          refreshKey={refreshKey}
          hideBalances={hideBalances}
          onFinanceChanged={onFinanceChanged}
        />
      )}

      {/* ==================== SUB-TAB 6: ASET & NET WORTH ==================== */}
      {subTab === 'aset' && (
        <NetWorthSection userId={userId} hideBalances={hideBalances} />
      )}

      {/* ==================== SUB-TAB 6: KALKULATOR KEUANGAN ==================== */}
      {subTab === 'kalkulator' && <CalculatorSection />}

      {/* ==================== MODAL TAMBAH/EDIT TAGIHAN ==================== */}
      {isBillModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {editingBill ? 'Edit Tagihan Rutin' : 'Tambah Tagihan Rutin'}
              </h3>
              <button
                type="button"
                onClick={() => setIsBillModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveBill} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Nama Tagihan
                </label>
                <input
                  type="text"
                  required
                  value={billName}
                  onChange={(e) => setBillName(e.target.value)}
                  placeholder="Contoh: WiFi Indihome, Listrik PLN, Spotify"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Estimasi Nominal (Rp)
                  </label>
                  <CurrencyInput
                    required
                    value={billAmount}
                    onChange={(val) => setBillAmount(val)}
                    placeholder="Rp. 350.000"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Tgl Jatuh Tempo (1-31)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    required
                    value={billDueDay}
                    onChange={(e) => setBillDueDay(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Kategori
                </label>
                {expenseCategories.length > 0 ? (
                  <select
                    value={billCategory}
                    onChange={(e) => {
                      const val = e.target.value
                      setBillCategory(val)
                      const found = expenseCategories.find((c) => c.name === val)
                      setBillCategoryId(found?.id || '')
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    {expenseCategories.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={billCategory}
                    onChange={(e) => setBillCategory(e.target.value)}
                    placeholder="Tagihan"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                )}
              </div>

              {/* Toggle Auto-Debit Otomatis */}
              <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/50 p-3 dark:border-indigo-500/30 dark:bg-indigo-500/10">
                <label className="flex cursor-pointer items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      Auto-Debit Otomatis
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                      Otomatis catat pengeluaran &amp; potong saldo dompet pada
                      tanggal jatuh tempo.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={billIsAutoDebit}
                    onChange={(e) => {
                      const next = e.target.checked
                      setBillIsAutoDebit(next)
                      if (next && !billWalletId && wallets[0]?.id) {
                        setBillWalletId(wallets[0].id)
                      }
                    }}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-indigo-600"
                  />
                </label>

                {billIsAutoDebit && (
                  <div className="mt-3 space-y-2.5 border-t border-indigo-200/60 pt-2.5 dark:border-indigo-500/20">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                        Dompet Sumber <span className="text-rose-500">*</span>
                      </label>
                      <select
                        required
                        value={billWalletId}
                        onChange={(e) => setBillWalletId(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      >
                        <option value="">Pilih Dompet Sumber</option>
                        {wallets.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Catatan (Opsional)
                </label>
                <input
                  type="text"
                  value={billNotes}
                  onChange={(e) => setBillNotes(e.target.value)}
                  placeholder="Contoh: No. Pelanggan 123456"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={isSavingBill}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {isSavingBill ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <span>Simpan Tagihan</span>
                )}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL BAYAR TAGIHAN ==================== */}
      {payingBill && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Bayar Tagihan
                </h3>
                <p className="text-xs text-slate-500">{payingBill.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setPayingBill(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmPayBill} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Nominal Bayar (Rp) — bisa disesuaikan
                </label>
                <CurrencyInput
                  required
                  value={payBillAmount}
                  onChange={(val) => setPayBillAmount(val)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              {wallets.length > 0 && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Potong dari Dompet
                  </label>
                  <select
                    value={payBillWalletId}
                    onChange={(e) => setPayBillWalletId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <button
                type="submit"
                disabled={isPayingBill}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
              >
                {isPayingBill ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <span>Konfirmasi Bayar</span>
                )}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL ANGGARAN ==================== */}
      {isBudgetModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {editingBudget ? 'Edit Anggaran' : 'Tambah Anggaran Bulanan'}
              </h3>
              <button
                type="button"
                onClick={() => setIsBudgetModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveBudget} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Kategori Pengeluaran
                </label>
                {expenseCategories.length > 0 ? (
                  <select
                    required
                    value={budgetCategory}
                    onChange={(e) => setBudgetCategory(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                  >
                    {expenseCategories.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    required
                    value={budgetCategory}
                    onChange={(e) => setBudgetCategory(e.target.value)}
                    placeholder="Contoh: Makan & Minum"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                  />
                )}
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Batas Bulanan (Rp)
                </label>
                <CurrencyInput
                  required
                  value={budgetLimit}
                  onChange={(val) => setBudgetLimit(val)}
                  placeholder="Rp. 1.500.000"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <button
                type="submit"
                disabled={isSavingBudget}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {isSavingBudget ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <span>Simpan Anggaran</span>
                )}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL TARGET TABUNGAN ==================== */}
      {isGoalModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {editingGoal ? 'Edit Target Tabungan' : 'Tambah Target Tabungan'}
              </h3>
              <button
                type="button"
                onClick={() => setIsGoalModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveGoal} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Nama Target
                </label>
                <input
                  type="text"
                  required
                  value={goalName}
                  onChange={(e) => setGoalName(e.target.value)}
                  placeholder="Contoh: Dana Darurat, Laptop Baru"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Nominal Target (Rp)
                  </label>
                  <CurrencyInput
                    required
                    value={goalTarget}
                    onChange={(val) => setGoalTarget(val)}
                    placeholder="Rp. 5.000.000"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Terkumpul (Rp)
                  </label>
                  <CurrencyInput
                    value={goalCurrent}
                    onChange={(val) => setGoalCurrent(val)}
                    placeholder="Rp. 0"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Target Tanggal (Opsional)
                </label>
                <input
                  type="date"
                  value={goalDeadline}
                  onChange={(e) => setGoalDeadline(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={isSavingGoal}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {isSavingGoal ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <span>Simpan Target</span>
                )}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL ISI TABUNGAN ==================== */}
      {topUpGoal && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Isi Tabungan
                </h3>
                <p className="text-xs text-slate-500">{topUpGoal.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setTopUpGoal(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleTopUpGoal} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Nominal Tambahan (Rp)
                </label>
                <CurrencyInput
                  required
                  value={topUpAmount}
                  onChange={(val) => setTopUpAmount(val)}
                  placeholder="Rp. 250.000"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                <label className="flex cursor-pointer items-start gap-2.5 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={topUpDeductWallet}
                    onChange={(e) => setTopUpDeductWallet(e.target.checked)}
                    disabled={wallets.length === 0}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300"
                  />
                  <span>
                    Sekaligus potong saldo dompet (dicatat sebagai Pengeluaran
                    kategori Tabungan)
                  </span>
                </label>

                {topUpDeductWallet && wallets.length > 0 && (
                  <select
                    value={topUpWalletId}
                    onChange={(e) => setTopUpWalletId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <button
                type="submit"
                disabled={isSavingTopUp}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {isSavingTopUp ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <span>Simpan Pengisian</span>
                )}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL TAMBAH UTANG/PIUTANG ==================== */}
      {isDebtModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                Catat Utang / Piutang
              </h3>
              <button
                type="button"
                onClick={() => setIsDebtModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveDebt} className="mt-4 space-y-3.5">
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setDebtType('hutang')}
                  className={`rounded-lg py-2 text-xs font-semibold transition ${
                    debtType === 'hutang'
                      ? 'bg-rose-600 text-white'
                      : 'text-slate-600'
                  }`}
                >
                  Utang (Saya Berutang)
                </button>
                <button
                  type="button"
                  onClick={() => setDebtType('piutang')}
                  className={`rounded-lg py-2 text-xs font-semibold transition ${
                    debtType === 'piutang'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600'
                  }`}
                >
                  Piutang (Orang Berutang)
                </button>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Nama Orang / Pihak
                </label>
                <input
                  type="text"
                  required
                  value={debtPerson}
                  onChange={(e) => setDebtPerson(e.target.value)}
                  placeholder="Contoh: Budi"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Nominal (Rp)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={formatNumberInput(debtAmount)}
                    onChange={(e) =>
                      setDebtAmount(e.target.value.replace(/\D/g, ''))
                    }
                    placeholder="100.000"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Jatuh Tempo (Opsional)
                  </label>
                  <input
                    type="date"
                    value={debtDueDate}
                    onChange={(e) => setDebtDueDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Keterangan (Opsional)
                </label>
                <input
                  type="text"
                  value={debtDescription}
                  onChange={(e) => setDebtDescription(e.target.value)}
                  placeholder="Contoh: Pinjam darurat / Tagihan SPayLater"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              {Number(debtAmount) > 0 && (
                <p className="-mt-2 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  Terbaca: {terbilangRupiah(Number(debtAmount))}
                </p>
              )}

              {/* Opsi Potong Saldo Dompet Sumber (khusus Piutang) */}
              {debtType === 'piutang' && wallets.length > 0 && (
                <div className="space-y-2.5 rounded-2xl border border-emerald-200/80 bg-emerald-50/50 p-3 dark:border-emerald-500/30 dark:bg-emerald-500/10">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      Dompet Sumber (Opsional)
                    </label>
                    <select
                      value={piutangSourceWalletId}
                      onChange={(e) =>
                        setPiutangSourceWalletId(e.target.value)
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    >
                      <option value="">— Tanpa dompet sumber —</option>
                      {wallets.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {piutangSourceWalletId && (
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-emerald-200">
                      <input
                        type="checkbox"
                        checked={piutangAutoDeduct}
                        onChange={(e) =>
                          setPiutangAutoDeduct(e.target.checked)
                        }
                        className="h-4 w-4 rounded border-slate-300 accent-emerald-600"
                      />
                      <span className="font-medium">
                        Otomatis potong saldo dompet ini
                      </span>
                    </label>
                  )}
                </div>
              )}

              {/* Opsi Pinjam dari Ruang Bersama (khusus Mode Pribadi & Utang) */}
              {!activeWorkspace &&
                debtType === 'hutang' &&
                primarySharedWorkspace &&
                sharedWorkspaceWallets.length > 0 && (
                  <div className="space-y-2.5 rounded-2xl border border-fuchsia-200/80 bg-fuchsia-50/70 p-3 dark:border-fuchsia-500/30 dark:bg-fuchsia-500/10">
                    <label className="flex cursor-pointer items-start gap-2.5 text-xs">
                      <input
                        type="checkbox"
                        checked={debtFromSharedSpace}
                        onChange={(e) => {
                          const checked = e.target.checked
                          setDebtFromSharedSpace(checked)
                          if (checked) {
                            setDebtFromInternalWallet(false)
                            if (!debtPerson.trim()) {
                              setDebtPerson(
                                primarySharedWorkspace.name || 'Ruang Bersama',
                              )
                            }
                            if (
                              !debtSharedSourceWalletId &&
                              sharedWorkspaceWallets[0]
                            ) {
                              setDebtSharedSourceWalletId(
                                sharedWorkspaceWallets[0].id,
                              )
                            }
                            if (!debtPersonalDestWalletId && wallets[0]) {
                              setDebtPersonalDestWalletId(wallets[0].id)
                            }
                          }
                        }}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-fuchsia-600"
                      />
                      <span className="font-semibold text-fuchsia-900 dark:text-fuchsia-200">
                        Pinjam dari Ruang Bersama ({primarySharedWorkspace.name})
                      </span>
                    </label>

                    {debtFromSharedSpace && (
                      <div className="space-y-2.5 pt-1">
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-fuchsia-800 dark:text-fuchsia-300">
                            Dompet Ruang Bersama (Sumber)
                          </label>
                          <select
                            required
                            value={debtSharedSourceWalletId}
                            onChange={(e) =>
                              setDebtSharedSourceWalletId(e.target.value)
                            }
                            className="w-full rounded-xl border border-fuchsia-200 bg-white px-2.5 py-2 text-xs text-slate-900 outline-none dark:border-fuchsia-500/40 dark:bg-slate-900 dark:text-slate-100"
                          >
                            {sharedWorkspaceWallets.map((w) => (
                              <option key={w.id} value={w.id}>
                                {w.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        {wallets.length > 0 && (
                          <>
                            <label className="flex cursor-pointer items-center gap-2 text-[11px] text-fuchsia-900 dark:text-fuchsia-200">
                              <input
                                type="checkbox"
                                checked={debtCreditPersonalWallet}
                                onChange={(e) =>
                                  setDebtCreditPersonalWallet(e.target.checked)
                                }
                                className="h-3.5 w-3.5 rounded border-slate-300 accent-fuchsia-600"
                              />
                              <span>Masukkan dana ke dompet pribadi</span>
                            </label>

                            {debtCreditPersonalWallet && (
                              <div>
                                <label className="mb-1 block text-[11px] font-semibold text-fuchsia-800 dark:text-fuchsia-300">
                                  Dompet Pribadi (Penerima)
                                </label>
                                <select
                                  required
                                  value={debtPersonalDestWalletId}
                                  onChange={(e) =>
                                    setDebtPersonalDestWalletId(e.target.value)
                                  }
                                  className="w-full rounded-xl border border-fuchsia-200 bg-white px-2.5 py-2 text-xs text-slate-900 outline-none dark:border-fuchsia-500/40 dark:bg-slate-900 dark:text-slate-100"
                                >
                                  {wallets.map((w) => (
                                    <option key={w.id} value={w.id}>
                                      {w.name}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                          </>
                        )}

                        <p className="text-[11px] leading-relaxed text-fuchsia-700/90 dark:text-fuchsia-300/90">
                          Otomatis mencatat Piutang & pengeluaran di Ruang
                          Bersama, serta Utang di ruang Pribadi secara sinkron.
                        </p>
                      </div>
                    )}
                  </div>
                )}

              {/* Opsi Sumber Dana dari Dompet Sendiri (khusus Utang) */}
              {debtType === 'hutang' &&
                !debtFromSharedSpace &&
                wallets.length > 0 && (
                <div className="space-y-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-700/80 dark:bg-slate-800/60">
                  <label className="flex cursor-pointer items-start gap-2.5 text-xs">
                    <input
                      type="checkbox"
                      checked={debtFromInternalWallet}
                      onChange={(e) =>
                        setDebtFromInternalWallet(e.target.checked)
                      }
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-emerald-600"
                    />
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      Sumber dana dari dompet sendiri (misal: Tabungan Bersama)
                    </span>
                  </label>

                  {debtFromInternalWallet && (
                    <div className="space-y-2.5 pt-1">
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            Dompet Sumber
                          </label>
                          <select
                            required
                            value={debtSourceWalletId}
                            onChange={(e) =>
                              setDebtSourceWalletId(e.target.value)
                            }
                            className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          >
                            {wallets.map((w) => (
                              <option key={w.id} value={w.id}>
                                {w.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            Dompet Penerima
                          </label>
                          <select
                            required={debtAutoTransfer}
                            value={debtDestWalletId}
                            onChange={(e) =>
                              setDebtDestWalletId(e.target.value)
                            }
                            className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          >
                            {wallets.map((w) => (
                              <option key={w.id} value={w.id}>
                                {w.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={debtAutoTransfer}
                          onChange={(e) =>
                            setDebtAutoTransfer(e.target.checked)
                          }
                          className="h-3.5 w-3.5 rounded border-slate-300 accent-emerald-600"
                        />
                        <span>Otomatis catat Transfer saldo sekarang</span>
                      </label>
                    </div>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={isSavingDebt}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                {isSavingDebt ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <span>Simpan Catatan</span>
                )}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL BAYAR / CICIL UTANG & PIUTANG ==================== */}
      {settlingDebt && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {settlingDebt.type === 'piutang'
                    ? 'Terima Pembayaran Piutang'
                    : 'Bayar / Cicil Utang'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {settlingDebt.person_name} • Sisa:{' '}
                  {formatRupiah(
                    Math.max(
                      0,
                      (Number(settlingDebt.amount) || 0) -
                        (Number(settlingDebt.paid_amount) || 0),
                    ),
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettlingDebt(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleConfirmSettleDebt}
              className="mt-4 space-y-3.5"
            >
              {settlingDebt.linked_debt_id && (
                <div className="rounded-xl border border-fuchsia-200/80 bg-fuchsia-50/70 px-3 py-2.5 text-xs text-fuchsia-800 dark:border-fuchsia-500/30 dark:bg-fuchsia-500/10 dark:text-fuchsia-200">
                  {settlingDebt.type === 'piutang'
                    ? 'Sinkronisasi Aktif: Pembayaran ini akan otomatis memperbarui status Utang terkait di ruang Pribadi.'
                    : `Otomatis dikembalikan ke dompet ${
                        sharedWorkspaceWallets.find(
                          (w) => w.id === settlingDebt.linked_wallet_id,
                        )?.name || 'Ruang Bersama'
                      } & memperbarui catatan Piutang di Ruang Bersama.`}
                </div>
              )}

              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {settlingDebt.type === 'piutang'
                      ? 'Nominal Diterima (Rp)'
                      : 'Nominal Bayar (Rp)'}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const rem = Math.max(
                        0,
                        (Number(settlingDebt.amount) || 0) -
                          (Number(settlingDebt.paid_amount) || 0),
                      )
                      setSettleAmount(String(rem))
                    }}
                    className="text-[11px] font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                  >
                    Bayar Lunas
                  </button>
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={formatNumberInput(settleAmount)}
                  onChange={(e) =>
                    setSettleAmount(e.target.value.replace(/\D/g, ''))
                  }
                  placeholder="Contoh: 100.000"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                {Number(settleAmount) > 0 && (
                  <p className="mt-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    Terbaca: {terbilangRupiah(Number(settleAmount))}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Biaya Admin / Bunga (Rp)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={formatNumberInput(settleAdminFee)}
                    onChange={(e) =>
                      setSettleAdminFee(e.target.value.replace(/\D/g, '') || '0')
                    }
                    placeholder="0"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Tanggal Bayar
                  </label>
                  <input
                    type="date"
                    required
                    value={settleDate}
                    onChange={(e) => setSettleDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-3 text-xs dark:border-emerald-500/30 dark:bg-emerald-500/10">
                <input
                  type="checkbox"
                  checked={settleAutoRecord}
                  onChange={(e) => setSettleAutoRecord(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-emerald-600"
                />
                <span className="font-medium text-slate-800 dark:text-emerald-200">
                  {settlingDebt.type === 'piutang'
                    ? 'Otomatis catat transaksi Pemasukan & tambah saldo dompet'
                    : settlingDebt.source_wallet_id
                      ? 'Otomatis catat Transfer kembali ke dompet sumber'
                      : 'Otomatis catat transaksi & kurangi saldo dompet'}
                </span>
              </label>

              {settleAutoRecord && wallets.length > 0 && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {settlingDebt.type === 'piutang'
                      ? 'Dompet Penerima'
                      : 'Dompet Pembayaran'}
                  </label>
                  <select
                    required
                    value={settleWalletId}
                    onChange={(e) => setSettleWalletId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <button
                type="submit"
                disabled={isSettlingDebt}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                {isSettlingDebt ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <span>Konfirmasi Pembayaran</span>
                )}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal Bagikan Rincian Acara (WA + Link Publik) */}
      <ShareEventModal
        isOpen={Boolean(sharingEventId)}
        onClose={() => setSharingEventId(null)}
        sharedEventId={sharingEventId}
      />

      {/* Modal Tambah Belanja Susulan ke Patungan Acara */}
      <AddExpenseToEventModal
        isOpen={Boolean(addingExpenseEventId)}
        onClose={() => setAddingExpenseEventId(null)}
        sharedEventId={addingExpenseEventId}
        userId={userId}
        activeWorkspace={activeWorkspace}
        onAdded={async (msg) => {
          showToast(msg)
          await fetchPlanningData()
        }}
      />

      {/* Modal Cover Sisa Kekurangan Acara */}
      {coveringEventGroup && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Cover Sisa Kekurangan Acara
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {coveringEventGroup.title} • Kurang{' '}
                  {formatRupiah(coveringEventGroup.totalRemaining)}
                </p>
              </div>
              <button
                type="button"
                disabled={isCoveringEvent}
                onClick={() => setCoveringEventGroup(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleConfirmCoverEventRemaining}
              className="mt-4 space-y-3.5"
            >
              <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                Hanya mencatat <strong>1x pemasukan</strong> ke dompet tujuan &
                otomatis menandai semua anggota lain sebagai{' '}
                <strong>Lunas</strong> (status grup langsung{' '}
                <strong>Lunas 100%</strong>).
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Dibayar / Di-cover Oleh
                </label>
                <select
                  value={coverPayerDebtId}
                  onChange={(e) => setCoverPayerDebtId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-medium text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {coveringEventGroup.allDebts
                    .filter((d) => d.status !== 'paid')
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.person_name} (kurang{' '}
                        {formatRupiah(
                          Math.max(
                            0,
                            (Number(d.amount) || 0) -
                              (Number(d.paid_amount) || 0),
                          ),
                        )}
                        )
                      </option>
                    ))}
                  <option value="custom">
                    Ketik nama pembayar / donatur lain...
                  </option>
                </select>
              </div>

              {coverPayerDebtId === 'custom' && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Nama Pembayar / Donatur
                  </label>
                  <input
                    type="text"
                    required
                    value={coverCustomPayer}
                    onChange={(e) => setCoverCustomPayer(e.target.value)}
                    placeholder="Contoh: Donatur / Bos / Pak Budi"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Nominal Cover (Rp)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={formatNumberInput(coverAmount)}
                  onChange={(e) =>
                    setCoverAmount(e.target.value.replace(/\D/g, ''))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                {Number(coverAmount) > 0 && (
                  <p className="mt-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    Terbaca: {terbilangRupiah(Number(coverAmount))}
                  </p>
                )}
                {Number(coverAmount) >
                  (Number(coveringEventGroup.totalRemaining) || 0) &&
                  (() => {
                    const liveSurplus =
                      Number(coverAmount) -
                      (Number(coveringEventGroup.totalRemaining) || 0)
                    return (
                      <div className="mt-2.5 space-y-2.5 rounded-2xl border border-emerald-200/80 bg-emerald-50/70 p-3 dark:border-emerald-500/30 dark:bg-emerald-500/10">
                        <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                          Kelebihan / Surplus: +{formatRupiah(liveSurplus)}
                        </p>

                        <div className="space-y-2">
                          <label
                            className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 transition ${
                              coverSurplusMode === 'personal'
                                ? 'border-emerald-500 bg-white dark:border-emerald-400 dark:bg-slate-900'
                                : 'border-emerald-200/70 bg-white/60 dark:border-slate-700 dark:bg-slate-900/50'
                            }`}
                          >
                            <input
                              type="radio"
                              name="coverSurplusMode"
                              value="personal"
                              checked={coverSurplusMode === 'personal'}
                              onChange={() => setCoverSurplusMode('personal')}
                              className="mt-0.5 h-3.5 w-3.5 accent-emerald-600"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 dark:text-white">
                                Masuk Saldo Pribadi
                              </p>
                              <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                                Seluruh nominal masuk ke dompet tujuan tanpa
                                catatan tambahan.
                              </p>
                            </div>
                          </label>

                          <label
                            className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 transition ${
                              coverSurplusMode === 'titipan'
                                ? 'border-emerald-500 bg-white dark:border-emerald-400 dark:bg-slate-900'
                                : 'border-emerald-200/70 bg-white/60 dark:border-slate-700 dark:bg-slate-900/50'
                            }`}
                          >
                            <input
                              type="radio"
                              name="coverSurplusMode"
                              value="titipan"
                              checked={coverSurplusMode === 'titipan'}
                              onChange={() => setCoverSurplusMode('titipan')}
                              className="mt-0.5 h-3.5 w-3.5 accent-emerald-600"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 dark:text-white">
                                Simpan sebagai Dana Titipan / Kas Acara
                              </p>
                              <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                                Saldo dompet tetap tercatat penuh sesuai mutasi
                                bank, dan sisa {formatRupiah(liveSurplus)}{' '}
                                otomatis dicatat sebagai Utang / Dana Titipan.
                              </p>
                            </div>
                          </label>
                        </div>

                        {coverSurplusMode === 'titipan' && (
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                              Nama Kas / Titipan
                            </label>
                            <input
                              type="text"
                              value={coverTitipanName}
                              onChange={(e) =>
                                setCoverTitipanName(e.target.value)
                              }
                              placeholder={`Kas Sisa — ${coveringEventGroup.title}`}
                              className="w-full rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            />
                          </div>
                        )}

                        <label className="flex cursor-pointer items-center gap-2 border-t border-emerald-200/70 pt-2 text-[11px] font-medium text-emerald-900 dark:border-emerald-500/20 dark:text-emerald-200">
                          <input
                            type="checkbox"
                            checked={coverShowSurplus}
                            onChange={(e) =>
                              setCoverShowSurplus(e.target.checked)
                            }
                            className="h-3.5 w-3.5 rounded border-slate-300 accent-emerald-600"
                          />
                          <span>
                            Tampilkan surplus di Link Publik &amp; Rekap WA
                          </span>
                        </label>
                      </div>
                    )
                  })()}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Dompet Tujuan
                  </label>
                  <select
                    required
                    value={coverWalletId}
                    onChange={(e) => setCoverWalletId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2.5 text-xs font-medium text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Tanggal Bayar
                  </label>
                  <input
                    type="date"
                    required
                    value={coverDate}
                    onChange={(e) => setCoverDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isCoveringEvent}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
              >
                {isCoveringEvent ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <span>Konfirmasi Cover & Lunaskan Acara</span>
                )}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Grup Patungan Acara Sekaligus */}
      {eventGroupPendingDelete && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-t-3xl border border-slate-200 bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-rose-100 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400">
                  <Trash2 className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Hapus Acara Sekaligus?
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {eventGroupPendingDelete.title}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isDeletingEventGroup}
                onClick={() => setEventGroupPendingDelete(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-3.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Hapus semua{' '}
              <span className="font-bold text-slate-900 dark:text-white">
                {eventGroupPendingDelete.allDebts.length} catatan piutang
              </span>{' '}
              untuk acara{' '}
              <span className="font-bold text-slate-900 dark:text-white">
                &ldquo;{eventGroupPendingDelete.title}&rdquo;
              </span>{' '}
              sekaligus? Tindakan ini tidak dapat dibatalkan.
            </p>

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={isDeletingEventGroup}
                onClick={() => setEventGroupPendingDelete(null)}
                className="rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeletingEventGroup}
                onClick={handleConfirmDeleteEventGroup}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 py-2.5 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-60"
              >
                {isDeletingEventGroup ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <span>Ya, Hapus Semua</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Modal Split Bill Struk (Per Item) */}
      <SplitBillItemModal
        isOpen={isSplitBillModalOpen}
        onClose={() => setIsSplitBillModalOpen(false)}
        userId={userId}
        activeWorkspace={activeWorkspace}
        onSaved={async (msg) => {
          showToast(msg)
          await fetchPlanningData()
        }}
      />
    </div>
  )
}
