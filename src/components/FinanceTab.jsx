import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  CheckSquare,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  Plus,
  Receipt,
  Search,
  Share2,
  Sparkles,
  Tag,
  Tags,
  Trash2,
  Wallet,
  X,
  Zap,
  ZoomIn,
} from 'lucide-react'
import {
  exportTransactionsToCsv,
  formatRupiah,
  formatShortDate,
  getCurrentMonthRange,
  getTodayDateString,
  parseTransferDescription,
} from '../lib/format'
import {
  applyWorkspaceScope,
  getWorkspaceFields,
  useWorkspace,
} from '../context/WorkspaceContext'
import { ensureDefaultCategories } from '../lib/defaultCategories'
import { generateMonthlyPdfReport } from '../lib/pdfReport'
import { supabase } from '../lib/supabase'
import CurrencyInput from './CurrencyInput'
import ConfirmDeleteModal from './ConfirmDeleteModal'
import ConvertToDebtModal from './ConvertToDebtModal'
import ShareEventModal from './ShareEventModal'
import TransactionReceiptModal from './TransactionReceiptModal'
import TransactionModal from './TransactionModal'
import WalletIcon, {
  WALLET_ICON_CATEGORIES,
  WALLET_ICON_PRESETS,
  detectWalletIcon,
  resolveWalletIconKey,
} from './WalletIcon'

const DEFAULT_WALLETS = [
  { name: 'Cash', initial_balance: 0 },
  { name: 'Rekening Bank', initial_balance: 0 },
  { name: 'E-Wallet', initial_balance: 0 },
]

const DEFAULT_CATEGORIES = [
  { name: 'Makan & Minum', type: 'expense' },
  { name: 'Bensin & Transport', type: 'expense' },
  { name: 'Servis Kendaraan', type: 'expense' },
  { name: 'Belanja', type: 'expense' },
  { name: 'Lainnya', type: 'expense' },
  { name: 'Gaji/Utama', type: 'income' },
  { name: 'Tambahan/Bonus', type: 'income' },
]

function getDefaultMonthValue() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

