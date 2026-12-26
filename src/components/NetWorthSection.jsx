import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  Edit3,
  Landmark,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react'
import {
  applyWorkspaceScope,
  getWorkspaceFields,
  useWorkspace,
} from '../context/WorkspaceContext'
import { formatRupiah, parseTransferDescription } from '../lib/format'
import { supabase } from '../lib/supabase'

const ASSET_CATEGORIES = [
  'Emas',
  'Reksadana',
  'Saham',
  'Dana Darurat',
  'Properti',
  'Lainnya',
]

export default function NetWorthSection({ userId, hideBalances = false }) {
  const { activeWorkspace } = useWorkspace()
  const [assets, setAssets] = useState([])
  const [totalCash, setTotalCash] = useState(0)
  const [totalUnpaidDebt, setTotalUnpaidDebt] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')

  // Modal Tambah / Edit Aset
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingAsset, setEditingAsset] = useState(null)
  const [assetName, setAssetName] = useState('')
  const [assetCategory, setAssetCategory] = useState('Emas')
  const [assetValue, setAssetValue] = useState('')
  const [assetNotes, setAssetNotes] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  // Modal Update Nilai Cepat
  const [updatingAsset, setUpdatingAsset] = useState(null)
  const [quickValue, setQuickValue] = useState('')

  const displayMoney = (amount) =>
    hideBalances ? 'Rp •••••••' : formatRupiah(amount)

  const fetchNetWorthData = useCallback(async () => {
    if (!supabase || !userId) return
    setErrorMessage('')
    try {
      const [assetsRes, walletsRes, txRes, debtsRes] = await Promise.all([
        applyWorkspaceScope(
          supabase.from('assets').select('*'),
          userId,
          activeWorkspace,
        ).order('current_value', { ascending: false }),
        applyWorkspaceScope(
          supabase
            .from('wallets')
            .select('id, initial_balance, is_archived'),
          userId,
          activeWorkspace,
        ),
        applyWorkspaceScope(
          supabase
            .from('transactions')
            .select('type, amount, wallet_id, description'),
          userId,
          activeWorkspace,
        ),
        applyWorkspaceScope(
          supabase
            .from('debts')
            .select('amount, type, status')
            .eq('type', 'hutang')
            .neq('status', 'paid'),
          userId,
          activeWorkspace,
        ),
      ])

      if (assetsRes.error) throw assetsRes.error
      if (walletsRes.error) throw walletsRes.error
      if (txRes.error) throw txRes.error
      if (debtsRes.error) throw debtsRes.error

      const walletBal = new Map()
      const activeWalletIds = new Set()
      ;(walletsRes.data ?? []).forEach((w) => {
        walletBal.set(w.id, Number(w.initial_balance) || 0)
        if (!w.is_archived) activeWalletIds.add(w.id)
      })

      ;(txRes.data ?? []).forEach((tx) => {
        const amt = Number(tx.amount) || 0
        if (tx.type === 'income') {
          walletBal.set(tx.wallet_id, (walletBal.get(tx.wallet_id) ?? 0) + amt)
        } else if (tx.type === 'expense') {
          walletBal.set(tx.wallet_id, (walletBal.get(tx.wallet_id) ?? 0) - amt)
        } else if (tx.type === 'transfer') {
          const { destWalletId } = parseTransferDescription(tx.description)
          walletBal.set(tx.wallet_id, (walletBal.get(tx.wallet_id) ?? 0) - amt)
          if (destWalletId) {
            walletBal.set(destWalletId, (walletBal.get(destWalletId) ?? 0) + amt)
          }
        }
      })

      let cashSum = 0
      activeWalletIds.forEach((id) => {
        cashSum += walletBal.get(id) ?? 0
      })

      const debtSum = (debtsRes.data ?? []).reduce(
        (sum, d) => sum + (Number(d.amount) || 0),
        0,
      )

      setAssets(assetsRes.data ?? [])
      setTotalCash(cashSum)
      setTotalUnpaidDebt(debtSum)
    } catch (err) {
      setErrorMessage(
        err?.message || 'Gagal memuat data aset & kekayaan bersih.',
      )
    } finally {
      setIsLoading(false)
    }
  }, [userId, activeWorkspace])

  useEffect(() => {
    fetchNetWorthData()
  }, [fetchNetWorthData])

  const totalAssets = useMemo(
    () => assets.reduce((sum, a) => sum + (Number(a.current_value) || 0), 0),
    [assets],
  )
  const netWorth = totalCash + totalAssets - totalUnpaidDebt

  const openAddModal = () => {
    setEditingAsset(null)
    setAssetName('')
    setAssetCategory('Emas')
    setAssetValue('')
    setAssetNotes('')
    setIsModalOpen(true)
  }

  const openEditModal = (asset) => {
    setEditingAsset(asset)
    setAssetName(asset.name || '')
    setAssetCategory(asset.category || 'Lainnya')
    setAssetValue(String(asset.current_value ?? ''))
    setAssetNotes(asset.notes || '')
    setIsModalOpen(true)
  }

  const handleSaveAsset = async (e) => {
    e.preventDefault()
    if (!supabase || !userId || isSaving) return
    const trimmedName = assetName.trim()
    const numVal = Number(assetValue) || 0
    if (!trimmedName) return

    setIsSaving(true)
    setErrorMessage('')
    try {
      const payload = {
        name: trimmedName,
        category: assetCategory,
        current_value: numVal,
        notes: assetNotes.trim() || null,
      }
      if (editingAsset) {
        const { error } = await supabase
          .from('assets')
          .update(payload)
          .eq('id', editingAsset.id)
        if (error) throw error
      } else {
        const { error } = await supabase
          .from('assets')
          .insert({
            ...payload,
            user_id: userId,
            ...getWorkspaceFields(activeWorkspace),
          })
        if (error) throw error
      }
      setIsModalOpen(false)
      await fetchNetWorthData()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menyimpan aset.')
    } finally {
      setIsSaving(false)
    }
  }

  const handleQuickUpdate = async (e) => {
    e.preventDefault()
    if (!supabase || !updatingAsset || isSaving) return
    setIsSaving(true)
    setErrorMessage('')
    try {
      const { error } = await supabase
        .from('assets')
        .update({ current_value: Number(quickValue) || 0 })
        .eq('id', updatingAsset.id)
      if (error) throw error
      setUpdatingAsset(null)
      await fetchNetWorthData()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal memperbarui nilai aset.')
    } finally {
      setIsSaving(false)
    }
  }

  const handleDeleteAsset = async (id) => {
    if (!supabase) return
    try {
      const { error } = await supabase.from('assets').delete().eq('id', id)
      if (error) throw error
      setAssets((prev) => prev.filter((a) => a.id !== id))
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menghapus aset.')
    }
  }

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
        <p className="mt-2 text-xs">Memuat data aset &amp; kekayaan bersih...</p>
      </div>
    )
  }

  return (
    <section className="space-y-4">
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Kartu Ringkasan Kekayaan Bersih (Net Worth) */}
      <div className="rounded-2xl bg-slate-900 p-5 text-white shadow-sm">
        <p className="text-xs font-medium text-slate-300">
          Kekayaan Bersih (Net Worth)
        </p>
        <p
          className={`mt-1 text-2xl font-bold tracking-tight ${
            netWorth < 0 ? 'text-rose-300' : 'text-emerald-300'
          }`}
        >
          {displayMoney(netWorth)}
        </p>

        <div className="mt-4 grid grid-cols-1 gap-2 border-t border-slate-800 pt-3.5 sm:grid-cols-3">
          <div className="rounded-xl bg-slate-800/70 px-3 py-2.5">
            <p className="text-[11px] text-slate-400">Kas / Dompet Aktif</p>
            <p className="mt-0.5 truncate text-sm font-semibold text-white">
              {displayMoney(totalCash)}
            </p>
          </div>
          <div className="rounded-xl bg-slate-800/70 px-3 py-2.5">
            <p className="text-[11px] text-emerald-300">+ Total Aset</p>
            <p className="mt-0.5 truncate text-sm font-semibold text-white">
              {displayMoney(totalAssets)}
            </p>
          </div>
          <div className="rounded-xl bg-slate-800/70 px-3 py-2.5">
            <p className="text-[11px] text-rose-300">&minus; Total Utang</p>
            <p className="mt-0.5 truncate text-sm font-semibold text-white">
              {displayMoney(totalUnpaidDebt)}
            </p>
          </div>
        </div>
      </div>

      {/* Daftar Aset */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Daftar Aset Saya</h3>
          <p className="text-[11px] text-slate-400">
            {assets.length} aset tercatat
          </p>
        </div>
        <button
          id="add-asset-button"
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Aset</span>
        </button>
      </div>

      {assets.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-10 text-center text-xs text-slate-400">
          Belum ada aset tercatat (Emas, Reksadana, Saham, Dana Darurat,
          Properti, dll).
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {assets.map((asset) => (
            <div
              key={asset.id}
              className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-start gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                    <Landmark className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="inline-block rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                      {asset.category || 'Lainnya'}
                    </span>
                    <h4 className="mt-1 truncate text-sm font-bold text-slate-900">
                      {asset.name}
                    </h4>
                    {asset.notes && (
                      <p className="truncate text-xs text-slate-400">
                        {asset.notes}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEditModal(asset)}
                    aria-label={`Edit aset ${asset.name}`}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteAsset(asset.id)}
                    aria-label={`Hapus aset ${asset.name}`}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between gap-2">
                <p className="text-base font-bold text-slate-900">
                  {displayMoney(asset.current_value)}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setUpdatingAsset(asset)
                    setQuickValue(String(asset.current_value ?? 0))
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>Update Nilai</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal Tambah / Edit Aset */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {editingAsset ? 'Edit Aset' : 'Tambah Aset Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveAsset} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Nama Aset
                </label>
                <input
                  type="text"
                  required
                  value={assetName}
                  onChange={(e) => setAssetName(e.target.value)}
                  placeholder="Contoh: Emas Antam 5gr, Bibit RDPU"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Kategori
                  </label>
                  <select
                    value={assetCategory}
                    onChange={(e) => setAssetCategory(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-900 focus:border-slate-900 focus:outline-none"
                  >
                    {ASSET_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Nilai Saat Ini (Rp)
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={assetValue}
                    onChange={(e) => setAssetValue(e.target.value)}
                    placeholder="5000000"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Catatan (Opsional)
                </label>
                <input
                  type="text"
                  value={assetNotes}
                  onChange={(e) => setAssetNotes(e.target.value)}
                  placeholder="Contoh: Disimpan di Pegadaian / Bibit"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={isSaving}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {isSaving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <span>Simpan Aset</span>
                )}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal Update Nilai Cepat */}
      {updatingAsset && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Update Nilai Aset
                </h3>
                <p className="text-xs text-slate-500">{updatingAsset.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setUpdatingAsset(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleQuickUpdate} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Nilai Terbaru (Rp)
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  value={quickValue}
                  onChange={(e) => setQuickValue(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={isSaving}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
              >
                {isSaving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <span>Simpan Nilai Baru</span>
                )}
              </button>
            </form>
          </div>
        </div>
      )}
    </section>
  )
}
