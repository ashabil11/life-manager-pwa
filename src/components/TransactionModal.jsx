import { useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  ArrowLeftRight,
  Camera,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import {
  compressReceiptImage,
  encodeTransferDescription,
  formatRupiah,
  getCurrentMonthRange,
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
  onBudgetAlert,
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
  const [receiptFile, setReceiptFile] = useState(null)
  const [receiptPreview, setReceiptPreview] = useState('')
  const [isScanning, setIsScanning] = useState(false)
  const [scanNotice, setScanNotice] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    if (!isOpen) return
    setErrorMessage('')
    setScanNotice('')
    setIsScanning(false)
    setTxType('expense')
    setTxAmount('')
    setTxDate(getTodayDateString())
    setTxDescription('')
    setReceiptFile(null)
    setReceiptPreview('')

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

  useEffect(() => {
    return () => {
      if (receiptPreview) {
        URL.revokeObjectURL(receiptPreview)
      }
    }
  }, [receiptPreview])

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

  const handleFileChange = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (receiptPreview) URL.revokeObjectURL(receiptPreview)
    setReceiptFile(file)
    setReceiptPreview(URL.createObjectURL(file))
  }

  const clearReceipt = () => {
    if (receiptPreview) URL.revokeObjectURL(receiptPreview)
    setReceiptFile(null)
    setReceiptPreview('')
  }

  const handleScanReceipt = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || isScanning) return

    setErrorMessage('')
    setScanNotice('')
    setIsScanning(true)

    // Langsung pasang foto ke lampiran struk agar otomatis ikut terupload saat Simpan
    if (receiptPreview) URL.revokeObjectURL(receiptPreview)
    setReceiptFile(file)
    setReceiptPreview(URL.createObjectURL(file))

    try {
      const compressedBlob = await compressReceiptImage(file, 1024, 0.75)
      const imageBase64 = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onerror = () => reject(new Error('Gagal mengonversi gambar.'))
        reader.onload = () => resolve(String(reader.result || ''))
        reader.readAsDataURL(compressedBlob)
      })

      const categoryNames = filteredCategories.map((c) => c.name)
      const response = await fetch('/api/scan-receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64,
          mimeType: 'image/jpeg',
          categories: categoryNames,
        }),
      })

      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(
          data?.error || 'Struk gagal dibaca oleh AI. Silakan isi manual.',
        )
      }

      if (data.amount && Number(data.amount) > 0) {
        setTxAmount(String(data.amount))
      }

      if (data.category && filteredCategories.length > 0) {
        const target = data.category.toLowerCase()
        const matched =
          filteredCategories.find((c) => c.name.toLowerCase() === target) ||
          filteredCategories.find(
            (c) =>
              c.name.toLowerCase().includes(target) ||
              target.includes(c.name.toLowerCase()),
          )
        if (matched) {
          setTxCategoryId(matched.id)
        }
      }

      if (data.date) {
        setTxDate(data.date)
      }

      if (data.notes || data.merchant) {
        setTxDescription(data.notes || data.merchant)
      }

      setScanNotice(
        data.amount > 0
          ? 'Struk berhasil dibaca AI! Periksa kembali nominal & kategori sebelum menyimpan.'
          : 'Foto struk terpasang, namun nominal tidak terbaca jelas. Silakan lengkapi manual.',
      )
    } catch (err) {
      setErrorMessage(
        err?.message ||
          'Gagal membaca struk dengan AI. Foto tetap terlampir, silakan isi data secara manual.',
      )
    } finally {
      setIsScanning(false)
    }
  }

  const checkBudgetThreshold = async (categoryId) => {
    try {
      const categoryObj = categories.find((c) => c.id === categoryId)
      if (!categoryObj?.name) return

      const { data: budgetRow, error: budgetErr } = await supabase
        .from('budgets')
        .select('monthly_limit')
        .eq('category', categoryObj.name)
        .maybeSingle()

      if (budgetErr || !budgetRow) return
      const limit = Number(budgetRow.monthly_limit) || 0
      if (limit <= 0) return

      const { start, end } = getCurrentMonthRange()
      const { data: monthTxs, error: txErr } = await supabase
        .from('transactions')
        .select('amount')
        .eq('type', 'expense')
        .eq('category_id', categoryId)
        .gte('transaction_date', start)
        .lte('transaction_date', end)

      if (txErr) return

      const spent = (monthTxs ?? []).reduce(
        (sum, t) => sum + (Number(t.amount) || 0),
        0,
      )
      const pct = Math.round((spent / limit) * 100)

      if (pct >= 80) {
        const warningText =
          pct >= 100
            ? `Peringatan Anggaran: Pengeluaran "${categoryObj.name}" telah mencapai ${pct}% (${formatRupiah(spent)} / ${formatRupiah(limit)}).`
            : `Peringatan Anggaran: Pengeluaran "${categoryObj.name}" sudah mencapai ${pct}% dari batas bulanan (${formatRupiah(spent)} / ${formatRupiah(limit)}).`

        onBudgetAlert?.(warningText)

        if (
          typeof window !== 'undefined' &&
          'Notification' in window &&
          window.Notification.permission === 'granted'
        ) {
          try {
            new window.Notification('Peringatan Anggaran — My Life Manager', {
              body: warningText,
              icon: '/pwa-192x192.png',
            })
          } catch {
            // Abaikan jika browser memblokir Notification constructor (misal di beberapa mobile browser)
          }
        }
      }
    } catch {
      // Jangan gagalkan simpan transaksi bila pengecekan budget gagal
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
      let receiptUrl = null

      if (receiptFile) {
        const compressedBlob = await compressReceiptImage(receiptFile, 1200, 0.7)
        const filePath = `${userId}/${Date.now()}.jpg`
        const { error: uploadErr } = await supabase.storage
          .from('receipts')
          .upload(filePath, compressedBlob, {
            contentType: 'image/jpeg',
            upsert: false,
          })

        if (uploadErr) {
          throw new Error(`Gagal mengunggah struk: ${uploadErr.message}`)
        }

        const { data: publicUrlData } = supabase.storage
          .from('receipts')
          .getPublicUrl(filePath)
        receiptUrl = publicUrlData?.publicUrl || null
      }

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
              receipt_url: receiptUrl,
            }
          : {
              user_id: userId,
              wallet_id: txWalletId,
              category_id: txCategoryId,
              type: txType,
              amount: numericAmount,
              transaction_date: txDate || getTodayDateString(),
              description: txDescription.trim() || null,
              receipt_url: receiptUrl,
            }

      const { error } = await supabase.from('transactions').insert(payload)
      if (error) throw error

      if (txType === 'expense' && txCategoryId) {
        await checkBudgetThreshold(txCategoryId)
      }

      onSaved?.()
      onClose()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menyimpan transaksi.')
    } finally {
      setIsSaving(false)
    }
  }

  if (!isOpen) return null

  const needsSetup =
    wallets.length === 0 || (txType !== 'transfer' && categories.length === 0)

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

            {/* Tombol Scan Struk (AI): Kamera Belakang & Galeri */}
            {txType !== 'transfer' && (
              <div className="space-y-2">
                {isScanning ? (
                  <div className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Membaca struk dengan AI...</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    <label className="col-span-2 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-600 px-3.5 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 active:scale-[0.99] dark:border-emerald-500/40 dark:bg-emerald-600 dark:hover:bg-emerald-500">
                      <Camera className="h-4 w-4" />
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Foto Struk (AI)</span>
                      <input
                        id="scan-receipt-camera-input"
                        type="file"
                        accept="image/*"
                        capture="environment"
                        disabled={isScanning || isSaving}
                        onChange={handleScanReceipt}
                        className="hidden"
                      />
                    </label>

                    <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 active:scale-[0.99] dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800">
                      <ImageIcon className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                      <span>Galeri</span>
                      <input
                        id="scan-receipt-gallery-input"
                        type="file"
                        accept="image/*"
                        disabled={isScanning || isSaving}
                        onChange={handleScanReceipt}
                        className="hidden"
                      />
                    </label>
                  </div>
                )}

                {scanNotice && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-medium text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                    {scanNotice}
                  </div>
                )}
              </div>
            )}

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

            {/* Lampiran Foto Struk */}
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Foto Struk (Opsional)
              </label>
              {receiptPreview ? (
                <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-2">
                  <img
                    src={receiptPreview}
                    alt="Preview struk"
                    className="max-h-40 w-full rounded-lg object-contain"
                  />
                  <button
                    type="button"
                    onClick={clearReceipt}
                    aria-label="Hapus foto struk"
                    className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white shadow-xs hover:bg-rose-700"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Hapus</span>
                  </button>
                </div>
              ) : (
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3.5 py-3 text-xs font-medium text-slate-600 transition hover:border-slate-400 hover:bg-slate-100">
                  <Camera className="h-4 w-4 text-slate-400" />
                  <span>Pilih atau Ambil Foto Struk</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              )}
            </div>

            <button
              type="submit"
              disabled={isSaving || needsSetup}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
            >
              {isSaving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>
                    {receiptFile ? 'Mengunggah & Menyimpan...' : 'Menyimpan...'}
                  </span>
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