export default function FinanceTab({
  userId,
  refreshKey = 0,
  hideBalances: externalHideBalances,
  onToggleHideBalances,
  onBudgetAlert,
  onTransactionCreated,
  onMultiSelectChange,
}) {
  const { activeWorkspace } = useWorkspace()
  const [wallets, setWallets] = useState([])
  const [categories, setCategories] = useState([])
  const [transactions, setTransactions] = useState([])
  const [txPendingDelete, setTxPendingDelete] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [toastMessage, setToastMessage] = useState('')
  const [isSeeding, setIsSeeding] = useState(false)

  // Preview foto struk
  const [previewReceiptUrl, setPreviewReceiptUrl] = useState('')
  const [isReceiptZoomed, setIsReceiptZoomed] = useState(false)

  // Privasi saldo
  const [localHideBalances, setLocalHideBalances] = useState(() => {
    try {
      return localStorage.getItem('lm_hide_balance') === 'true'
    } catch {
      return false
    }
  })

  const hideBalances =
    typeof externalHideBalances === 'boolean'
      ? externalHideBalances
      : localHideBalances

  // Filter & Pencarian
  const [searchQuery, setSearchQuery] = useState('')
  const [filterWalletId, setFilterWalletId] = useState('all')
  const [filterMonth, setFilterMonth] = useState(getDefaultMonthValue)
  const [filterEventTag, setFilterEventTag] = useState('all')

  // Multi-Select & Konversi Piutang / Patungan
  const [isSelectMode, setIsSelectMode] = useState(false)
  const [selectedTxIds, setSelectedTxIds] = useState(() => new Set())
  const [isBulkTagModalOpen, setIsBulkTagModalOpen] = useState(false)
  const [bulkTagValue, setBulkTagValue] = useState('')
  const [isSavingBulkTag, setIsSavingBulkTag] = useState(false)
  const [isConvertModalOpen, setIsConvertModalOpen] = useState(false)
  const [sharingEventId, setSharingEventId] = useState(null)
  const [sharingReceipt, setSharingReceipt] = useState(null)
  const [expandedItemTxIds, setExpandedItemTxIds] = useState(() => new Set())

  useEffect(() => {
    onMultiSelectChange?.(isSelectMode)
    return () => onMultiSelectChange?.(false)
  }, [isSelectMode, onMultiSelectChange])

  // Modal tambah / edit transaksi
  const [isTxModalOpen, setIsTxModalOpen] = useState(false)
  const [editingTx, setEditingTx] = useState(null)
  const [deletingTxId, setDeletingTxId] = useState(null)

  // Modal tambah/edit dompet & arsip
  const [isWalletModalOpen, setIsWalletModalOpen] = useState(false)
  const [editingWallet, setEditingWallet] = useState(null)
  const [walletName, setWalletName] = useState('')
  const [walletInitialBalance, setWalletInitialBalance] = useState('0')
  const [walletIcon, setWalletIcon] = useState('wallet')
  const [walletIconManual, setWalletIconManual] = useState(false)
  const [walletIconCategory, setWalletIconCategory] = useState('all')
  const [isSavingWallet, setIsSavingWallet] = useState(false)
  const [showArchivedWallets, setShowArchivedWallets] = useState(false)

  // Kelola Kategori Kustom
  const [customCategories, setCustomCategories] = useState([])
  const [isCatModalOpen, setIsCatModalOpen] = useState(false)
  const [newCatName, setNewCatName] = useState('')
  const [newCatType, setNewCatType] = useState('expense')
  const [newCatColor, setNewCatColor] = useState('#10b981')
  const [newCatIcon, setNewCatIcon] = useState('🏷️')
  const [isSavingCat, setIsSavingCat] = useState(false)

  // Quick Presets (localStorage)
  const presetStorageKey = `lm_quick_presets_${userId || 'default'}`
  const [presets, setPresets] = useState(() => {
    try {
      const saved = localStorage.getItem(`lm_quick_presets_${userId || 'default'}`)
      return saved ? JSON.parse(saved) : []
    } catch {
      return []
    }
  })
  const [isPresetModalOpen, setIsPresetModalOpen] = useState(false)
  const [presetLabel, setPresetLabel] = useState('')
  const [presetAmount, setPresetAmount] = useState('')
  const [presetWalletId, setPresetWalletId] = useState('')
  const [presetCategoryId, setPresetCategoryId] = useState('')
  const [runningPresetId, setRunningPresetId] = useState(null)

  const monthRange = useMemo(() => getCurrentMonthRange(), [])

  const toggleHideBalances = () => {
    if (onToggleHideBalances) {
      onToggleHideBalances()
      return
    }
    setLocalHideBalances((prev) => {
      const next = !prev
      try {
        localStorage.setItem('lm_hide_balance', String(next))
      } catch {
        // ignore storage errors
      }
      return next
    })
  }

  const displayMoney = (amount) =>
    hideBalances ? 'Rp •••••••' : formatRupiah(amount)

  const savePresets = (nextList) => {
    setPresets(nextList)
    try {
      localStorage.setItem(presetStorageKey, JSON.stringify(nextList))
    } catch {
      // ignore storage errors
    }
  }

  const fetchFinanceData = useCallback(async () => {
    if (!supabase || !userId) return
    setErrorMessage('')
    try {
      const [walletsRes, categoriesRes, customCatRes, txRes] =
        await Promise.all([
          applyWorkspaceScope(
            supabase.from('wallets').select('*'),
            userId,
            activeWorkspace,
          ).order('created_at', { ascending: true }),
          supabase
            .from('categories')
            .select('*')
            .order('created_at', { ascending: true }),
          supabase
            .from('custom_categories')
            .select('*')
            .order('created_at', { ascending: true }),
          applyWorkspaceScope(
            supabase.from('transactions').select('*'),
            userId,
            activeWorkspace,
          )
            .order('transaction_date', { ascending: false })
            .order('created_at', { ascending: false }),
        ])

      if (walletsRes.error) throw walletsRes.error
      if (categoriesRes.error) throw categoriesRes.error
      if (txRes.error) throw txRes.error

      let fetchedCategories = categoriesRes.data ?? []
      if (fetchedCategories.length === 0) {
        fetchedCategories = await ensureDefaultCategories(supabase, userId)
      }

      setWallets(walletsRes.data ?? [])
      setCategories(fetchedCategories)
      setCustomCategories(customCatRes.data ?? [])
      setTransactions(txRes.data ?? [])
    } catch (err) {
      setErrorMessage(
        err?.message || 'Gagal memuat data keuangan dari Supabase.',
      )
    } finally {
      setIsLoading(false)
    }
  }, [userId, activeWorkspace])

  useEffect(() => {
    fetchFinanceData()
  }, [fetchFinanceData, refreshKey])

  const walletMap = useMemo(() => {
    const map = new Map()
    wallets.forEach((w) => map.set(w.id, w))
    return map
  }, [wallets])

  const categoryMap = useMemo(() => {
    const map = new Map()
    categories.forEach((c) => map.set(c.id, c))
    return map
  }, [categories])

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense'),
    [categories],
  )

  // Hitung saldo per dompet (termasuk transfer), total saldo keseluruhan, dan ringkasan bulan berjalan
  const { totalBalance, walletBalances, monthlySummary } = useMemo(() => {
    const balanceByWallet = new Map()
    wallets.forEach((w) => {
      balanceByWallet.set(w.id, Number(w.initial_balance) || 0)
    })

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
        balanceByWallet.set(
          tx.wallet_id,
          (balanceByWallet.get(tx.wallet_id) ?? 0) + amount,
        )
        totalIncomeAll += amount
        if (inCurrentMonth) monthlyIncome += amount
      } else if (tx.type === 'expense') {
        balanceByWallet.set(
          tx.wallet_id,
          (balanceByWallet.get(tx.wallet_id) ?? 0) - amount,
        )
        totalExpenseAll += amount
        if (inCurrentMonth) monthlyExpense += amount
      } else if (tx.type === 'transfer') {
        const { destWalletId } = parseTransferDescription(tx.description)
        balanceByWallet.set(
          tx.wallet_id,
          (balanceByWallet.get(tx.wallet_id) ?? 0) - amount,
        )
        if (destWalletId) {
          balanceByWallet.set(
            destWalletId,
            (balanceByWallet.get(destWalletId) ?? 0) + amount,
          )
        }
      }
    })

    const totalInitial = wallets.reduce(
      (sum, w) => sum + (Number(w.initial_balance) || 0),
      0,
    )

    return {
      totalBalance: totalInitial + totalIncomeAll - totalExpenseAll,
      walletBalances: balanceByWallet,
      monthlySummary: {
        income: monthlyIncome,
        expense: monthlyExpense,
      },
    }
  }, [wallets, transactions, monthRange])

  // Filter daftar transaksi berdasarkan bulan, dompet, dan pencarian
  const uniqueEventTags = useMemo(() => {
    const tagSet = new Set()
    for (const tx of transactions) {
      if (tx.event_tag && tx.event_tag.trim()) {
        tagSet.add(tx.event_tag.trim())
      }
    }
    return Array.from(tagSet).sort()
  }, [transactions])

  const filteredTransactions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    return transactions.filter((tx) => {
      const dateStr = tx.transaction_date || ''
      if (filterMonth && !dateStr.startsWith(filterMonth)) {
        return false
      }

      if (filterEventTag !== 'all') {
        if ((tx.event_tag || '').trim() !== filterEventTag) {
          return false
        }
      }

      const isTransfer = tx.type === 'transfer'
      const transferMeta = isTransfer
        ? parseTransferDescription(tx.description)
        : null

      if (filterWalletId !== 'all') {
        const matchesSource = tx.wallet_id === filterWalletId
        const matchesDest =
          isTransfer && transferMeta?.destWalletId === filterWalletId
        if (!matchesSource && !matchesDest) return false
      }

      if (query) {
        const categoryName = (
          categoryMap.get(tx.category_id)?.name || ''
        ).toLowerCase()
        const walletNameStr = (
          walletMap.get(tx.wallet_id)?.name || ''
        ).toLowerCase()
        const destWalletName = transferMeta?.destWalletId
          ? (walletMap.get(transferMeta.destWalletId)?.name || '').toLowerCase()
          : ''
        const noteStr = (
          isTransfer ? transferMeta?.note || '' : tx.description || ''
        ).toLowerCase()
        const tagStr = (tx.event_tag || '').toLowerCase()

        const matches =
          categoryName.includes(query) ||
          walletNameStr.includes(query) ||
          destWalletName.includes(query) ||
          noteStr.includes(query) ||
          tagStr.includes(query) ||
          (isTransfer && 'transfer'.includes(query))
        if (!matches) return false
      }

      return true
    })
  }, [
    transactions,
    filterMonth,
    filterEventTag,
    filterWalletId,
    searchQuery,
    categoryMap,
    walletMap,
  ])

  const selectableFilteredExpenses = useMemo(
    () => filteredTransactions.filter((tx) => tx.type === 'expense'),
    [filteredTransactions],
  )

  const selectedTransactions = useMemo(
    () => transactions.filter((tx) => selectedTxIds.has(tx.id)),
    [transactions, selectedTxIds],
  )

  const selectedTotalAmount = useMemo(
    () =>
      selectedTransactions.reduce(
        (sum, tx) => sum + (Number(tx.amount) || 0),
        0,
      ),
    [selectedTransactions],
  )

  const toggleSelectMode = () => {
    setIsSelectMode((prev) => {
      if (prev) setSelectedTxIds(new Set())
      return !prev
    })
  }

  const toggleSelectTx = (txId) => {
    setSelectedTxIds((prev) => {
      const next = new Set(prev)
      if (next.has(txId)) {
        next.delete(txId)
      } else {
        next.add(txId)
      }
      return next
    })
  }

  const selectAllFilteredExpenses = () => {
    setSelectedTxIds(new Set(selectableFilteredExpenses.map((tx) => tx.id)))
  }

  const handleConvertFromTagBanner = () => {
    const expenseIds = selectableFilteredExpenses.map((tx) => tx.id)
    if (expenseIds.length === 0) {
      setErrorMessage('Tidak ada transaksi pengeluaran pada tag ini.')
      return
    }
    setSelectedTxIds(new Set(expenseIds))
    setIsSelectMode(true)
    setIsConvertModalOpen(true)
  }

  const handleSaveBulkTag = async (e) => {
    e.preventDefault()
    if (!supabase || selectedTxIds.size === 0 || isSavingBulkTag) return
    setIsSavingBulkTag(true)
    setErrorMessage('')
    try {
      const tagToSave = bulkTagValue.trim() || null
      const { error } = await supabase
        .from('transactions')
        .update({ event_tag: tagToSave })
        .in('id', Array.from(selectedTxIds))
      if (error) throw error
      setIsBulkTagModalOpen(false)
      setBulkTagValue('')
      setIsSelectMode(false)
      setSelectedTxIds(new Set())
      setToastMessage(
        tagToSave
          ? `Tag #${tagToSave} berhasil diterapkan ke ${selectedTxIds.size} transaksi.`
          : `Tag dihapus dari ${selectedTxIds.size} transaksi.`,
      )
      setTimeout(() => setToastMessage(''), 3500)
      await fetchFinanceData()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menyimpan tag massal.')
    } finally {
      setIsSavingBulkTag(false)
    }
  }

  const handleSeedDefaults = async () => {
    if (!supabase || !userId || isSeeding) return
    setIsSeeding(true)
    setErrorMessage('')
    try {
      if (wallets.length === 0) {
        const { error: walletErr } = await supabase.from('wallets').insert(
          DEFAULT_WALLETS.map((w) => ({
            ...w,
            user_id: userId,
            ...getWorkspaceFields(activeWorkspace),
          })),
        )
        if (walletErr) throw walletErr
      }

      if (categories.length === 0) {
        const { error: catErr } = await supabase.from('categories').insert(
          DEFAULT_CATEGORIES.map((c) => ({
            ...c,
            user_id: userId,
          })),
        )
        if (catErr) throw catErr
      }

      await fetchFinanceData()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal membuat dompet & kategori awal.')
    } finally {
      setIsSeeding(false)
    }
  }

  const handleDeleteTransaction = async (txId) => {
    if (!supabase || deletingTxId) return
    setDeletingTxId(txId)
    setErrorMessage('')
    try {
      const { error } = await supabase
        .from('transactions')
        .delete()
        .eq('id', txId)
      if (error) throw error
      setTransactions((prev) => prev.filter((item) => item.id !== txId))
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menghapus transaksi.')
    } finally {
      setDeletingTxId(null)
    }
  }

  const handleExportCsv = () => {
    if (filteredTransactions.length === 0) return
    const rows = filteredTransactions.map((tx) => {
      const isTransfer = tx.type === 'transfer'
      const transferMeta = isTransfer
        ? parseTransferDescription(tx.description)
        : null
      const sourceWallet = walletMap.get(tx.wallet_id)?.name || 'Dompet'
      const destWallet = transferMeta?.destWalletId
        ? walletMap.get(transferMeta.destWalletId)?.name || 'Dompet Tujuan'
        : ''

      return {
        date: tx.transaction_date || '',
        type:
          tx.type === 'income'
            ? 'Pemasukan'
            : isTransfer
              ? 'Transfer'
              : 'Pengeluaran',
        category: isTransfer
          ? 'Transfer Antar Dompet'
          : categoryMap.get(tx.category_id)?.name || '-',
        wallet: isTransfer ? `${sourceWallet} -> ${destWallet}` : sourceWallet,
        amount: Number(tx.amount) || 0,
        note: isTransfer ? transferMeta?.note || '' : tx.description || '',
      }
    })
    const suffix = filterMonth || 'semua'
    exportTransactionsToCsv(rows, `transaksi-my-life-manager-${suffix}.csv`)
  }

  const handleExportPdf = () => {
    const monthKey = filterMonth || getDefaultMonthValue()
    const [y, m] = monthKey.split('-').map(Number)
    const monthLabel =
      y && m
        ? new Date(y, m - 1, 1).toLocaleDateString('id-ID', {
            month: 'long',
            year: 'numeric',
          })
        : monthRange.label

    let totalIncome = 0
    let totalExpense = 0
    const catTotals = new Map()

    filteredTransactions.forEach((tx) => {
      const amt = Number(tx.amount) || 0
      if (tx.type === 'income') {
        totalIncome += amt
      } else if (tx.type === 'expense') {
        totalExpense += amt
        const catName = categoryMap.get(tx.category_id)?.name || 'Lainnya'
        const prev = catTotals.get(catName) || { count: 0, total: 0 }
        catTotals.set(catName, { count: prev.count + 1, total: prev.total + amt })
      }
    })

    const categoryRows = Array.from(catTotals.entries())
      .map(([name, info]) => ({
        name,
        count: info.count,
        total: info.total,
        percentage:
          totalExpense > 0 ? Math.round((info.total / totalExpense) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total)

    const walletsSummary = wallets
      .filter((w) => !w.is_archived)
      .map((w) => ({
        name: w.name,
        balance: walletBalances.get(w.id) ?? (Number(w.initial_balance) || 0),
      }))

    const transactionRows = filteredTransactions.map((tx) => {
      const isTransfer = tx.type === 'transfer'
      const transferMeta = isTransfer
        ? parseTransferDescription(tx.description)
        : null
      const sourceWallet = walletMap.get(tx.wallet_id)?.name || 'Dompet'
      const destWallet = transferMeta?.destWalletId
        ? walletMap.get(transferMeta.destWalletId)?.name || 'Tujuan'
        : ''
      return {
        date: tx.transaction_date || '',
        category: isTransfer
          ? 'Transfer'
          : categoryMap.get(tx.category_id)?.name || '-',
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
      monthLabel,
      totalIncome,
      totalExpense,
      netCashflow: totalIncome - totalExpense,
      walletsSummary,
      categoryRows,
      transactionRows,
    })
  }

  const openAddWalletModal = () => {
    setEditingWallet(null)
    setWalletName('')
    setWalletInitialBalance('0')
    setWalletIcon('wallet')
    setWalletIconManual(false)
    setWalletIconCategory('all')
    setIsWalletModalOpen(true)
  }

  const openEditWalletModal = (wallet) => {
    setEditingWallet(wallet)
    setWalletName(wallet.name || '')
    setWalletInitialBalance(String(wallet.initial_balance ?? 0))
    setWalletIcon(resolveWalletIconKey(wallet.icon, wallet.name))
    setWalletIconManual(Boolean(wallet.icon && wallet.icon !== 'wallet'))
    setWalletIconCategory('all')
    setIsWalletModalOpen(true)
  }

  const handleSaveWallet = async (e) => {
    e.preventDefault()
    if (!supabase || !userId || isSavingWallet) return
    const trimmedName = walletName.trim()
    if (!trimmedName) {
      setErrorMessage('Nama dompet tidak boleh kosong.')
      return
    }

    setIsSavingWallet(true)
    setErrorMessage('')
    try {
      const numericInitial = Number(walletInitialBalance) || 0
      const resolvedIcon = walletIcon || detectWalletIcon(trimmedName)
      if (editingWallet) {
        const { error } = await supabase
          .from('wallets')
          .update({
            name: trimmedName,
            initial_balance: numericInitial,
            icon: resolvedIcon,
          })
          .eq('id', editingWallet.id)
        if (error) throw error
      } else {
        const { error } = await supabase.from('wallets').insert({
          user_id: userId,
          name: trimmedName,
          initial_balance: numericInitial,
          icon: resolvedIcon,
          ...getWorkspaceFields(activeWorkspace),
        })
        if (error) throw error
      }

      setIsWalletModalOpen(false)
      await fetchFinanceData()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menyimpan dompet.')
    } finally {
      setIsSavingWallet(false)
    }
  }

  const handleToggleArchiveWallet = async () => {
    if (!supabase || !editingWallet || isSavingWallet) return
    setIsSavingWallet(true)
    setErrorMessage('')
    try {
      const nextArchived = !editingWallet.is_archived
      const { error } = await supabase
        .from('wallets')
        .update({ is_archived: nextArchived })
        .eq('id', editingWallet.id)
      if (error) throw error
      setIsWalletModalOpen(false)
      setToastMessage(
        nextArchived
          ? `Dompet "${editingWallet.name}" diarsipkan.`
          : `Dompet "${editingWallet.name}" dipulihkan.`,
      )
      setTimeout(() => setToastMessage(''), 3000)
      await fetchFinanceData()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal mengubah status arsip dompet.')
    } finally {
      setIsSavingWallet(false)
    }
  }

  const handleAddCustomCategory = async (e) => {
    e.preventDefault()
    if (!supabase || !userId || isSavingCat) return
    const trimmed = newCatName.trim()
    if (!trimmed) return

    setIsSavingCat(true)
    setErrorMessage('')
    try {
      const { error: customErr } = await supabase
        .from('custom_categories')
        .insert({
          user_id: userId,
          name: trimmed,
          type: newCatType,
          color: newCatColor,
          icon: newCatIcon,
        })
      if (customErr) throw customErr

      // Pastikan juga ada di tabel categories agar kompatibel dengan FK transactions.category_id
      const alreadyExists = categories.some(
        (c) =>
          c.type === newCatType &&
          c.name.toLowerCase() === trimmed.toLowerCase(),
      )
      if (!alreadyExists) {
        await supabase.from('categories').insert({
          user_id: userId,
          name: trimmed,
          type: newCatType,
        })
      }

      setNewCatName('')
      await fetchFinanceData()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menambah kategori kustom.')
    } finally {
      setIsSavingCat(false)
    }
  }

  const handleDeleteCustomCategory = async (cat) => {
    if (!supabase) return
    try {
      const { error } = await supabase
        .from('custom_categories')
        .delete()
        .eq('id', cat.id)
      if (error) throw error
      setCustomCategories((prev) => prev.filter((c) => c.id !== cat.id))
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menghapus kategori kustom.')
    }
  }

  // Quick Presets handlers
  const openAddPresetModal = () => {
    setPresetLabel('')
    setPresetAmount('')
    setPresetWalletId(wallets[0]?.id ?? '')
    setPresetCategoryId(expenseCategories[0]?.id ?? '')
    setIsPresetModalOpen(true)
  }

  const handleAddPreset = (e) => {
    e.preventDefault()
    const trimmed = presetLabel.trim()
    const numeric = Number(presetAmount)
    if (!trimmed || !numeric || numeric <= 0 || !presetWalletId || !presetCategoryId) {
      return
    }
    const newPreset = {
      id: `${Date.now()}`,
      label: trimmed,
      amount: numeric,
      walletId: presetWalletId,
      categoryId: presetCategoryId,
    }
    savePresets([...presets, newPreset].slice(0, 6))
    setIsPresetModalOpen(false)
  }

  const handleDeletePreset = (id) => {
    savePresets(presets.filter((p) => p.id !== id))
  }

  const handleRunPreset = async (preset) => {
    if (!supabase || !userId || runningPresetId) return
    setRunningPresetId(preset.id)
    setErrorMessage('')
    setToastMessage('')
    try {
      const validWallet = walletMap.has(preset.walletId)
        ? preset.walletId
        : wallets[0]?.id
      const validCategory = categoryMap.has(preset.categoryId)
        ? preset.categoryId
        : expenseCategories[0]?.id

      if (!validWallet || !validCategory) {
        throw new Error('Dompet atau kategori preset tidak ditemukan.')
      }

      const { error } = await supabase.from('transactions').insert({
        user_id: userId,
        wallet_id: validWallet,
        category_id: validCategory,
        type: 'expense',
        amount: Number(preset.amount),
        transaction_date: getTodayDateString(),
        description: preset.label,
        ...getWorkspaceFields(activeWorkspace, true),
      })
      if (error) throw error

      setToastMessage(
        `Tercatat: ${preset.label} (${formatRupiah(preset.amount)})`,
      )
      setTimeout(() => setToastMessage(''), 3000)
      await fetchFinanceData()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menjalankan preset transaksi.')
    } finally {
      setRunningPresetId(null)
    }
  }

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-slate-500">
        <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
        <p className="mt-2 text-xs font-medium">Memuat data keuangan...</p>
      </div>
    )
  }

  const needsOnboarding = wallets.length === 0 || categories.length === 0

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

      {/* Onboarding Ringan */}
      {needsOnboarding && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-bold text-slate-900">
                Mulai Cepat Keuangan Anda
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Dompet atau kategori Anda masih kosong. Buat otomatis 3 dompet
                (Cash, Rekening Bank, E-Wallet) dan 7 kategori dasar sekali
                klik.
              </p>
              <button
                id="seed-finance-button"
                type="button"
                onClick={handleSeedDefaults}
                disabled={isSeeding}
                className="mt-3.5 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSeeding ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Menyiapkan data awal...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Buat Dompet &amp; Kategori Awal</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Ringkasan Saldo & Dompet (Berdampingan di Tablet/Laptop) */}
      <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 lg:grid-cols-3">
        {/* Kartu Total Saldo Keseluruhan */}
        <section className="rounded-2xl bg-slate-900 p-5 text-white shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-300">
              Total Saldo Keseluruhan
            </p>
            <button
              id="toggle-privacy-balance"
              type="button"
              onClick={toggleHideBalances}
              aria-label={
                hideBalances ? 'Tampilkan saldo' : 'Sembunyikan saldo'
              }
              title={hideBalances ? 'Tampilkan saldo' : 'Sembunyikan saldo'}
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
            {displayMoney(totalBalance)}
          </p>

          <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-slate-800 pt-3.5">
            <div className="rounded-xl bg-slate-800/70 px-3 py-2.5">
              <div className="flex items-center gap-1.5 text-[11px] text-emerald-300">
                <ArrowDownLeft className="h-3.5 w-3.5" />
                <span>Pemasukan</span>
              </div>
              <p className="mt-1 truncate text-sm font-semibold text-white">
                {displayMoney(monthlySummary.income)}
              </p>
            </div>
            <div className="rounded-xl bg-slate-800/70 px-3 py-2.5">
              <div className="flex items-center gap-1.5 text-[11px] text-rose-300">
                <ArrowUpRight className="h-3.5 w-3.5" />
                <span>Pengeluaran</span>
              </div>
              <p className="mt-1 truncate text-sm font-semibold text-white">
                {displayMoney(monthlySummary.expense)}
              </p>
            </div>
          </div>
          <p className="mt-2.5 text-[11px] text-slate-400">
            Ringkasan arus kas bulan {monthRange.label}
          </p>
        </section>

        {/* Kartu Saldo Per Dompet */}
        <section className="space-y-2.5 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">Dompet Saya</h2>
            <div className="flex items-center gap-1.5">
              <button
                id="manage-categories-button"
                type="button"
                onClick={() => setIsCatModalOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-600 transition hover:bg-slate-200/70"
              >
                <Tags className="h-3.5 w-3.5" />
                <span>Kelola Kategori</span>
              </button>
              <button
                id="add-wallet-button"
                type="button"
                onClick={openAddWalletModal}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-200/70"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Dompet</span>
              </button>
            </div>
          </div>

          {(() => {
            const archivedCount = wallets.filter((w) => w.is_archived).length
            const displayedWallets = showArchivedWallets
              ? wallets
              : wallets.filter((w) => !w.is_archived)

            return (
              <>
                {displayedWallets.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-6 text-center text-xs text-slate-400">
                    Belum ada dompet aktif. Klik tombol di atas untuk
                    menambahkan dompet.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {displayedWallets.map((wallet) => {
                      const currentBalance =
                        walletBalances.get(wallet.id) ??
                        (Number(wallet.initial_balance) || 0)
                      return (
                        <div
                          key={wallet.id}
                          className={`flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs ${
                            wallet.is_archived ? 'opacity-65' : ''
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <WalletIcon
                              icon={wallet.icon}
                              name={wallet.name}
                              size="md"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <p className="truncate text-xs font-medium text-slate-500">
                                  {wallet.name}
                                </p>
                                {wallet.is_archived && (
                                  <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold text-slate-500">
                                    Arsip
                                  </span>
                                )}
                              </div>
                              <p className="truncate text-sm font-bold text-slate-900">
                                {displayMoney(currentBalance)}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => openEditWalletModal(wallet)}
                            aria-label={`Edit dompet ${wallet.name}`}
                            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )
                    })}
                  </div>
                )}

                {archivedCount > 0 && (
                  <label className="inline-flex cursor-pointer items-center gap-2 pt-1 text-xs text-slate-500">
                    <input
                      type="checkbox"
                      checked={showArchivedWallets}
                      onChange={(e) => setShowArchivedWallets(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300"
                    />
                    <span>
                      Tampilkan Dompet Diarsipkan ({archivedCount})
                    </span>
                  </label>
                )}
              </>
            )
          })()}
        </section>
      </div>

      {/* Preset Transaksi Cepat (Quick Presets) */}
      {!needsOnboarding && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-amber-500" />
              <h2 className="text-sm font-bold text-slate-900">
                Preset Transaksi Cepat
              </h2>
            </div>
            {presets.length < 6 && (
              <button
                id="add-preset-button"
                type="button"
                onClick={openAddPresetModal}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Preset</span>
              </button>
            )}
          </div>

          {presets.length === 0 ? (
            <p className="mt-2 text-xs text-slate-400">
              Buat shortcut sekali klik untuk pengeluaran rutin (misal: Bensin,
              Kopi, Parkir).
            </p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {presets.map((preset) => (
                <div
                  key={preset.id}
                  className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => handleRunPreset(preset)}
                    disabled={runningPresetId === preset.id}
                    className="inline-flex items-center gap-1.5 px-3 py-2 font-semibold text-slate-800 transition hover:text-slate-950 disabled:opacity-50"
                  >
                    {runningPresetId === preset.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Zap className="h-3.5 w-3.5 text-amber-500" />
                    )}
                    <span>{preset.label}</span>
                    <span className="font-normal text-slate-500">
                      {formatRupiah(preset.amount)}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeletePreset(preset.id)}
                    aria-label={`Hapus preset ${preset.label}`}
                    className="border-l border-slate-200 px-2 py-2 text-slate-400 transition hover:text-rose-600"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Daftar Transaksi + Pencarian, Filter & Export CSV */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Riwayat Transaksi
            </h2>
            <p className="text-[11px] text-slate-400">
              {filteredTransactions.length} catatan ditampilkan
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              id="export-csv-button"
              type="button"
              onClick={handleExportCsv}
              disabled={filteredTransactions.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
            {!isSelectMode ? (
              <button
                type="button"
                onClick={toggleSelectMode}
                disabled={selectableFilteredExpenses.length === 0}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <CheckSquare className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Pilih</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={selectAllFilteredExpenses}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300"
                >
                  <span>Pilih Semua</span>
                </button>
                <button
                  type="button"
                  onClick={toggleSelectMode}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  <span>Batal</span>
                </button>
              </>
            )}
            <button
              id="export-pdf-button"
              type="button"
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <FileText className="h-3.5 w-3.5 text-rose-500" />
              <span>Export PDF</span>
            </button>
            <button
              id="add-transaction-button"
              type="button"
              onClick={() => setIsTxModalOpen(true)}
              disabled={wallets.length === 0 || categories.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Transaksi</span>
            </button>
          </div>
        </div>

        {/* Bar Pencarian & Filter */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari catatan / kategori / tag..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter Dompet"
            value={filterWalletId}
            onChange={(e) => setFilterWalletId(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-slate-900 focus:outline-none"
          >
            <option value="all">Semua Dompet</option>
            {wallets.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter Tag Acara"
            value={filterEventTag}
            onChange={(e) => setFilterEventTag(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-slate-900 focus:outline-none"
          >
            <option value="all">Semua Tag / Acara</option>
            {uniqueEventTags.map((tag) => (
              <option key={tag} value={tag}>
                #{tag}
              </option>
            ))}
          </select>

          <input
            type="month"
            aria-label="Filter Bulan"
            value={filterMonth}
            onChange={(e) => setFilterMonth(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-slate-900 focus:outline-none"
          />
        </div>

        {/* Banner Ringkasan Tag Acara */}
        {filterEventTag !== 'all' && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-indigo-200/80 bg-indigo-50/70 px-4 py-3 dark:border-indigo-500/30 dark:bg-indigo-500/10">
            <div className="min-w-0 text-xs">
              <p className="font-bold text-indigo-900 dark:text-indigo-200">
                Tag #{filterEventTag} • {filteredTransactions.length} transaksi
              </p>
              <p className="mt-0.5 text-indigo-700 dark:text-indigo-300">
                Total Pengeluaran:{' '}
                <span className="font-bold">
                  {formatRupiah(
                    selectableFilteredExpenses.reduce(
                      (s, t) => s + (Number(t.amount) || 0),
                      0,
                    ),
                  )}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={handleConvertFromTagBanner}
              disabled={selectableFilteredExpenses.length === 0}
              className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
            >
              Jadikan Piutang / Patungan
            </button>
          </div>
        )}

        {filteredTransactions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-8 text-center text-xs text-slate-400">
            Tidak ada transaksi yang cocok dengan filter saat ini.
          </div>
        ) : (
          <div className="space-y-2">
            {filteredTransactions.map((tx) => {
              const isIncome = tx.type === 'income'
              const isTransfer = tx.type === 'transfer'
              const isExpense = tx.type === 'expense'
              const isSelected = selectedTxIds.has(tx.id)
              const transferMeta = isTransfer
                ? parseTransferDescription(tx.description)
                : null
              const category = categoryMap.get(tx.category_id)
              const subCategory = tx.subcategory_id
                ? categoryMap.get(tx.subcategory_id)
                : null
              const wallet = walletMap.get(tx.wallet_id)
              const destWallet = transferMeta?.destWalletId
                ? walletMap.get(transferMeta.destWalletId)
                : null
              const noteText = isTransfer
                ? transferMeta?.note
                : tx.description
              const trimmedNote = (noteText || '').trim()
              const transferLabel = `Transfer: ${wallet?.name || 'Asal'} → ${destWallet?.name || 'Tujuan'}`
              const categoryTitle = category?.name
                ? subCategory?.name
                  ? `${category.name} • ${subCategory.name}`
                  : category.name
                : isIncome
                  ? 'Pemasukan'
                  : 'Pengeluaran'

              const primaryTitle =
                trimmedNote || (isTransfer ? transferLabel : categoryTitle)
              const secondaryBadge = trimmedNote
                ? isTransfer
                  ? transferLabel
                  : categoryTitle
                : ''

              const subItems = Array.isArray(tx.items_json) ? tx.items_json : []
              const hasSubItems = subItems.length > 0
              const isItemsExpanded = expandedItemTxIds.has(tx.id)

              return (
                <div
                  key={tx.id}
                  onClick={() => {
                    if (isSelectMode && isExpense) {
                      toggleSelectTx(tx.id)
                    }
                  }}
                  className={`rounded-2xl border p-3.5 shadow-2xs transition ${
                    isSelectMode && isExpense ? 'cursor-pointer' : ''
                  } ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-50/50 dark:border-indigo-400 dark:bg-indigo-500/10'
                      : 'border-slate-200/80 bg-white dark:border-slate-800/80 dark:bg-slate-900/90'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                    {isSelectMode && isExpense && (
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectTx(tx.id)}
                        onClick={(e) => e.stopPropagation()}
                        aria-label={`Pilih transaksi ${primaryTitle}`}
                        className="mt-2.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-indigo-600"
                      />
                    )}
                    <div
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        isIncome
                          ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400'
                          : isTransfer
                            ? 'bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400'
                            : 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400'
                      }`}
                    >
                      {isIncome ? (
                        <ArrowDownLeft className="h-4 w-4" />
                      ) : isTransfer ? (
                        <ArrowLeftRight className="h-4 w-4" />
                      ) : (
                        <ArrowUpRight className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {primaryTitle}
                      </p>
                      {hasSubItems && (
                        <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {subItems
                            .map((s) => s.name)
                            .filter(Boolean)
                            .join(', ')}
                        </p>
                      )}
                      {(secondaryBadge ||
                        tx.event_tag ||
                        tx.converted_to_debt_id ||
                        hasSubItems) && (
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                          {secondaryBadge && (
                            <span
                              className={`inline-block max-w-full truncate rounded-md px-1.5 py-0.5 text-[11px] font-medium ${
                                isTransfer
                                  ? 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300'
                                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                              }`}
                            >
                              {secondaryBadge}
                            </span>
                          )}
                          {hasSubItems && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                setExpandedItemTxIds((prev) => {
                                  const next = new Set(prev)
                                  if (next.has(tx.id)) next.delete(tx.id)
                                  else next.add(tx.id)
                                  return next
                                })
                              }}
                              className="inline-flex items-center gap-0.5 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-300"
                            >
                              <span>
                                {subItems.length} item{' '}
                                {isItemsExpanded ? '▴' : '▾'}
                              </span>
                            </button>
                          )}
                          {tx.event_tag && (
                            <span className="inline-block rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                              #{tx.event_tag}
                            </span>
                          )}
                          {tx.converted_to_debt_id && (
                            <span className="inline-block rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                              Sudah Ditagihkan
                            </span>
                          )}
                        </div>
                      )}
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-400">
                        <span>{formatShortDate(tx.transaction_date)}</span>
                        {!isTransfer && wallet && (
                          <span className="inline-flex items-center gap-1">
                            <span>•</span>
                            <WalletIcon
                              icon={wallet.icon}
                              name={wallet.name}
                              size="xs"
                            />
                            <span>{wallet.name}</span>
                          </span>
                        )}
                        {activeWorkspace && tx.created_by_name ? (
                          <span>• oleh {tx.created_by_name}</span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {tx.receipt_url && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsReceiptZoomed(false)
                          setPreviewReceiptUrl(tx.receipt_url)
                        }}
                        aria-label="Lihat foto struk"
                        title="Lihat foto struk"
                        className="rounded-lg p-1.5 text-sky-600 transition hover:bg-sky-50"
                      >
                        <Receipt className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <span
                      className={`text-sm font-bold ${
                        isIncome
                          ? 'text-emerald-600'
                          : isTransfer
                            ? 'text-sky-600'
                            : 'text-rose-600'
                      }`}
                    >
                      {isIncome ? '+' : isTransfer ? '' : '-'}
                      {formatRupiah(tx.amount)}
                    </span>
                    {!isSelectMode && (
                      <>
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation()
                            const wName = wallet?.name || 'Dompet'
                            const destWName = destWallet?.name || null
                            const meta =
                              tx.metadata && typeof tx.metadata === 'object'
                                ? tx.metadata
                                : null

                            // 1. Jika memiliki metadata terstruktur Transfer Lintas Ruang
                            if (meta?.is_cross_workspace) {
                              const baseReceipt = {
                                title: meta.title || primaryTitle,
                                type: 'cross_transfer',
                                date: tx.transaction_date,
                                amount: Number(tx.amount) || 0,
                                fromWallet: meta.from_wallet_name || wName,
                                toWallet: meta.to_wallet_name || destWName,
                                toSpaceName: meta.to_workspace_name || null,
                                destBalanceAfter: null,
                                debtBreakdown:
                                  Number(meta.debt_payment_amount) > 0
                                    ? {
                                        regularAmount:
                                          Number(
                                            meta.transfer_regular_amount,
                                          ) || 0,
                                        debtAmount:
                                          Number(meta.debt_payment_amount) || 0,
                                        debtPerson: meta.debt_name || 'Utang',
                                        isDebtPaidOff: Boolean(
                                          meta.debt_is_paid_off,
                                        ),
                                      }
                                    : null,
                              }
                              setSharingReceipt(baseReceipt)

                              // Ambil saldo terkini dompet tujuan (best-effort)
                              if (meta.to_wallet_id && supabase) {
                                try {
                                  const [{ data: wRow }, { data: wTxs }] =
                                    await Promise.all([
                                      supabase
                                        .from('wallets')
                                        .select('initial_balance')
                                        .eq('id', meta.to_wallet_id)
                                        .single(),
                                      supabase
                                        .from('transactions')
                                        .select('type, amount')
                                        .eq('wallet_id', meta.to_wallet_id),
                                    ])
                                  let bal = Number(wRow?.initial_balance) || 0
                                  ;(wTxs || []).forEach((t) => {
                                    const a = Number(t.amount) || 0
                                    if (t.type === 'income') bal += a
                                    else if (
                                      t.type === 'expense' ||
                                      t.type === 'transfer'
                                    )
                                      bal -= a
                                  })
                                  setSharingReceipt((prev) =>
                                    prev
                                      ? { ...prev, destBalanceAfter: bal }
                                      : prev,
                                  )
                                } catch {
                                  // abaikan jika tidak bisa diakses
                                }
                              }
                              return
                            }

                            // 2. Fallback deteksi transaksi Transfer Lintas Ruang lama dari teks deskripsi
                            const rawDesc = String(tx.description || '')
                            const legacyMatch = rawDesc.match(
                              /^Transfer\s+(ke|dari)\s+(Ruang Bersama\s*\([^)]+\)|Ruang Pribadi)\s*-\s*([^•]+)(?:\s*•\s*(.*))?$/i,
                            )
                            if (legacyMatch) {
                              const dir = legacyMatch[1].toLowerCase()
                              const otherSpace = legacyMatch[2].trim()
                              const otherWallet = legacyMatch[3].trim()
                              const restText = (legacyMatch[4] || '').trim()

                              // Parse rincian Setor / Cicil Utang jika ada
                              let debtBreakdown = null
                              let cleanTitle = restText
                              const cicilMatch = restText.match(
                                /(?:Setor\s+Rp\s*([\d.]+)\s*\+\s*)?Cicil Utang\s*\(([^)]+)\)\s*Rp\s*([\d.]+)/i,
                              )
                              if (cicilMatch) {
                                const regAmt = cicilMatch[1]
                                  ? Number(cicilMatch[1].replace(/\D/g, ''))
                                  : 0
                                const debtName = cicilMatch[2].trim()
                                const debtAmt = Number(
                                  cicilMatch[3].replace(/\D/g, ''),
                                )
                                debtBreakdown = {
                                  regularAmount: regAmt,
                                  debtAmount: debtAmt,
                                  debtPerson: debtName,
                                  isDebtPaidOff: false,
                                }
                                cleanTitle = restText
                                  .replace(cicilMatch[0], '')
                                  .replace(/[•\s]+$/g, '')
                                  .trim()
                              }

                              setSharingReceipt({
                                title:
                                  cleanTitle ||
                                  `Transfer ${dir} ${otherWallet}`,
                                type: 'cross_transfer',
                                date: tx.transaction_date,
                                amount: Number(tx.amount) || 0,
                                fromWallet: dir === 'ke' ? wName : otherWallet,
                                toWallet: dir === 'ke' ? otherWallet : wName,
                                toSpaceName: otherSpace,
                                destBalanceAfter: null,
                                debtBreakdown,
                              })
                              return
                            }

                            // 3. Transaksi biasa
                            setSharingReceipt({
                              title: primaryTitle,
                              type: isTransfer
                                ? 'transfer'
                                : isIncome
                                  ? 'income'
                                  : 'expense',
                              date: tx.transaction_date,
                              amount: Number(tx.amount) || 0,
                              fromWallet: wName,
                              toWallet: destWName,
                              toSpaceName: activeWorkspace?.name
                                ? `Ruang Bersama: ${activeWorkspace.name}`
                                : null,
                              categoryName: category?.name || null,
                              items: subItems,
                            })
                          }}
                          aria-label="Bagikan bukti transaksi"
                          title="Bagikan bukti transaksi"
                          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-emerald-50 hover:text-emerald-600 dark:hover:bg-emerald-500/15 dark:hover:text-emerald-400"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setEditingTx(tx)
                            setIsTxModalOpen(true)
                          }}
                          aria-label="Edit transaksi"
                          title="Edit transaksi"
                          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setTxPendingDelete({
                              tx,
                              categoryName:
                                category?.name ||
                                (isTransfer ? 'Transfer' : 'Tanpa Kategori'),
                              walletName: wallet?.name || 'Dompet',
                              noteText,
                            })
                          }}
                          disabled={deletingTxId === tx.id}
                          aria-label="Hapus transaksi"
                          title="Hapus transaksi"
                          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                        >
                          {deletingTxId === tx.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </>
                    )}
                  </div>
                  </div>

                  {hasSubItems && isItemsExpanded && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="mt-3 space-y-1.5 rounded-xl border border-dashed border-slate-200 bg-slate-50/80 px-3 py-2.5 text-xs dark:border-slate-700/80 dark:bg-slate-800/60"
                    >
                      {subItems.map((item, idx) => {
                        const amt = Number(item?.amount) || 0
                        const isDiscount = amt < 0
                        return (
                          <div
                            key={`${tx.id}-item-${idx}`}
                            className="flex items-center justify-between gap-3"
                          >
                            <span className="truncate text-slate-700 dark:text-slate-300">
                              {item?.name || `Item ${idx + 1}`}
                              {item?.qty > 1 ? ` ×${item.qty}` : ''}
                            </span>
                            <span
                              className={`shrink-0 font-semibold ${
                                isDiscount
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {isDiscount
                                ? `-${formatRupiah(Math.abs(amt))}`
                                : formatRupiah(amt)}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* Modal Preview Foto Struk */}
      {previewReceiptUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Preview Foto Struk"
          onClick={() => setPreviewReceiptUrl('')}
        >
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div className="flex items-center gap-2">
                <Receipt className="h-4 w-4 text-slate-600" />
                <h3 className="text-sm font-bold text-slate-900">Foto Struk</h3>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setIsReceiptZoomed((z) => !z)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                  <span>{isReceiptZoomed ? 'Normal' : 'Zoom'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewReceiptUrl('')}
                  aria-label="Tutup preview struk"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="overflow-auto rounded-2xl bg-slate-100 p-2">
              <img
                src={previewReceiptUrl}
                alt="Lampiran struk transaksi"
                onClick={() => setIsReceiptZoomed((z) => !z)}
                className={`mx-auto cursor-zoom-in rounded-xl transition-transform duration-200 ${
                  isReceiptZoomed
                    ? 'w-[160%] max-w-none cursor-zoom-out'
                    : 'max-h-[65vh] w-full object-contain'
                }`}
              />
            </div>
          </div>
        </div>
      )}

      {/* Modal Tambah / Edit Transaksi (termasuk Transfer & Struk) */}
      <TransactionModal
        isOpen={isTxModalOpen}
        onClose={() => {
          setIsTxModalOpen(false)
          setEditingTx(null)
        }}
        userId={userId}
        wallets={wallets}
        categories={categories}
        editingTransaction={editingTx}
        onSaved={(msg) => {
          if (typeof msg === 'string' && msg) {
            setToastMessage(msg)
            setTimeout(() => setToastMessage(''), 3500)
          }
          fetchFinanceData()
        }}
        onBudgetAlert={onBudgetAlert}
        onTransactionCreated={onTransactionCreated}
      />

      {/* Modal Konfirmasi Hapus Transaksi */}
      <ConfirmDeleteModal
        isOpen={Boolean(txPendingDelete)}
        title="Hapus Transaksi?"
        description="Periksa detail transaksi sebelum menghapus."
        details={
          txPendingDelete
            ? [
                {
                  label: 'Jenis',
                  value:
                    txPendingDelete.tx.type === 'income'
                      ? 'Pemasukan'
                      : txPendingDelete.tx.type === 'transfer'
                        ? 'Transfer'
                        : 'Pengeluaran',
                },
                { label: 'Kategori', value: txPendingDelete.categoryName },
                { label: 'Dompet', value: txPendingDelete.walletName },
                {
                  label: 'Nominal',
                  value: formatRupiah(txPendingDelete.tx.amount),
                },
                ...(txPendingDelete.noteText
                  ? [{ label: 'Catatan', value: txPendingDelete.noteText }]
                  : []),
              ]
            : []
        }
        note="Saldo dompet terkait akan otomatis disesuaikan kembali setelah transaksi dihapus."
        confirmLabel="Ya, Hapus Transaksi"
        isDeleting={deletingTxId === txPendingDelete?.tx?.id}
        onCancel={() => setTxPendingDelete(null)}
        onConfirm={async () => {
          if (!txPendingDelete?.tx?.id) return
          const idToDelete = txPendingDelete.tx.id
          await handleDeleteTransaction(idToDelete)
          setTxPendingDelete(null)
        }}
      />

      {/* Modal Tambah / Edit Dompet */}
      {isWalletModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="wallet-modal-title"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3
                id="wallet-modal-title"
                className="text-base font-bold text-slate-900"
              >
                {editingWallet ? 'Edit Dompet' : 'Tambah Dompet Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setIsWalletModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveWallet} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Nama Dompet
                </label>
                <div className="flex items-center gap-2.5">
                  <WalletIcon
                    icon={walletIcon}
                    name={walletName}
                    size="lg"
                  />
                  <input
                    type="text"
                    required
                    value={walletName}
                    onChange={(e) => {
                      const val = e.target.value
                      setWalletName(val)
                      if (!walletIconManual) {
                        setWalletIcon(detectWalletIcon(val))
                      }
                    }}
                    placeholder="Contoh: BCA, GoPay, Cash"
                    className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>

              {/* Pilih Ikon Dompet */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Pilih Ikon Dompet
                </label>
                <div className="mb-2 flex flex-wrap gap-1">
                  {WALLET_ICON_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setWalletIconCategory(cat.id)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                        walletIconCategory === cat.id
                          ? 'bg-slate-900 text-white dark:bg-emerald-600 dark:text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
                <div className="grid max-h-44 grid-cols-4 gap-2 overflow-y-auto rounded-2xl border border-slate-200/80 bg-slate-50/70 p-2 sm:grid-cols-5 dark:border-slate-700/80 dark:bg-slate-800/50">
                  {WALLET_ICON_PRESETS.filter(
                    (p) =>
                      walletIconCategory === 'all' ||
                      p.category === walletIconCategory,
                  ).map((preset) => {
                    const isSelected = walletIcon === preset.key
                    return (
                      <button
                        key={preset.key}
                        type="button"
                        onClick={() => {
                          setWalletIcon(preset.key)
                          setWalletIconManual(true)
                        }}
                        className={`relative flex flex-col items-center gap-1 rounded-xl border p-2 transition ${
                          isSelected
                            ? 'border-emerald-500 bg-emerald-50/80 ring-1 ring-emerald-500 dark:border-emerald-500 dark:bg-emerald-500/15'
                            : 'border-transparent bg-white hover:border-slate-200 dark:bg-slate-900/80 dark:hover:border-slate-700'
                        }`}
                      >
                        {isSelected && (
                          <span className="absolute top-1 right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-emerald-500 text-white">
                            <Check className="h-2.5 w-2.5" strokeWidth={3} />
                          </span>
                        )}
                        <WalletIcon icon={preset.key} size="md" />
                        <span className="w-full truncate text-center text-[10px] font-medium text-slate-700 dark:text-slate-300">
                          {preset.label}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Saldo Awal (Rp)
                </label>
                <CurrencyInput
                  required
                  value={walletInitialBalance}
                  onChange={(val) => setWalletInitialBalance(val)}
                  placeholder="Rp. 0"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <button
                type="submit"
                disabled={isSavingWallet}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
              >
                {isSavingWallet ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <span>
                    {editingWallet ? 'Simpan Perubahan' : 'Tambah Dompet'}
                  </span>
                )}
              </button>

              {editingWallet && (
                <button
                  type="button"
                  onClick={handleToggleArchiveWallet}
                  disabled={isSavingWallet}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-60"
                >
                  {editingWallet.is_archived ? (
                    <>
                      <ArchiveRestore className="h-4 w-4 text-emerald-600" />
                      <span>Pulihkan Dompet</span>
                    </>
                  ) : (
                    <>
                      <Archive className="h-4 w-4 text-amber-600" />
                      <span>Arsipkan Dompet</span>
                    </>
                  )}
                </button>
              )}
            </form>
          </div>
        </div>
      )}

      {/* Modal Kelola Kategori Kustom */}
      {isCatModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cat-modal-title"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Tags className="h-4 w-4 text-slate-600" />
                <h3
                  id="cat-modal-title"
                  className="text-base font-bold text-slate-900"
                >
                  Kelola Kategori Kustom
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsCatModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleAddCustomCategory}
              className="mt-4 space-y-3 border-b border-slate-100 pb-4"
            >
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setNewCatType('expense')}
                  className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                    newCatType === 'expense'
                      ? 'bg-rose-600 text-white'
                      : 'text-slate-600'
                  }`}
                >
                  Pengeluaran
                </button>
                <button
                  type="button"
                  onClick={() => setNewCatType('income')}
                  className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                    newCatType === 'income'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600'
                  }`}
                >
                  Pemasukan
                </button>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCatIcon}
                  onChange={(e) => setNewCatIcon(e.target.value)}
                  maxLength={4}
                  aria-label="Ikon kategori"
                  className="w-14 rounded-xl border border-slate-200 bg-slate-50 px-2 py-2 text-center text-base focus:border-slate-900 focus:outline-none"
                />
                <input
                  type="text"
                  required
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="Nama kategori baru (misal: Hobi, Kopi)"
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                />
                <input
                  type="color"
                  value={newCatColor}
                  onChange={(e) => setNewCatColor(e.target.value)}
                  aria-label="Warna kategori"
                  className="h-10 w-10 cursor-pointer rounded-xl border border-slate-200 bg-transparent p-1"
                />
              </div>

              <button
                type="submit"
                disabled={isSavingCat || !newCatName.trim()}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {isSavingCat ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <>
                    <Plus className="h-3.5 w-3.5" />
                    <span>Tambah Kategori</span>
                  </>
                )}
              </button>
            </form>

            <div className="mt-4 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Kategori Kustom Anda ({customCategories.length})
              </p>
              {customCategories.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">
                  Belum ada kategori kustom.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {customCategories.map((cat) => (
                    <div
                      key={cat.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-sm"
                          style={{
                            backgroundColor: `${cat.color || '#10b981'}20`,
                          }}
                        >
                          {cat.icon || '🏷️'}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-slate-900">
                            {cat.name}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            {cat.type === 'income'
                              ? 'Pemasukan'
                              : 'Pengeluaran'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteCustomCategory(cat)}
                        aria-label={`Hapus kategori ${cat.name}`}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Tambah Preset Transaksi Cepat */}
      {isPresetModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="preset-modal-title"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3
                id="preset-modal-title"
                className="text-base font-bold text-slate-900"
              >
                Buat Preset Cepat
              </h3>
              <button
                type="button"
                onClick={() => setIsPresetModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleAddPreset} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Nama Preset
                </label>
                <input
                  type="text"
                  required
                  value={presetLabel}
                  onChange={(e) => setPresetLabel(e.target.value)}
                  placeholder="Contoh: Bensin, Kopi, Parkir"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Nominal (Rp)
                </label>
                <CurrencyInput
                  required
                  value={presetAmount}
                  onChange={(val) => setPresetAmount(val)}
                  placeholder="Rp. 25.000"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Dompet
                  </label>
                  <select
                    required
                    value={presetWalletId}
                    onChange={(e) => setPresetWalletId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Kategori
                  </label>
                  <select
                    required
                    value={presetCategoryId}
                    onChange={(e) => setPresetCategoryId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                  >
                    {expenseCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <button
                type="submit"
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white transition hover:bg-slate-800"
              >
                Simpan Preset
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Sticky Bottom Action Bar (Mode Pilih Transaksi) */}
      {isSelectMode && selectedTxIds.size > 0 && (
        <div className="fixed right-3 bottom-20 left-3 z-40 mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-indigo-500/30 bg-slate-900/95 px-4 py-3 text-white shadow-2xl backdrop-blur-md md:right-8 md:bottom-6 md:left-68 dark:border-indigo-400/30 dark:bg-slate-800/95">
          <div className="min-w-0 text-xs">
            <p className="font-bold text-white">
              {selectedTxIds.size} dipilih • {formatRupiah(selectedTotalAmount)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setBulkTagValue(
                  filterEventTag !== 'all' ? filterEventTag : '',
                )
                setIsBulkTagModalOpen(true)
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-600 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-100 transition hover:bg-slate-700"
            >
              <Tag className="h-3.5 w-3.5 text-indigo-400" />
              <span>Beri Tag</span>
            </button>
            <button
              type="button"
              onClick={() => setIsConvertModalOpen(true)}
              className="rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 shadow-xs transition hover:bg-emerald-400"
            >
              Jadikan Piutang / Patungan
            </button>
          </div>
        </div>
      )}

      {/* Modal Beri Tag Massal */}
      {isBulkTagModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-t-3xl border border-slate-200 bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Beri Tag Acara ({selectedTxIds.size} transaksi)
              </h3>
              <button
                type="button"
                onClick={() => setIsBulkTagModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveBulkTag} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Nama Tag / Acara (kosongkan untuk menghapus tag)
                </label>
                <input
                  type="text"
                  list="bulk-event-tag-list"
                  value={bulkTagValue}
                  onChange={(e) => setBulkTagValue(e.target.value)}
                  placeholder="Contoh: Bakar-Bakar 2027"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                <datalist id="bulk-event-tag-list">
                  {uniqueEventTags.map((tag) => (
                    <option key={tag} value={tag} />
                  ))}
                </datalist>
              </div>
              <button
                type="submit"
                disabled={isSavingBulkTag}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                {isSavingBulkTag ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <span>Terapkan Tag</span>
                )}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal Konversi ke Piutang / Patungan */}
      <ConvertToDebtModal
        isOpen={isConvertModalOpen}
        onClose={() => setIsConvertModalOpen(false)}
        selectedTransactions={selectedTransactions}
        categoryMap={categoryMap}
        defaultEventTag={filterEventTag !== 'all' ? filterEventTag : ''}
        userId={userId}
        activeWorkspace={activeWorkspace}
        onConverted={async (msg, createdSharedEventId) => {
          setIsSelectMode(false)
          setSelectedTxIds(new Set())
          setToastMessage(msg)
          setTimeout(() => setToastMessage(''), 4000)
          if (createdSharedEventId) {
            setSharingEventId(createdSharedEventId)
          }
          await fetchFinanceData()
        }}
      />

      {/* Modal Bagikan Rincian Acara (WA + Link Publik) */}
      <ShareEventModal
        isOpen={Boolean(sharingEventId)}
        onClose={() => setSharingEventId(null)}
        sharedEventId={sharingEventId}
      />

      {/* Modal Bagikan Bukti Transaksi (WA + Gambar Struk Mini) */}
      <TransactionReceiptModal
        isOpen={Boolean(sharingReceipt)}
        onClose={() => setSharingReceipt(null)}
        receipt={sharingReceipt}
      />
    </div>
  )
}
