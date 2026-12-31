import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Copy,
  CreditCard,
  Loader2,
  Receipt,
  RefreshCw,
  Users,
  X,
} from 'lucide-react'
import { formatRupiah } from '../lib/format'
import { isSupabaseConfigured, supabase } from '../lib/supabase'

function formatEventDate(isoString) {
  if (!isoString) return ''
  const d = new Date(isoString)
  if (Number.isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(d)
}

export default function PublicSharedEventPage({ token }) {
  const [eventData, setEventData] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [copiedPayment, setCopiedPayment] = useState(false)
  const [previewReceiptUrl, setPreviewReceiptUrl] = useState('')

  const fetchPublicEvent = useCallback(
    async (silent = false) => {
      if (!isSupabaseConfigured || !supabase || !token) {
        setEventData(null)
        setIsLoading(false)
        return
      }
      if (silent) {
        setIsRefreshing(true)
      } else {
        setIsLoading(true)
      }
      try {
        const { data, error } = await supabase.rpc('get_public_shared_event', {
          p_token: token,
        })
        if (error || !data) {
          setEventData(null)
        } else {
          setEventData(data)
        }
      } catch {
        setEventData(null)
      } finally {
        setIsLoading(false)
        setIsRefreshing(false)
      }
    },
    [token],
  )

  useEffect(() => {
    fetchPublicEvent(false)
  }, [fetchPublicEvent])

  const members = useMemo(
    () => (Array.isArray(eventData?.members) ? eventData.members : []),
    [eventData],
  )
  const items = useMemo(
    () => (Array.isArray(eventData?.items_json) ? eventData.items_json : []),
    [eventData],
  )

  const paidCount = useMemo(
    () => members.filter((m) => m.is_paid).length,
    [members],
  )
  const totalCollected = useMemo(
    () => members.reduce((s, m) => s + (Number(m.paid_amount) || 0), 0),
    [members],
  )
  const targetCollect = useMemo(() => {
    const sumMembers = members.reduce(
      (s, m) => s + (Number(m.total_amount) || 0),
      0,
    )
    return sumMembers > 0 ? sumMembers : Number(eventData?.total_amount) || 0
  }, [members, eventData])
  const allPaid = members.length > 0 && paidCount === members.length
  const totalRemaining = allPaid
    ? 0
    : Math.max(0, targetCollect - totalCollected)
  const surplus = Math.max(0, totalCollected - targetCollect)
  const showSurplus = Boolean(eventData?.show_surplus)
  const displayedCollected = showSurplus
    ? totalCollected
    : Math.min(totalCollected, targetCollect)
  const progressPct = allPaid
    ? 100
    : targetCollect > 0
      ? Math.min(100, Math.round((totalCollected / targetCollect) * 100))
      : 0

  const handleCopyPaymentInfo = async () => {
    if (!eventData?.payment_info) return
    try {
      await navigator.clipboard.writeText(eventData.payment_info)
      setCopiedPayment(true)
      setTimeout(() => setCopiedPayment(false), 2000)
    } catch {
      // ignore clipboard errors
    }
  }

  if (isLoading) {
    return (
      <div className="flex min-h-dvh w-full items-center justify-center bg-slate-100 px-6 dark:bg-slate-950">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 shadow-xs">
            <img
              src="/logo.png"
              alt="My Life Manager"
              className="h-9 w-9 rounded-xl object-contain"
            />
          </div>
          <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
            Memuat rincian patungan...
          </p>
        </div>
      </div>
    )
  }

  if (!eventData) {
    return (
      <div className="flex min-h-dvh w-full items-center justify-center bg-slate-100 px-5 dark:bg-slate-950">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            <Receipt className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-base font-bold text-slate-900 dark:text-white">
            Tautan Tidak Tersedia
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Tautan rincian patungan tidak ditemukan atau sudah dinonaktifkan.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-dvh w-full bg-slate-100 px-4 py-6 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto w-full max-w-lg space-y-4">
        {/* Top Brand Bar */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <img
              src="/logo.png"
              alt="My Life Manager"
              className="h-7 w-7 rounded-lg object-contain"
            />
            <span className="text-xs font-bold tracking-tight text-slate-700 dark:text-slate-300">
              My Life Manager • Rincian Patungan
            </span>
          </div>
          <button
            type="button"
            onClick={() => fetchPublicEvent(true)}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
            />
            <span>Refresh</span>
          </button>
        </div>

        {/* Header Acara */}
        <div className="rounded-3xl bg-slate-900 p-5 text-white shadow-lg dark:border dark:border-slate-800">
          <p className="text-[11px] font-semibold tracking-wider text-emerald-400 uppercase">
            Rekap Patungan Acara
          </p>
          <h1 className="mt-1 text-xl font-extrabold tracking-tight">
            {eventData.title}
          </h1>
          {eventData.created_at && (
            <p className="mt-0.5 text-xs text-slate-400">
              {formatEventDate(eventData.created_at)}
            </p>
          )}

          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-white/10 p-3">
              <p className="text-[11px] text-slate-300">Total Pengeluaran</p>
              <p className="mt-0.5 text-base font-bold text-white">
                {formatRupiah(eventData.total_amount)}
              </p>
            </div>
            <div className="rounded-2xl bg-emerald-500/20 p-3">
              <p className="text-[11px] text-emerald-200">
                Jatah ({eventData.people_count} orang)
              </p>
              <p className="mt-0.5 text-base font-extrabold text-emerald-300">
                {formatRupiah(eventData.per_person_amount)}
                <span className="text-[11px] font-medium text-emerald-200">
                  {' '}
                  /org
                </span>
              </p>
            </div>
          </div>
        </div>

        {/* Progress Pembayaran Berbasis Nominal */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs dark:border-slate-800/80 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
              <Users className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>Progress Pembayaran</span>
            </span>
            {totalRemaining <= 0 ? (
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                Lunas 100%
              </span>
            ) : (
              <span className="font-bold text-emerald-600 dark:text-emerald-400">
                {progressPct}% ({paidCount}/{members.length} lunas)
              </span>
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-600 dark:text-slate-300">
              Terkumpul:{' '}
              <strong className="text-emerald-700 dark:text-emerald-400">
                {formatRupiah(displayedCollected)}
              </strong>{' '}
              / {formatRupiah(targetCollect)}
            </span>
            {totalRemaining > 0 ? (
              <span className="font-bold text-rose-600 dark:text-rose-400">
                Kurang {formatRupiah(totalRemaining)}
              </span>
            ) : showSurplus && surplus > 0 ? (
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                Surplus +{formatRupiah(surplus)}
              </span>
            ) : null}
          </div>
          <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Kotak Info Transfer (jika diisi) */}
        {eventData.payment_info && (
          <div className="rounded-2xl border border-sky-200/80 bg-sky-50/70 p-4 dark:border-sky-500/30 dark:bg-sky-500/10">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-900 dark:text-sky-200">
                  <CreditCard className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                  <span>Info Transfer</span>
                </p>
                <p className="mt-1 text-xs leading-relaxed whitespace-pre-wrap text-sky-800 dark:text-sky-100">
                  {eventData.payment_info}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyPaymentInfo}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-sky-600 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-sky-700"
              >
                {copiedPayment ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    <span>Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Salin</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Daftar Anggota & Status Real-Time */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs dark:border-slate-800/80 dark:bg-slate-900">
          <h2 className="text-xs font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">
            Status Pembayaran Anggota
          </h2>
          {members.length === 0 ? (
            <p className="mt-3 text-xs text-slate-400">
              Belum ada daftar anggota.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
              {members.map((m, idx) => {
                const isPaid = Boolean(m.is_paid)
                const paidAmt = Number(m.paid_amount) || 0
                const totalAmt = Number(m.total_amount) || 0
                const isPartial = !isPaid && paidAmt > 0

                return (
                  <div
                    key={`${m.name}-${idx}`}
                    className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {m.name}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {formatRupiah(totalAmt)}
                      </p>
                    </div>

                    {isPaid ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Lunas</span>
                      </span>
                    ) : isPartial ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                        <Clock className="h-3.5 w-3.5" />
                        <span>
                          Cicil ({formatRupiah(paidAmt)} /{' '}
                          {formatRupiah(totalAmt)})
                        </span>
                      </span>
                    ) : (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-600 dark:bg-rose-500/15 dark:text-rose-300">
                        <Circle className="h-3 w-3" />
                        <span>Belum Bayar</span>
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Rincian Belanja (Dikelompokkan per Transaksi / Backward-Compatible Flat) */}
        {items.length > 0 && (
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs dark:border-slate-800/80 dark:bg-slate-900">
            <h2 className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">
              <Receipt className="h-3.5 w-3.5" />
              <span>Rincian Belanja ({items.length})</span>
            </h2>
            <div className="mt-3 space-y-2.5 border-b border-dashed border-slate-200 pb-3 dark:border-slate-700">
              {items.map((item, idx) => {
                const isGrouped =
                  Boolean(item?.title) || Array.isArray(item?.sub_items)
                const label = item?.title || item?.name || `Item ${idx + 1}`
                const amt = Number(item?.amount) || 0
                const isNeg = amt < 0
                const subItems = Array.isArray(item?.sub_items)
                  ? item.sub_items
                  : []

                if (!isGrouped) {
                  return (
                    <div
                      key={`${label}-${idx}`}
                      className="flex items-center justify-between gap-3 text-xs"
                    >
                      <span className="truncate text-slate-700 dark:text-slate-300">
                        {label}
                      </span>
                      <span
                        className={`shrink-0 font-semibold ${
                          isNeg
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {isNeg
                          ? `-${formatRupiah(Math.abs(amt))}`
                          : formatRupiah(amt)}
                      </span>
                    </div>
                  )
                }

                return (
                  <div
                    key={`${item.transaction_id || label}-${idx}`}
                    className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/50"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                          {label}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                          {item.date && (
                            <span className="text-[10px] text-slate-400">
                              {formatEventDate(item.date)}
                            </span>
                          )}
                          {item.receipt_url && (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewReceiptUrl(item.receipt_url)
                              }
                              className="inline-flex items-center gap-1 rounded-md bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 hover:bg-sky-200 dark:bg-sky-500/20 dark:text-sky-300"
                            >
                              <Receipt className="h-2.5 w-2.5" />
                              <span>Lihat Nota</span>
                            </button>
                          )}
                        </div>
                      </div>
                      <span className="shrink-0 text-xs font-extrabold text-slate-900 dark:text-slate-100">
                        {formatRupiah(amt)}
                      </span>
                    </div>

                    {subItems.length > 0 && (
                      <div className="mt-2 space-y-1 border-t border-dashed border-slate-200 pt-2 dark:border-slate-700">
                        {subItems.map((sub, sIdx) => {
                          const sAmt = Number(sub?.amount) || 0
                          const sNeg = sAmt < 0
                          return (
                            <div
                              key={`${idx}-sub-${sIdx}`}
                              className="flex items-center justify-between gap-2 text-[11px]"
                            >
                              <span className="truncate text-slate-600 dark:text-slate-300">
                                • {sub?.name || `Item ${sIdx + 1}`}
                              </span>
                              <span
                                className={`shrink-0 font-semibold ${
                                  sNeg
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-slate-700 dark:text-slate-200'
                                }`}
                              >
                                {sNeg
                                  ? `-${formatRupiah(Math.abs(sAmt))}`
                                  : formatRupiah(sAmt)}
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
            <div className="mt-3 flex items-center justify-between text-sm font-extrabold text-slate-900 dark:text-white">
              <span>Total</span>
              <span>{formatRupiah(eventData.total_amount)}</span>
            </div>
          </div>
        )}

        <p className="pb-4 text-center text-[11px] text-slate-400 dark:text-slate-500">
          Status pembayaran diperbarui otomatis secara real-time.
        </p>
      </div>

      {/* Lightbox Foto Nota */}
      {previewReceiptUrl && (
        <div
          onClick={() => setPreviewReceiptUrl('')}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[90vh] max-w-2xl overflow-auto rounded-2xl bg-slate-900 p-2 shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setPreviewReceiptUrl('')}
              aria-label="Tutup foto nota"
              className="absolute top-3 right-3 z-10 rounded-full bg-slate-900/80 p-2 text-white hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={previewReceiptUrl}
              alt="Foto Nota Belanja"
              className="max-h-[82vh] w-auto rounded-xl object-contain"
            />
          </div>
        </div>
      )}
    </div>
  )
}
