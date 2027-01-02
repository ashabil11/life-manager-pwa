import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Coins,
  Edit3,
  Landmark,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react'
import {
  applyWorkspaceScope,
  getWorkspaceFields,
  useWorkspace,
} from '../context/WorkspaceContext'
import { formatRupiah, parseTransferDescription } from '../lib/format'
import { supabase } from '../lib/supabase'
import CurrencyInput from './CurrencyInput'

const ASSET_CATEGORIES = [
  'Emas',
  'DinarKR',
  'Reksadana',
  'Saham',
  'Dana Darurat',
  'Properti',
  'Lainnya',
]

const GOLD_PRICE_SOURCES = [
  { id: 'antam_buyback', label: 'Buyback Antam (Default)', short: 'Buyback Antam' },
  { id: 'antam_sell', label: 'Harga Jual Antam', short: 'Jual Antam' },
  { id: 'global_spot', label: 'Emas Global (XAU/IDR)', short: 'Emas Global' },
]

const DINAR_DENOMINATIONS = [
  { id: '1/16', label: '1/16 Dinar' },
  { id: '1/8', label: '1/8 Dinar' },
  { id: '1/4', label: '1/4 Dinar' },
  { id: '1/2', label: '1/2 Dinar' },
  { id: '1', label: '1 Dinar (4,25 gr)' },
  { id: '2', label: '2 Dinar' },
  { id: '3', label: '3 Dinar' },
  { id: '4', label: '4 Dinar' },
  { id: '5', label: '5 Dinar' },
  { id: '6', label: '6 Dinar' },
  { id: '7', label: '7 Dinar' },
  { id: '8', label: '8 Dinar' },
  { id: '10', label: '10 Dinar' },
  { id: '20', label: '20 Dinar' },
]

const DINAR_PRICE_SOURCES = [
  { id: 'dinarkr_buyback', label: 'Buyback DinarKR (Default)', short: 'Buyback DinarKR' },
  { id: 'dinarkr_sell', label: 'Harga Beli DinarKR', short: 'Harga Beli DinarKR' },
]

function getPriceSourceShortLabel(sourceId) {
  return (
    DINAR_PRICE_SOURCES.find((s) => s.id === sourceId)?.short ||
    GOLD_PRICE_SOURCES.find((s) => s.id === sourceId)?.short ||
    'Buyback Antam'
  )
}

function formatWibUpdatedAt(isoStr) {
  if (!isoStr) return ''
  const d = new Date(isoStr)
  if (Number.isNaN(d.getTime())) return ''
  const datePart = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
  }).format(d)
  const timePart = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
    .format(d)
    .replace('.', ':')
  return `${datePart}, ${timePart} WIB`
}

function formatPercent(pct) {
  const sign = pct > 0 ? '+' : ''
  return `${sign}${pct.toFixed(1).replace('.', ',')}%`
}

