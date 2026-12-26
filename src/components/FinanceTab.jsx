import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Edit3,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Wallet,
  X,
} from 'lucide-react'
import {
  formatRupiah,
  formatShortDate,
  getCurrentMonthRange,
  getTodayDateString,
} from '../lib/format'
import { supabase } from '../lib/supabase'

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

export default function FinanceTab({ userId }) {
  const [wallets, setWallets] = useState([])
  const [categories, setCategories] = useState([])
  const [transactions, setTransactions] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [isSeeding, setIsSeeding] = useState(false)

  // Modal tambah transaksi
  const [isTxModalOpen, setIsTxModalOpen] = useState(false)
  const [txType, setTxType] = useState('expense')
  const [txAmount, setTxAmount] = useState('')
  const [txWalletId, setTxWalletId] = useState('')
  const [txCategoryId, setTxCategoryId] = useState('')
  const [txDate, setTxDate] = useState(getTodayDateString())
  const [txDescription, setTxDescription] = useState('')
  const [isSavingTx, setIsSavingTx] = useState(false)
  const [deletingTxId, setDeletingTxId] = useState(null)

  // Modal tambah/edit dompet
  const [isWalletModalOpen, setIsWalletModalOpen] = useState(false)
  const [editingWallet, setEditingWallet] = useState(null)
  const [walletName, setWalletName] = useState('')
  const [walletInitialBalance, setWalletInitialBalance] = useState('0')
  const [isSavingWallet, setIsSavingWallet] = useState(false)

  const monthRange = useMemo(() => getCurrentMonthRange(), [])

  const fetchFinanceData = useCallback(async () => {
    if (!supabase || !userId) return
    setErrorMessage('')
    try {
      const [walletsRes, categoriesRes, txRes] = await Promise.all([
        supabase
          .from('wallets')
          .select('*')
          .order('created_at', { ascending: true }),
        supabase
          .from('categories')
          .select('*')
          .order('created_at', { ascending: true }),
        supabase
          .from('transactions')
          .select('*')
          .order('transaction_date', { ascending: false })
          .order('created_at', { ascending: false }),
      ])

      if (walletsRes.error) throw walletsRes.error
      if (categoriesRes.error) throw categoriesRes.error
      if (txRes.error) throw txRes.error

      setWallets(walletsRes.data ?? [])
      setCategories(categoriesRes.data ?? [])
      setTransactions(txRes.data ?? [])
    } catch (err) {
      setErrorMessage(
        err?.message || 'Gagal memuat data keuangan dari Supabase.',
      )
    } finally {
      setIsLoading(false)
    }
  }, [userId])

  useEffect(() => {
    fetchFinanceData()
  }, [fetchFinanceData])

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

  // Hitung saldo per dompet dan total saldo keseluruhan
  const { totalBalance, walletBalances, monthlyTransactions, monthlySummary } =
    useMemo(() => {
      const balanceByWallet = new Map()
      wallets.forEach((w) => {
        balanceByWallet.set(w.id, Number(w.initial_balance) || 0)
      })

      let totalIncomeAll = 0
      let totalExpenseAll = 0
      let monthlyIncome = 0
      let monthlyExpense = 0
      const currentMonthList = []

      transactions.forEach((tx) => {
        const amount = Number(tx.amount) || 0
        const current = balanceByWallet.get(tx.wallet_id) ?? 0
        if (tx.type === 'income') {
          balanceByWallet.set(tx.wallet_id, current + amount)
          totalIncomeAll += amount
        } else {
          balanceByWallet.set(tx.wallet_id, current - amount)
          totalExpenseAll += amount
        }

        const dateStr = tx.transaction_date || ''
        if (dateStr >= monthRange.start && dateStr <= monthRange.end) {
          currentMonthList.push(tx)
          if (tx.type === 'income') {
            monthlyIncome += amount
          } else {
            monthlyExpense += amount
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
        monthlyTransactions: currentMonthList,
        monthlySummary: {
          income: monthlyIncome,
          expense: monthlyExpense,
        },
      }
    }, [wallets, transactions, monthRange])

  const filteredCategories = useMemo(
    () => categories.filter((c) => c.type === txType),
    [categories, txType],
  )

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

  const openAddTxModal = () => {
    const defaultType = 'expense'
    setTxType(defaultType)
    setTxAmount('')
    setTxWalletId(wallets[0]?.id ?? '')
    const firstCat = categories.find((c) => c.type === defaultType)
    setTxCategoryId(firstCat?.id ?? '')
    setTxDate(getTodayDateString())
    setTxDescription('')
    setIsTxModalOpen(true)
  }

  const handleTxTypeChange = (nextType) => {
    setTxType(nextType)
    const firstCat = categories.find((c) => c.type === nextType)
    setTxCategoryId(firstCat?.id ?? '')
  }

  const handleSaveTransaction = async (e) => {
    e.preventDefault()
    if (!supabase || !userId || isSavingTx) return

    const numericAmount = Number(txAmount)
    if (!numericAmount || numericAmount <= 0) {
      setErrorMessage('Nominal transaksi harus lebih dari 0.')
      return
    }
    if (!txWalletId) {
      setErrorMessage('Pilih dompet terlebih dahulu.')
      return
    }
    if (!txCategoryId) {
      setErrorMessage('Pilih kategori terlebih dahulu.')
      return
    }

    setIsSavingTx(true)
    setErrorMessage('')
    try {
      const { error } = await supabase.from('transactions').insert({
        user_id: userId,
        wallet_id: txWalletId,
        category_id: txCategoryId,
        type: txType,
        amount: numericAmount,
        transaction_date: txDate || getTodayDateString(),
        description: txDescription.trim() || null,
      })

      if (error) throw error
      setIsTxModalOpen(false)
      await fetchFinanceData()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menyimpan transaksi.')
    } finally {
      setIsSavingTx(false)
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

  const openAddWalletModal = () => {
    setEditingWallet(null)
    setWalletName('')
    setWalletInitialBalance('0')
    setIsWalletModalOpen(true)
  }

  const openEditWalletModal = (wallet) => {
    setEditingWallet(wallet)
    setWalletName(wallet.name || '')
    setWalletInitialBalance(String(wallet.initial_balance ?? 0))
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
      if (editingWallet) {
        const { error } = await supabase
          .from('wallets')
          .update({
            name: trimmedName,
            initial_balance: numericInitial,
          })
          .eq('id', editingWallet.id)
        if (error) throw error
      } else {
        const { error } = await supabase.from('wallets').insert({
          user_id: userId,
          name: trimmedName,
          initial_balance: numericInitial,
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
          <p className="text-xs font-medium text-slate-300">
            Total Saldo Keseluruhan
          </p>
          <p className="mt-1 text-2xl font-bold tracking-tight">
            {formatRupiah(totalBalance)}
          </p>

          <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-slate-800 pt-3.5">
            <div className="rounded-xl bg-slate-800/70 px-3 py-2.5">
              <div className="flex items-center gap-1.5 text-[11px] text-emerald-300">
                <ArrowDownLeft className="h-3.5 w-3.5" />
                <span>Pemasukan</span>
              </div>
              <p className="mt-1 truncate text-sm font-semibold text-white">
                {formatRupiah(monthlySummary.income)}
              </p>
            </div>
            <div className="rounded-xl bg-slate-800/70 px-3 py-2.5">
              <div className="flex items-center gap-1.5 text-[11px] text-rose-300">
                <ArrowUpRight className="h-3.5 w-3.5" />
                <span>Pengeluaran</span>
              </div>
              <p className="mt-1 truncate text-sm font-semibold text-white">
                {formatRupiah(monthlySummary.expense)}
              </p>
            </div>
          </div>
          <p className="mt-2.5 text-[11px] text-slate-400">
            Ringkasan arus kas bulan {monthRange.label}
          </p>
        </section>

        {/* Kartu Saldo Per Dompet */}
        <section className="space-y-2.5 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Dompet Saya</h2>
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

          {wallets.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-6 text-center text-xs text-slate-400">
              Belum ada dompet. Klik tombol di atas untuk menambahkan dompet.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {wallets.map((wallet) => {
                const currentBalance =
                  walletBalances.get(wallet.id) ??
                  (Number(wallet.initial_balance) || 0)
                return (
                  <div
                    key={wallet.id}
                    className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                        <Wallet className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-slate-500">
                          {wallet.name}
                        </p>
                        <p className="truncate text-sm font-bold text-slate-900">
                          {formatRupiah(currentBalance)}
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
        </section>
      </div>

      {/* Daftar Transaksi Bulan Berjalan */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Transaksi {monthRange.label}
            </h2>
            <p className="text-[11px] text-slate-400">
              {monthlyTransactions.length} catatan bulan ini
            </p>
          </div>
          <button
            id="add-transaction-button"
            type="button"
            onClick={openAddTxModal}
            disabled={wallets.length === 0 || categories.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Transaksi</span>
          </button>
        </div>

        {monthlyTransactions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-8 text-center text-xs text-slate-400">
            Belum ada transaksi di bulan {monthRange.label}.
          </div>
        ) : (
          <div className="space-y-2">
            {monthlyTransactions.map((tx) => {
              const isIncome = tx.type === 'income'
              const category = categoryMap.get(tx.category_id)
              const wallet = walletMap.get(tx.wallet_id)
              return (
                <div
                  key={tx.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <div
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        isIncome
                          ? 'bg-emerald-50 text-emerald-600'
                          : 'bg-rose-50 text-rose-600'
                      }`}
                    >
                      {isIncome ? (
                        <ArrowDownLeft className="h-4 w-4" />
                      ) : (
                        <ArrowUpRight className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {category?.name || (isIncome ? 'Pemasukan' : 'Pengeluaran')}
                      </p>
                      {tx.description && (
                        <p className="truncate text-xs text-slate-500">
                          {tx.description}
                        </p>
                      )}
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {formatShortDate(tx.transaction_date)} •{' '}
                        {wallet?.name || 'Dompet'}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className={`text-sm font-bold ${
                        isIncome ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {isIncome ? '+' : '-'}
                      {formatRupiah(tx.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteTransaction(tx.id)}
                      disabled={deletingTxId === tx.id}
                      aria-label="Hapus transaksi"
                      className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                    >
                      {deletingTxId === tx.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* Modal Tambah Transaksi */}
      {isTxModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tx-modal-title"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 id="tx-modal-title" className="text-base font-bold text-slate-900">
                Catat Transaksi
              </h3>
              <button
                type="button"
                onClick={() => setIsTxModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTransaction} className="mt-4 space-y-3.5">
              {/* Toggle Tipe */}
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => handleTxTypeChange('expense')}
                  className={`rounded-lg py-2 text-xs font-semibold transition ${
                    txType === 'expense'
                      ? 'bg-rose-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Pengeluaran
                </button>
                <button
                  type="button"
                  onClick={() => handleTxTypeChange('income')}
                  className={`rounded-lg py-2 text-xs font-semibold transition ${
                    txType === 'income'
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Pemasukan
                </button>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Nominal (Rp)
                </label>
                <input
                  type="number"
                  min="1"
                  step="any"
                  required
                  value={txAmount}
                  onChange={(e) => setTxAmount(e.target.value)}
                  placeholder="Contoh: 50000"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Dompet
                  </label>
                  <select
                    required
                    value={txWalletId}
                    onChange={(e) => setTxWalletId(e.target.value)}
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
                    value={txCategoryId}
                    onChange={(e) => setTxCategoryId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                  >
                    {filteredCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Tanggal
                </label>
                <input
                  type="date"
                  required
                  value={txDate}
                  onChange={(e) => setTxDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Catatan (Opsional)
                </label>
                <input
                  type="text"
                  value={txDescription}
                  onChange={(e) => setTxDescription(e.target.value)}
                  placeholder="Contoh: Makan siang nasi padang"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={isSavingTx}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
              >
                {isSavingTx ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <span>Simpan Transaksi</span>
                )}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal Tambah / Edit Dompet */}
      {isWalletModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="wallet-modal-title"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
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
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Nama Dompet
                </label>
                <input
                  type="text"
                  required
                  value={walletName}
                  onChange={(e) => setWalletName(e.target.value)}
                  placeholder="Contoh: BCA, GoPay, Cash"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Saldo Awal (Rp)
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={walletInitialBalance}
                  onChange={(e) => setWalletInitialBalance(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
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
                  <span>{editingWallet ? 'Simpan Perubahan' : 'Tambah Dompet'}</span>
                )}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
