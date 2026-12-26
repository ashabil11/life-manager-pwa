import { useEffect, useMemo, useState } from 'react'
import { AlertCircle, ArrowLeftRight, Loader2, X } from 'lucide-react'
import {
  encodeTransferDescription,
  getTodayDateString,
} from '../lib/format'
import { supabase } from '../lib/supabase'

export default function TransactionModal({
  isOpen,
  onClose,
  userId,
  wallets: externalWallets,
  categories: externalCategories,
  onSaved,
}) {
  const [wallets, setWallets] = useState(externalWallets || [])
  const [categories, setCategories] = useState(externalCategories || [])
  const [isLoadingMeta, setIsLoadingMeta] = useState(false)

  const [txType, setTxType] = useState('expense')
  const [txAmount, setTxAmount] = useState('')
  const [txWalletId, setTxWalletId] = useState('')
  const [txDestWalletId, setTxDestWalletId] = useState('')
  const [txCategoryId, setTxCategoryId] = useState('')
  const [txDate, setTxDate] = useState(getTodayDateString())
  const [txDescription, setTxDescription] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    if (!isOpen) return
    setErrorMessage('')
    setTxType('expense')
    setTxAmount('')
    setTxDate(getTodayDateString())
    setTxDescription('')

    const initializeChoices = (wList, cList) => {
      setWallets(wList)
      setCategories(cList)
      setTxWalletId(wList[0]?.id ?? '')
      setTxDestWalletId(wList[1]?.id ?? wList[0]?.id ?? '')
      const firstExpense = cList.find((c) => c.type === 'expense')
      setTxCategoryId(firstExpense?.id ?? '')
    }

    if (externalWallets && externalCategories) {
      initializeChoices(externalWallets, externalCategories)
      return
    }

    if (!supabase || !userId) return
    let active = true
    setIsLoadingMeta(true)
    Promise.all([
      supabase
        .from('wallets')
        .select('id, name')
        .order('created_at', { ascending: true }),
      supabase
        .from('categories')
        .select('id, name, type')
        .order('created_at', { ascending: true }),
    ])
      .then(([wRes, cRes]) => {
        if (!active) return
        if (wRes.error) throw wRes.error
        if (cRes.error) throw cRes.error
        initializeChoices(wRes.data ?? [], cRes.data ?? [])
      })
      .catch((err) => {
        if (active) {
          setErrorMessage(
            err?.message || 'Gagal memuat daftar dompet & kategori.',
          )
        }
      })
      .finally(() => {
        if (active) setIsLoadingMeta(false)
      })

    return () => {
      active = false
    }
  }, [isOpen, userId, externalWallets, externalCategories])

  const filteredCategories = useMemo(
    () => categories.filter((c) => c.type === txType),
    [categories, txType],
  )

  const handleTypeChange = (nextType) => {
    setTxType(nextType)
    setErrorMessage('')
    if (nextType === 'expense' || nextType === 'income') {
      const firstCat = categories.find((c) => c.type === nextType)
      setTxCategoryId(firstCat?.id ?? '')
    } else if (nextType === 'transfer') {
      if (!txDestWalletId || txDestWalletId === txWalletId) {
        const other = wallets.find((w) => w.id !== txWalletId)
        setTxDestWalletId(other?.id ?? '')
      }
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!supabase || !userId || isSaving) return
    setErrorMessage('')

    const numericAmount = Number(txAmount)
    if (!numericAmount || numericAmount <= 0) {
      setErrorMessage('Nominal transaksi harus lebih dari 0.')
      return
    }
    if (!txWalletId) {
      setErrorMessage('Pilih dompet terlebih dahulu.')
      return
    }

    if (txType === 'transfer') {
      if (wallets.length < 2) {
        setErrorMessage(
          'Minimal dibutuhkan 2 dompet untuk melakukan transfer antar dompet.',
        )
        return
      }
      if (!txDestWalletId || txDestWalletId === txWalletId) {
        setErrorMessage('Dompet tujuan harus berbeda dari dompet asal.')
        return
      }
    } else if (!txCategoryId) {
      setErrorMessage('Pilih kategori terlebih dahulu.')
      return
    }

    setIsSaving(true)
    try {
      const payload =
        txType === 'transfer'
          ? {
              user_id: userId,
              wallet_id: txWalletId,
              category_id: null,
              type: 'transfer',
              amount: numericAmount,
              transaction_date: txDate || getTodayDateString(),
              description: encodeTransferDescription(
                txDestWalletId,
                txDescription,
              ),
            }
          : {
              user_id: userId,
              wallet_id: txWalletId,
              category_id: txCategoryId,
              type: txType,
              amount: numericAmount,
              transaction_date: txDate || getTodayDateString(),
              description: txDescription.trim() || null,
            }

      const { error } = await supabase.from('transactions').insert(payload)
      if (error) throw error

      onSaved?.()
      onClose()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menyimpan transaksi.')
    } finally {
      setIsSaving(false)
    }
  }

  if (!isOpen) return null

  const needsSetup = wallets.length === 0 || (txType !== 'transfer' && categories.length === 0)

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="global-tx-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3
            id="global-tx-modal-title"
            className="text-base font-bold text-slate-900"
          >
            Catat Transaksi
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal transaksi"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {isLoadingMeta ? (
          <div className="flex flex-col items-center justify-center py-10 text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
            <p className="mt-2 text-xs">Menyiapkan form...</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{errorMessage}</span>
              </div>
            )}

            {needsSetup && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                Belum ada dompet atau kategori. Silakan buka tab Keuangan dan
                klik &quot;Buat Dompet &amp; Kategori Awal&quot; terlebih dahulu.
              </div>
            )}

            {/* Toggle 3 Tipe: Pengeluaran / Pemasukan / Transfer */}
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => handleTypeChange('expense')}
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
                onClick={() => handleTypeChange('income')}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  txType === 'income'
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Pemasukan
              </button>
              <button
                type="button"
                onClick={() => handleTypeChange('transfer')}
                className={`inline-flex items-center justify-center gap-1 rounded-lg py-2 text-xs font-semibold transition ${
                  txType === 'transfer'
                    ? 'bg-sky-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ArrowLeftRight className="h-3 w-3" />
                <span>Transfer</span>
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

            {txType === 'transfer' ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Dompet Asal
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
                    Dompet Tujuan
                  </label>
                  <select
                    required
                    value={txDestWalletId}
                    onChange={(e) => setTxDestWalletId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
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
            )}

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
                placeholder={
                  txType === 'transfer'
                    ? 'Contoh: Tarik tunai ATM / Top up e-wallet'
                    : 'Contoh: Makan siang nasi padang'
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={isSaving || needsSetup}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
            >
              {isSaving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Menyimpan...</span>
                </>
              ) : (
                <span>
                  {txType === 'transfer'
                    ? 'Simpan Transfer'
                    : 'Simpan Transaksi'}
                </span>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