export default function NetWorthSection({ userId, hideBalances = false }) {
  const { activeWorkspace } = useWorkspace()
  const [assets, setAssets] = useState([])
  const [totalCash, setTotalCash] = useState(0)
  const [totalUnpaidDebt, setTotalUnpaidDebt] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [toastMessage, setToastMessage] = useState('')

  // Auto-Update Harga Emas & DinarKR
  const [isRefreshingGold, setIsRefreshingGold] = useState(false)
  const [goldPricesPreview, setGoldPricesPreview] = useState(null)
  const [dinarPricesPreview, setDinarPricesPreview] = useState(null)
  const [isLoadingGoldPreview, setIsLoadingGoldPreview] = useState(false)

  // Modal Tambah / Edit Aset
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingAsset, setEditingAsset] = useState(null)
  const [assetName, setAssetName] = useState('')
  const [assetCategory, setAssetCategory] = useState('Emas')
  const [assetValue, setAssetValue] = useState('')
  const [assetPurchasePrice, setAssetPurchasePrice] = useState('')
  const [assetWeightGrams, setAssetWeightGrams] = useState('')
  const [assetDinarDenom, setAssetDinarDenom] = useState('1')
  const [assetCoinQty, setAssetCoinQty] = useState('1')
  const [assetAutoUpdate, setAssetAutoUpdate] = useState(true)
  const [assetPriceSource, setAssetPriceSource] = useState('antam_buyback')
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

  const fetchGoldPreview = useCallback(async () => {
    if (!supabase) return
    setIsLoadingGoldPreview(true)
    try {
      const { data: sessionData } = await supabase.auth.getSession()
      const token = sessionData?.session?.access_token
      if (!token) return
      const res = await fetch('/api/assets/update-gold-price', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ previewOnly: true }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data?.prices) {
        setGoldPricesPreview(data.prices)
      }
      if (res.ok && data?.dinarPrices) {
        setDinarPricesPreview(data.dinarPrices)
      }
    } catch {
      // Abaikan jika offline
    } finally {
      setIsLoadingGoldPreview(false)
    }
  }, [])

  const handleManualGoldUpdate = async () => {
    if (!supabase || isRefreshingGold) return
    setIsRefreshingGold(true)
    setErrorMessage('')
    setToastMessage('')
    try {
      const { data: sessionData } = await supabase.auth.getSession()
      const token = sessionData?.session?.access_token
      if (!token) throw new Error('Sesi login tidak ditemukan.')

      const res = await fetch('/api/assets/update-gold-price', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({}),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data?.error || 'Gagal memperbarui harga emas & DinarKR.')
      }
      if (data?.prices) {
        setGoldPricesPreview(data.prices)
      }
      if (data?.dinarPrices) {
        setDinarPricesPreview(data.dinarPrices)
      }
      await fetchNetWorthData()
      const sourceNote =
        data.actualSource === 'global_spot_fallback'
          ? ' (fallback Emas Global)'
          : ''
      setToastMessage(
        `Harga Emas & DinarKR diperbarui (${data.updatedCount || 0} aset)${sourceNote}.`,
      )
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal memperbarui harga emas.')
    } finally {
      setIsRefreshingGold(false)
    }
  }

  const totalAssets = useMemo(
    () => assets.reduce((sum, a) => sum + (Number(a.current_value) || 0), 0),
    [assets],
  )
  const netWorth = totalCash + totalAssets - totalUnpaidDebt

  // Ringkasan Portofolio (Total Modal & Profit/Loss dari aset yang memiliki modal)
  const portfolioStats = useMemo(() => {
    let totalPurchase = 0
    let currentOfTracked = 0
    let trackedCount = 0
    for (const a of assets) {
      const purchase = Number(a.purchase_price) || 0
      if (purchase > 0) {
        totalPurchase += purchase
        currentOfTracked += Number(a.current_value) || 0
        trackedCount += 1
      }
    }
    const profit = currentOfTracked - totalPurchase
    const profitPct = totalPurchase > 0 ? (profit / totalPurchase) * 100 : 0
    return { totalPurchase, profit, profitPct, trackedCount }
  }, [assets])

  const latestGoldUpdatedAt = useMemo(() => {
    let latest = null
    for (const a of assets) {
      if (a.price_updated_at) {
        if (!latest || new Date(a.price_updated_at) > new Date(latest)) {
          latest = a.price_updated_at
        }
      }
    }
    return latest
  }, [assets])

  const hasAutoGoldAsset = useMemo(
    () =>
      assets.some(
        (a) =>
          a.auto_update_price &&
          (Number(a.weight_grams) > 0 ||
            a.category === 'DinarKR' ||
            Boolean(a.dinar_denomination)),
      ),
    [assets],
  )

  const openAddModal = () => {
    setEditingAsset(null)
    setAssetName('')
    setAssetCategory('Emas')
    setAssetValue('')
    setAssetPurchasePrice('')
    setAssetWeightGrams('')
    setAssetDinarDenom('1')
    setAssetCoinQty('1')
    setAssetAutoUpdate(true)
    setAssetPriceSource('antam_buyback')
    setAssetNotes('')
    setIsModalOpen(true)
    if (!goldPricesPreview || !dinarPricesPreview) {
      fetchGoldPreview()
    }
  }

  const openEditModal = (asset) => {
    setEditingAsset(asset)
    setAssetName(asset.name || '')
    setAssetCategory(asset.category || 'Lainnya')
    setAssetValue(String(asset.current_value ?? ''))
    setAssetPurchasePrice(
      asset.purchase_price ? String(asset.purchase_price) : '',
    )
    setAssetWeightGrams(asset.weight_grams ? String(asset.weight_grams) : '')
    setAssetDinarDenom(asset.dinar_denomination || '1')
    setAssetCoinQty(asset.coin_quantity ? String(asset.coin_quantity) : '1')
    setAssetAutoUpdate(Boolean(asset.auto_update_price))
    setAssetPriceSource(
      asset.price_source ||
        (asset.category === 'DinarKR' ? 'dinarkr_buyback' : 'antam_buyback'),
    )
    setAssetNotes(asset.notes || '')
    setIsModalOpen(true)
    if (
      (asset.category === 'Emas' || asset.category === 'DinarKR') &&
      (!goldPricesPreview || !dinarPricesPreview)
    ) {
      fetchGoldPreview()
    }
  }

  // Hitung nilai otomatis saat kategori Emas / DinarKR + auto-update aktif
  const activePreviewPricePerGram =
    goldPricesPreview?.[assetPriceSource] ||
    (editingAsset?.last_price_per_gram
      ? Number(editingAsset.last_price_per_gram)
      : 0)

  const activeDinarUnitPrice = (() => {
    const entry = dinarPricesPreview?.[assetDinarDenom]
    if (entry) {
      return assetPriceSource === 'dinarkr_sell' ? entry.sell : entry.buyback
    }
    if (
      editingAsset?.category === 'DinarKR' &&
      (editingAsset.last_unit_price || editingAsset.last_price_per_gram)
    ) {
      return Number(
        editingAsset.last_unit_price || editingAsset.last_price_per_gram,
      )
    }
    return 0
  })()

  const isGoldAutoMode = assetCategory === 'Emas' && assetAutoUpdate
  const isDinarAutoMode = assetCategory === 'DinarKR' && assetAutoUpdate
  const isAutoPriceMode = isGoldAutoMode || isDinarAutoMode

  const computedGoldValue = useMemo(() => {
    if (isGoldAutoMode) {
      const grams = Number(assetWeightGrams) || 0
      if (grams > 0 && activePreviewPricePerGram > 0) {
        return Math.round(grams * activePreviewPricePerGram)
      }
      return null
    }
    if (isDinarAutoMode) {
      const qty = Number(assetCoinQty) || 0
      if (qty > 0 && activeDinarUnitPrice > 0) {
        return Math.round(qty * activeDinarUnitPrice)
      }
      return null
    }
    return null
  }, [
    isGoldAutoMode,
    isDinarAutoMode,
    assetWeightGrams,
    activePreviewPricePerGram,
    assetCoinQty,
    activeDinarUnitPrice,
  ])

  const handleSaveAsset = async (e) => {
    e.preventDefault()
    if (!supabase || !userId || isSaving) return
    const trimmedName = assetName.trim()
    if (!trimmedName) return

    const isGold = assetCategory === 'Emas'
    const isDinar = assetCategory === 'DinarKR'
    const grams = isGold ? Number(assetWeightGrams) || null : null
    const coinQty = isDinar ? Math.max(1, Number(assetCoinQty) || 1) : null
    const finalAutoUpdate =
      (isGold && assetAutoUpdate && Boolean(grams && grams > 0)) ||
      (isDinar && assetAutoUpdate && Boolean(coinQty && coinQty > 0))
    const numVal =
      finalAutoUpdate && computedGoldValue !== null
        ? computedGoldValue
        : Number(assetValue) || 0
    const purchaseVal = Number(assetPurchasePrice) || 0

    setIsSaving(true)
    setErrorMessage('')
    try {
      const payload = {
        name: trimmedName,
        category: assetCategory,
        current_value: numVal,
        purchase_price: purchaseVal,
        weight_grams: grams,
        dinar_denomination: isDinar ? assetDinarDenom : null,
        coin_quantity: coinQty,
        auto_update_price: finalAutoUpdate,
        price_source: isGold || isDinar ? assetPriceSource : null,
        notes: assetNotes.trim() || null,
      }
      if (isGold && finalAutoUpdate && activePreviewPricePerGram > 0) {
        payload.last_price_per_gram = activePreviewPricePerGram
        payload.price_updated_at = new Date().toISOString()
      }
      if (isDinar && finalAutoUpdate && activeDinarUnitPrice > 0) {
        payload.last_unit_price = activeDinarUnitPrice
        payload.last_price_per_gram = activeDinarUnitPrice
        payload.price_updated_at = new Date().toISOString()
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
          className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <span>{errorMessage}</span>
        </div>
      )}

      {toastMessage && (
        <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{toastMessage}</span>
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

        {/* Ringkasan Portofolio Aset (Modal vs Profit/Loss) */}
        {portfolioStats.trackedCount > 0 && (
          <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-slate-800/40 p-3 sm:grid-cols-3">
            <div>
              <p className="text-[10px] text-slate-400">Total Nilai Aset</p>
              <p className="mt-0.5 truncate text-xs font-bold text-white">
                {displayMoney(totalAssets)}
              </p>
            </div>
            <div>
              <p className="text-[10px] text-slate-400">Total Modal</p>
              <p className="mt-0.5 truncate text-xs font-bold text-slate-200">
                {displayMoney(portfolioStats.totalPurchase)}
              </p>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <p className="text-[10px] text-slate-400">
                Keuntungan / Kerugian
              </p>
              <p
                className={`mt-0.5 inline-flex items-center gap-1 text-xs font-bold ${
                  portfolioStats.profit >= 0
                    ? 'text-emerald-300'
                    : 'text-rose-300'
                }`}
              >
                {portfolioStats.profit >= 0 ? (
                  <TrendingUp className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <TrendingDown className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>
                  {portfolioStats.profit >= 0 ? '+' : ''}
                  {displayMoney(portfolioStats.profit)} (
                  {formatPercent(portfolioStats.profitPct)})
                </span>
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Header Daftar Aset + Tombol Update Harga Emas */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Daftar Aset Saya
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {assets.length} aset tercatat
            {latestGoldUpdatedAt
              ? ` • Update terakhir: ${formatWibUpdatedAt(latestGoldUpdatedAt)}`
              : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {hasAutoGoldAsset && (
            <button
              type="button"
              disabled={isRefreshingGold}
              onClick={handleManualGoldUpdate}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 disabled:opacity-60 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isRefreshingGold ? 'animate-spin' : ''}`}
              />
              <span>Update Harga Sekarang</span>
            </button>
          )}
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
      </div>

      {assets.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-10 text-center text-xs text-slate-400 dark:border-slate-800 dark:bg-slate-900/60">
          Belum ada aset tercatat (Emas, DinarKR, Reksadana, Saham, Dana
          Darurat, Properti, dll).
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {assets.map((asset) => {
            const currentVal = Number(asset.current_value) || 0
            const purchaseVal = Number(asset.purchase_price) || 0
            const hasPurchase = purchaseVal > 0
            const profit = currentVal - purchaseVal
            const profitPct = hasPurchase ? (profit / purchaseVal) * 100 : 0
            const isDinarAsset =
              asset.category === 'DinarKR' || Boolean(asset.dinar_denomination)
            const isDinarAuto = isDinarAsset && Boolean(asset.auto_update_price)
            const isGoldAuto =
              !isDinarAsset &&
              Boolean(asset.auto_update_price) &&
              Number(asset.weight_grams) > 0
            const dinarUnitPrice = Number(
              asset.last_unit_price || asset.last_price_per_gram || 0,
            )

            return (
              <div
                key={asset.id}
                className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900/90"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        asset.category === 'Emas' || isDinarAsset
                          ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
                          : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {asset.category === 'Emas' || isDinarAsset ? (
                        <Coins className="h-4 w-4" />
                      ) : (
                        <Landmark className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-block rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {asset.category || 'Lainnya'}
                        </span>
                        {(isGoldAuto || isDinarAuto) && (
                          <span className="inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                            Auto-Update
                          </span>
                        )}
                      </div>
                      <h4 className="mt-1 truncate text-sm font-bold text-slate-900 dark:text-white">
                        {asset.name}
                      </h4>
                      {isGoldAuto && (
                        <p className="mt-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                          {asset.weight_grams} gr
                          {asset.last_price_per_gram
                            ? ` • ${displayMoney(asset.last_price_per_gram)}/gr (${getPriceSourceShortLabel(asset.price_source)})`
                            : ` • ${getPriceSourceShortLabel(asset.price_source)}`}
                        </p>
                      )}
                      {isDinarAsset && (
                        <p className="mt-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                          {asset.coin_quantity || 1} Keping &times;{' '}
                          {asset.dinar_denomination || '1'} Dinar KR
                          {dinarUnitPrice > 0
                            ? ` • ${displayMoney(dinarUnitPrice)}/keping (${getPriceSourceShortLabel(asset.price_source || 'dinarkr_buyback')})`
                            : ''}
                        </p>
                      )}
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
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteAsset(asset.id)}
                      aria-label={`Hapus aset ${asset.name}`}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Nilai & Profit/Loss */}
                <div className="mt-3 flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <p className="text-base font-bold text-slate-900 dark:text-white">
                      {displayMoney(currentVal)}
                    </p>
                    {hasPurchase && (
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="text-slate-500 dark:text-slate-400">
                          Modal: {displayMoney(purchaseVal)}
                        </span>
                        <span
                          className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            profit >= 0
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                              : 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                          }`}
                        >
                          {profit >= 0 ? '+' : ''}
                          {displayMoney(profit)} ({formatPercent(profitPct)})
                        </span>
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setUpdatingAsset(asset)
                      setQuickValue(String(asset.current_value ?? 0))
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>Update Nilai</span>
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Modal Tambah / Edit Aset */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {editingAsset ? 'Edit Aset' : 'Tambah Aset Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveAsset} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Nama Aset
                </label>
                <input
                  type="text"
                  required
                  value={assetName}
                  onChange={(e) => setAssetName(e.target.value)}
                  placeholder="Contoh: Emas Antam 5gr, Bibit RDPU"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Kategori
                  </label>
                  <select
                    value={assetCategory}
                    onChange={(e) => {
                      const nextCat = e.target.value
                      setAssetCategory(nextCat)
                      if (nextCat === 'DinarKR') {
                        setAssetPriceSource('dinarkr_buyback')
                        setAssetAutoUpdate(true)
                        if (!dinarPricesPreview) fetchGoldPreview()
                      } else if (nextCat === 'Emas') {
                        setAssetPriceSource('antam_buyback')
                        if (!goldPricesPreview) fetchGoldPreview()
                      }
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    {ASSET_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Modal / Harga Beli (Rp)
                  </label>
                  <CurrencyInput
                    value={assetPurchasePrice}
                    onChange={(val) => setAssetPurchasePrice(val)}
                    placeholder="Opsional"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>

              {/* Khusus Kategori Emas */}
              {assetCategory === 'Emas' && (
                <div className="space-y-3 rounded-2xl border border-amber-200/80 bg-amber-50/50 p-3 dark:border-amber-500/30 dark:bg-amber-500/10">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                        Berat Emas (gram)
                      </label>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={assetWeightGrams}
                        onChange={(e) => setAssetWeightGrams(e.target.value)}
                        placeholder="Misal: 0.5, 1, 2.5"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                        Acuan Harga
                      </label>
                      <select
                        value={assetPriceSource}
                        onChange={(e) => setAssetPriceSource(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      >
                        {GOLD_PRICE_SOURCES.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <label className="flex cursor-pointer items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800 dark:text-amber-200">
                      Auto-Update Harga Harian
                    </span>
                    <input
                      type="checkbox"
                      checked={assetAutoUpdate}
                      onChange={(e) => setAssetAutoUpdate(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 accent-amber-600"
                    />
                  </label>

                  {assetAutoUpdate && (
                    <div className="rounded-xl bg-white/80 px-3 py-2 text-[11px] text-slate-700 dark:bg-slate-900/70 dark:text-slate-300">
                      {isLoadingGoldPreview ? (
                        <span className="inline-flex items-center gap-1.5">
                          <Loader2 className="h-3 w-3 animate-spin" />
                          Mengambil harga emas terbaru...
                        </span>
                      ) : activePreviewPricePerGram > 0 ? (
                        <div className="flex items-center justify-between gap-2">
                          <span>
                            Harga acuan:{' '}
                            <strong>
                              {formatRupiah(activePreviewPricePerGram)}/gr
                            </strong>
                          </span>
                          {computedGoldValue !== null && (
                            <span className="font-bold text-emerald-700 dark:text-emerald-300">
                              = {formatRupiah(computedGoldValue)}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span>
                          Harga emas akan dihitung otomatis saat update harian.
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Khusus Kategori DinarKR (Khoirur Roziqin) */}
              {assetCategory === 'DinarKR' && (
                <div className="space-y-3 rounded-2xl border border-amber-200/80 bg-amber-50/50 p-3 dark:border-amber-500/30 dark:bg-amber-500/10">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                        Pecahan Koin
                      </label>
                      <select
                        value={assetDinarDenom}
                        onChange={(e) => setAssetDinarDenom(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      >
                        {DINAR_DENOMINATIONS.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                        Jumlah Keping
                      </label>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        required
                        value={assetCoinQty}
                        onChange={(e) => setAssetCoinQty(e.target.value)}
                        placeholder="1"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Acuan Harga DinarKR
                    </label>
                    <select
                      value={
                        assetPriceSource === 'dinarkr_sell'
                          ? 'dinarkr_sell'
                          : 'dinarkr_buyback'
                      }
                      onChange={(e) => setAssetPriceSource(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    >
                      {DINAR_PRICE_SOURCES.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <label className="flex cursor-pointer items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800 dark:text-amber-200">
                      Auto-Update Harga Harian
                    </span>
                    <input
                      type="checkbox"
                      checked={assetAutoUpdate}
                      onChange={(e) => setAssetAutoUpdate(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 accent-amber-600"
                    />
                  </label>

                  {assetAutoUpdate && (
                    <div className="rounded-xl bg-white/80 px-3 py-2 text-[11px] text-slate-700 dark:bg-slate-900/70 dark:text-slate-300">
                      {isLoadingGoldPreview ? (
                        <span className="inline-flex items-center gap-1.5">
                          <Loader2 className="h-3 w-3 animate-spin" />
                          Mengambil harga resmi DinarKR...
                        </span>
                      ) : activeDinarUnitPrice > 0 ? (
                        <div className="flex items-center justify-between gap-2">
                          <span>
                            {assetDinarDenom} Dinar:{' '}
                            <strong>
                              {formatRupiah(activeDinarUnitPrice)}/keping
                            </strong>
                          </span>
                          {computedGoldValue !== null && (
                            <span className="font-bold text-emerald-700 dark:text-emerald-300">
                              = {formatRupiah(computedGoldValue)}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span>
                          Harga DinarKR akan dihitung otomatis saat update
                          harian.
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Nilai Saat Ini (Rp)
                  {isAutoPriceMode && computedGoldValue !== null
                    ? ' (Otomatis)'
                    : ''}
                </label>
                <CurrencyInput
                  required={!isAutoPriceMode || computedGoldValue === null}
                  disabled={isAutoPriceMode && computedGoldValue !== null}
                  value={
                    isAutoPriceMode && computedGoldValue !== null
                      ? String(computedGoldValue)
                      : assetValue
                  }
                  onChange={(val) => setAssetValue(val)}
                  placeholder="Rp. 5.000.000"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none disabled:opacity-70 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Catatan (Opsional)
                </label>
                <input
                  type="text"
                  value={assetNotes}
                  onChange={(e) => setAssetNotes(e.target.value)}
                  placeholder="Contoh: Disimpan di Pegadaian / Bibit"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <button
                type="submit"
                disabled={isSaving}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-emerald-600 dark:hover:bg-emerald-500"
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
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Update Nilai Aset
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {updatingAsset.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUpdatingAsset(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleQuickUpdate} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Nilai Terbaru (Rp)
                </label>
                <CurrencyInput
                  required
                  value={quickValue}
                  onChange={(val) => setQuickValue(val)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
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
