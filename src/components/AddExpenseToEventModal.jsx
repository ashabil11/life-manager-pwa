import { useEffect, useMemo, useState } from 'react'
import { Loader2, Plus, Receipt, X } from 'lucide-react'
import { applyWorkspaceScope } from '../context/WorkspaceContext'
import {
  formatNumberInput,
  formatRupiah,
  formatShortDate,
  terbilangRupiah,
} from '../lib/format'
import {
  appendExpensesToSharedEvent,
  buildGroupedTransactionItems,
} from '../lib/sharedEvents'
import { supabase } from '../lib/supabase'

export default function AddExpenseToEventModal({
  isOpen,
  onClose,
  sharedEventId,
  userId,
  activeWorkspace,
  onAdded,
}) {
  const [mode, setMode] = useState('transactions') // 'transactions' | 'manual'
  const [sharedEvent, setSharedEvent] = useState(null)
  const [availableTxs, setAvailableTxs] = useState([])
  const [categoryMap, setCategoryMap] = useState(() => new Map())
  const [selectedIds, setSelectedIds] = useState(() => new Set())
  const [manualName, setManualName] = useState('')
  const [manualAmount, setManualAmount] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    if (!isOpen || !sharedEventId || !supabase || !userId) return
    let active = true
    setIsLoading(true)
    setErrorMessage('')
    setMode('transactions')
    setSelectedIds(new Set())
    setManualName('')
    setManualAmount('')

    Promise.all([
      supabase
        .from('shared_events')
        .select('*')
        .eq('id', sharedEventId)
        .single(),
      applyWorkspaceScope(
        supabase
          .from('transactions')
          .select(
            'id, description, amount, transaction_date, category_id, event_tag, items_json, receipt_url',
          )
          .eq('type', 'expense')
          .is('converted_to_debt_id', null)
          .order('transaction_date', { ascending: false })
          .limit(40),
        userId,
        activeWorkspace,
      ),
      supabase.from('categories').select('id, name'),
    ])
      .then(([evRes, txRes, catRes]) => {
        if (!active) return
        if (evRes.error) throw evRes.error
        const ev = evRes.data
        setSharedEvent(ev)

        const cMap = new Map()
        for (const c of catRes.data || []) cMap.set(c.id, c)
        setCategoryMap(cMap)

        const titleLower = (ev?.title || '').toLowerCase()
        const txs = [...(txRes.data || [])].sort((a, b) => {
          const aMatch =
            a.event_tag &&
            titleLower.includes(a.event_tag.trim().toLowerCase())
              ? 1
              : 0
          const bMatch =
            b.event_tag &&
            titleLower.includes(b.event_tag.trim().toLowerCase())
              ? 1
              : 0
          return bMatch - aMatch
        })
        setAvailableTxs(txs)
      })
      .catch((err) => {
        if (active) {
          setErrorMessage(
            err?.message || 'Gagal memuat data acara dan transaksi.',
          )
        }
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [isOpen, sharedEventId, userId, activeWorkspace])

  const selectedTxs = useMemo(
    () => availableTxs.filter((t) => selectedIds.has(t.id)),
    [availableTxs, selectedIds],
  )

  const addedAmount = useMemo(() => {
    if (mode === 'manual') return Number(manualAmount) || 0
    return selectedTxs.reduce((sum, t) => sum + (Number(t.amount) || 0), 0)
  }, [mode, manualAmount, selectedTxs])

  if (!isOpen) return null

  const toggleTx = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!supabase || !sharedEvent || isSaving) return

    if (mode === 'transactions' && selectedTxs.length === 0) {
      setErrorMessage('Pilih minimal 1 transaksi pengeluaran terlebih dahulu.')
      return
    }
    if (mode === 'manual' && (!manualName.trim() || addedAmount <= 0)) {
      setErrorMessage('Isi nama item dan nominal lebih dari 0.')
      return
    }

    setIsSaving(true)
    setErrorMessage('')
    try {
      const newItems =
        mode === 'manual'
          ? [
              {
                transaction_id: null,
                title: manualName.trim(),
                date: null,
                amount: Math.round(addedAmount),
                receipt_url: null,
                sub_items: [],
              },
            ]
          : buildGroupedTransactionItems(selectedTxs, categoryMap)
      const sourceTxIds =
        mode === 'transactions' ? selectedTxs.map((t) => t.id) : []

      const { newPerPerson } = await appendExpensesToSharedEvent({
        supabase,
        sharedEvent,
        newItems,
        addedAmount,
        sourceTxIds,
      })

      onAdded?.(
        `Belanja tambahan berhasil dimasukkan ke ${sharedEvent.title}. Jatah baru: ${formatRupiah(newPerPerson)}/orang`,
      )
      onClose()
    } catch (err) {
      setErrorMessage(
        err?.message || 'Gagal menambahkan belanja ke patungan acara.',
      )
    } finally {
      setIsSaving(false)
    }
  }

  const oldTotal = Number(sharedEvent?.total_amount) || 0
  const oldPerPerson = Number(sharedEvent?.per_person_amount) || 0
  const peopleCount = Math.max(1, Number(sharedEvent?.people_count) || 1)
  const nextTotal = oldTotal + addedAmount
  const nextPerPerson = Math.round(nextTotal / peopleCount)
  const diffPerPerson = nextPerPerson - oldPerPerson

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Tambah Belanja ke Patungan
            </h3>
            {sharedEvent && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {sharedEvent.title} • {peopleCount} orang
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {isLoading ? (
          <div className="flex flex-col items-center justify-center gap-2 py-10 text-xs text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
            <span>Memuat daftar transaksi...</span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            {errorMessage && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                {errorMessage}
              </div>
            )}

            {/* Mode Switcher */}
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => {
                  setMode('transactions')
                  setErrorMessage('')
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  mode === 'transactions'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Pilih dari Transaksi
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('manual')
                  setErrorMessage('')
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  mode === 'manual'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Input Item Manual
              </button>
            </div>

            {mode === 'transactions' ? (
              availableTxs.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-400 dark:border-slate-700">
                  Tidak ada transaksi pengeluaran baru yang belum masuk
                  patungan. Gunakan tab <strong>Input Item Manual</strong>.
                </div>
              ) : (
                <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                  {availableTxs.map((tx) => {
                    const isChecked = selectedIds.has(tx.id)
                    const label =
                      (tx.description || '').trim() ||
                      categoryMap.get(tx.category_id)?.name ||
                      'Pengeluaran'
                    const subCount = Array.isArray(tx.items_json)
                      ? tx.items_json.length
                      : 0
                    return (
                      <label
                        key={tx.id}
                        className={`flex cursor-pointer items-center justify-between gap-2.5 rounded-xl border p-2.5 text-xs transition ${
                          isChecked
                            ? 'border-emerald-500 bg-emerald-50/60 dark:border-emerald-400 dark:bg-emerald-500/10'
                            : 'border-slate-200 bg-slate-50/70 dark:border-slate-700 dark:bg-slate-800/60'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleTx(tx.id)}
                            className="h-4 w-4 shrink-0 rounded border-slate-300 accent-emerald-600"
                          />
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-900 dark:text-white">
                              {label}
                            </p>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                              <span>{formatShortDate(tx.transaction_date)}</span>
                              {tx.event_tag && (
                                <span className="rounded bg-indigo-100 px-1.5 py-0.5 font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                                  #{tx.event_tag}
                                </span>
                              )}
                              {subCount > 0 && (
                                <span className="inline-flex items-center gap-0.5 rounded bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                                  <Receipt className="h-2.5 w-2.5" />
                                  {subCount} item
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <span className="shrink-0 font-bold text-rose-600 dark:text-rose-400">
                          {formatRupiah(tx.amount)}
                        </span>
                      </label>
                    )
                  })}
                </div>
              )
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Nama Item Tambahan
                  </label>
                  <input
                    type="text"
                    required
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    placeholder="Contoh: Es batu tambahan / Arang"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Nominal (Rp)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={formatNumberInput(manualAmount)}
                    onChange={(e) =>
                      setManualAmount(e.target.value.replace(/\D/g, ''))
                    }
                    placeholder="Contoh: 25.000"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                  {Number(manualAmount) > 0 && (
                    <p className="mt-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      Terbaca: {terbilangRupiah(Number(manualAmount))}
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Pratinjau Perhitungan Baru */}
            {sharedEvent && addedAmount > 0 && (
              <div className="space-y-1 rounded-2xl border border-emerald-200/80 bg-emerald-50/70 p-3.5 text-xs dark:border-emerald-500/30 dark:bg-emerald-500/10">
                <p className="text-emerald-800 dark:text-emerald-200">
                  Total: {formatRupiah(oldTotal)} + {formatRupiah(addedAmount)}{' '}
                  ={' '}
                  <span className="font-extrabold">
                    {formatRupiah(nextTotal)}
                  </span>
                </p>
                <p className="text-emerald-800 dark:text-emerald-200">
                  Jatah: {formatRupiah(oldPerPerson)}/org →{' '}
                  <span className="font-extrabold text-emerald-700 dark:text-emerald-300">
                    {formatRupiah(nextPerPerson)}/org
                  </span>{' '}
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                    (+{formatRupiah(diffPerPerson)}/org)
                  </span>
                </p>
              </div>
            )}

            <button
              type="submit"
              disabled={isSaving || addedAmount <= 0}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSaving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  <Plus className="h-4 w-4" />
                  <span>Tambahkan Belanja</span>
                </>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
