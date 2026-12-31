import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Check,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  MessageCircle,
  RefreshCw,
  Save,
  Share2,
  X,
} from 'lucide-react'
import { formatRupiah } from '../lib/format'
import { buildGroupedTransactionItems } from '../lib/sharedEvents'
import { supabase } from '../lib/supabase'

function formatRupiahPlain(value) {
  const num = Math.round(Number(value) || 0)
  if (num < 0) return `-Rp ${Math.abs(num).toLocaleString('id-ID')}`
  return `Rp ${num.toLocaleString('id-ID')}`
}

export default function ShareEventModal({ isOpen, onClose, sharedEventId }) {
  const [eventData, setEventData] = useState(null)
  const [members, setMembers] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [paymentInfoInput, setPaymentInfoInput] = useState('')
  const [isSavingPaymentInfo, setIsSavingPaymentInfo] = useState(false)
  const [isTogglingPublic, setIsTogglingPublic] = useState(false)
  const [isResyncing, setIsResyncing] = useState(false)
  const [copiedLink, setCopiedLink] = useState(false)
  const [copiedWa, setCopiedWa] = useState(false)
  const [savedNotice, setSavedNotice] = useState('')

  const fetchEventDetails = useCallback(async () => {
    if (!supabase || !sharedEventId) return
    setIsLoading(true)
    setErrorMessage('')
    try {
      const [eventRes, membersRes] = await Promise.all([
        supabase
          .from('shared_events')
          .select('*')
          .eq('id', sharedEventId)
          .single(),
        supabase
          .from('debts')
          .select('id, person_name, amount, paid_amount, status')
          .eq('shared_event_id', sharedEventId)
          .order('created_at', { ascending: true }),
      ])
      if (eventRes.error) throw eventRes.error
      setEventData(eventRes.data)
      setPaymentInfoInput(eventRes.data?.payment_info || '')
      setMembers(membersRes.data || [])
    } catch (err) {
      setErrorMessage(
        err?.message || 'Gagal memuat detail acara patungan untuk dibagikan.',
      )
    } finally {
      setIsLoading(false)
    }
  }, [sharedEventId])

  useEffect(() => {
    if (!isOpen || !sharedEventId) return
    setCopiedLink(false)
    setCopiedWa(false)
    setSavedNotice('')
    fetchEventDetails()
  }, [isOpen, sharedEventId, fetchEventDetails])

  const publicUrl = useMemo(() => {
    if (!eventData?.share_token || typeof window === 'undefined') return ''
    return `${window.location.origin}/patungan/${eventData.share_token}`
  }, [eventData])

  const waText = useMemo(() => {
    if (!eventData) return ''
    const totalCollected = members.reduce(
      (s, m) => s + (Number(m.paid_amount) || 0),
      0,
    )
    const sumMembers = members.reduce(
      (s, m) => s + (Number(m.amount) || 0),
      0,
    )
    const targetCollect =
      sumMembers > 0 ? sumMembers : Number(eventData.total_amount) || 0
    const allPaid =
      members.length > 0 && members.every((m) => m.status === 'paid')
    const totalRemaining = allPaid
      ? 0
      : Math.max(0, targetCollect - totalCollected)
    const surplus = Math.max(0, totalCollected - targetCollect)
    const showSurplus = Boolean(eventData.show_surplus)

    const summaryStatusLine =
      totalRemaining > 0
        ? `Terkumpul: ${formatRupiahPlain(totalCollected)} | Kurang: ${formatRupiahPlain(totalRemaining)}`
        : showSurplus && surplus > 0
          ? `Terkumpul: ${formatRupiahPlain(totalCollected)} (Surplus +${formatRupiahPlain(surplus)})`
          : `Terkumpul: ${formatRupiahPlain(Math.min(totalCollected, targetCollect))} (Lunas 100% ✅)`

    const lines = [
      `*REKAP PATUNGAN: ${eventData.title}*`,
      `Total Belanja: ${formatRupiahPlain(eventData.total_amount)}`,
      `Dibagi ${eventData.people_count} orang: *${formatRupiahPlain(eventData.per_person_amount)}/orang*`,
      summaryStatusLine,
    ]

    const items = Array.isArray(eventData.items_json)
      ? eventData.items_json
      : []
    if (items.length > 0) {
      lines.push('', '*Rincian Belanja:*')
      items.forEach((item) => {
        const label = item?.title || item?.name || 'Item'
        lines.push(`- *${label}*: ${formatRupiahPlain(item.amount)}`)
        if (Array.isArray(item?.sub_items) && item.sub_items.length > 0) {
          item.sub_items.forEach((sub) => {
            lines.push(`  • ${sub.name}: ${formatRupiahPlain(sub.amount)}`)
          })
        }
      })
    }

    if (members.length > 0) {
      lines.push('', '*Status Pembayaran:*')
      members.forEach((m) => {
        const isPaid = m.status === 'paid'
        const paidAmt = Number(m.paid_amount) || 0
        if (isPaid) {
          lines.push(`✅ ${m.person_name} (Lunas)`)
        } else if (paidAmt > 0) {
          lines.push(
            `⏳ ${m.person_name} (${formatRupiahPlain(paidAmt)} / ${formatRupiahPlain(m.amount)})`,
          )
        } else {
          lines.push(`⏳ ${m.person_name} (Belum)`)
        }
      })
    }

    const cleanPayInfo = paymentInfoInput.trim()
    if (cleanPayInfo) {
      lines.push('', `*Transfer ke:* ${cleanPayInfo}`)
    }

    if (eventData.is_public && publicUrl) {
      lines.push('', 'Cek status real-time di sini:', publicUrl)
    }

    return lines.join('\n')
  }, [eventData, members, paymentInfoInput, publicUrl])

  if (!isOpen) return null

  const handleTogglePublic = async () => {
    if (!supabase || !eventData || isTogglingPublic) return
    setIsTogglingPublic(true)
    try {
      const nextPublic = !eventData.is_public
      const { error } = await supabase
        .from('shared_events')
        .update({ is_public: nextPublic })
        .eq('id', eventData.id)
      if (error) throw error
      setEventData((prev) => ({ ...prev, is_public: nextPublic }))
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal mengubah status link publik.')
    } finally {
      setIsTogglingPublic(false)
    }
  }

  const handleToggleShowSurplus = async () => {
    if (!supabase || !eventData || isTogglingPublic) return
    setIsTogglingPublic(true)
    try {
      const nextShow = !Boolean(eventData.show_surplus)
      const { error } = await supabase
        .from('shared_events')
        .update({ show_surplus: nextShow })
        .eq('id', eventData.id)
      if (error) throw error
      setEventData((prev) => ({ ...prev, show_surplus: nextShow }))
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal mengubah pengaturan surplus.')
    } finally {
      setIsTogglingPublic(false)
    }
  }

  const handleSavePaymentInfo = async () => {
    if (!supabase || !eventData || isSavingPaymentInfo) return
    setIsSavingPaymentInfo(true)
    setSavedNotice('')
    try {
      const val = paymentInfoInput.trim() || null
      const { error } = await supabase
        .from('shared_events')
        .update({ payment_info: val })
        .eq('id', eventData.id)
      if (error) throw error
      setEventData((prev) => ({ ...prev, payment_info: val }))
      setSavedNotice('Info rekening tersimpan!')
      setTimeout(() => setSavedNotice(''), 2500)
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menyimpan info rekening.')
    } finally {
      setIsSavingPaymentInfo(false)
    }
  }

  const handleCopyLink = async () => {
    if (!publicUrl) return
    try {
      await navigator.clipboard.writeText(publicUrl)
      setCopiedLink(true)
      setTimeout(() => setCopiedLink(false), 2000)
    } catch {
      // ignore
    }
  }

  const handleCopyWaText = async () => {
    if (!waText) return
    try {
      await navigator.clipboard.writeText(waText)
      setCopiedWa(true)
      setTimeout(() => setCopiedWa(false), 2000)
    } catch {
      // ignore
    }
  }

  const handleSendWhatsApp = () => {
    if (!waText) return
    window.open(
      `https://wa.me/?text=${encodeURIComponent(waText)}`,
      '_blank',
      'noopener,noreferrer',
    )
  }

  const handleResyncItemsFromTransactions = async () => {
    if (!supabase || !eventData || isResyncing) return
    setIsResyncing(true)
    setErrorMessage('')
    setSavedNotice('')
    try {
      const memberIds = members.map((m) => m.id)
      let matchedTxs = []

      if (memberIds.length > 0) {
        const { data: byDebt } = await supabase
          .from('transactions')
          .select(
            'id, description, amount, transaction_date, category_id, items_json, receipt_url',
          )
          .in('converted_to_debt_id', memberIds)
          .order('transaction_date', { ascending: true })
        matchedTxs = byDebt || []
      }

      if (matchedTxs.length === 0 && eventData.title) {
        const { data: byTag } = await supabase
          .from('transactions')
          .select(
            'id, description, amount, transaction_date, category_id, items_json, receipt_url',
          )
          .ilike('event_tag', eventData.title.trim())
          .eq('type', 'expense')
          .order('transaction_date', { ascending: true })
        matchedTxs = byTag || []
      }

      if (matchedTxs.length === 0) {
        setErrorMessage(
          'Tidak ditemukan transaksi asli yang tertaut ke acara ini untuk disinkronkan.',
        )
        return
      }

      const { data: catData } = await supabase
        .from('categories')
        .select('id, name')
      const cMap = new Map()
      for (const c of catData || []) cMap.set(c.id, c)

      const groupedItems = buildGroupedTransactionItems(matchedTxs, cMap)
      const { error: updErr } = await supabase
        .from('shared_events')
        .update({ items_json: groupedItems })
        .eq('id', eventData.id)
      if (updErr) throw updErr

      setEventData((prev) => ({ ...prev, items_json: groupedItems }))
      setSavedNotice(
        `Rincian disinkronkan (${groupedItems.length} transaksi lengkap dengan sub-item & foto nota)!`,
      )
      setTimeout(() => setSavedNotice(''), 3500)
    } catch (err) {
      setErrorMessage(
        err?.message || 'Gagal menyinkronkan ulang rincian dari transaksi.',
      )
    } finally {
      setIsResyncing(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
              <Share2 className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Bagikan Rincian Acara
              </h3>
              {eventData && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {eventData.title} • {formatRupiah(eventData.per_person_amount)}
                  /org
                </p>
              )}
            </div>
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
            <span>Memuat rincian acara...</span>
          </div>
        ) : errorMessage && !eventData ? (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            {errorMessage}
          </div>
        ) : eventData ? (
          <div className="mt-4 space-y-4">
            {errorMessage && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                {errorMessage}
              </div>
            )}

            {/* Toggle Link Publik */}
            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/60">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Globe className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  <div>
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      Link Publik Read-Only
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Teman bisa cek status bayar real-time tanpa login.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={eventData.is_public}
                  disabled={isTogglingPublic}
                  onClick={handleTogglePublic}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors ${
                    eventData.is_public
                      ? 'bg-emerald-600'
                      : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 translate-y-0.5 rounded-full bg-white shadow-xs transition-transform ${
                      eventData.is_public ? 'translate-x-5.5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>

              {eventData.is_public && (
                <div className="mt-3 space-y-2">
                  <div className="truncate rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                    {publicUrl}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyLink}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      {copiedLink ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          <span>Link Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Salin Link</span>
                        </>
                      )}
                    </button>
                    <a
                      href={publicUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Buka Pratinjau</span>
                    </a>
                  </div>
                </div>
              )}
            </div>

            {/* Toggle Tampilkan Surplus / Kelebihan Dana */}
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-3 dark:border-slate-800 dark:bg-slate-800/60">
              <div>
                <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Tampilkan Surplus / Kelebihan Dana
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Jika mati, kelebihan dana disembunyikan (tampil pas Lunas
                  100%).
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(eventData.show_surplus)}
                disabled={isTogglingPublic}
                onClick={handleToggleShowSurplus}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors ${
                  eventData.show_surplus
                    ? 'bg-emerald-600'
                    : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 translate-y-0.5 rounded-full bg-white shadow-xs transition-transform ${
                    eventData.show_surplus ? 'translate-x-5.5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            {/* Edit Info Rekening Tujuan */}
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Info Rekening / E-Wallet Tujuan (Opsional)
                </label>
                {savedNotice && (
                  <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                    {savedNotice}
                  </span>
                )}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={paymentInfoInput}
                  onChange={(e) => setPaymentInfoInput(e.target.value)}
                  placeholder="Contoh: BCA 1234567890 a.n. Nama / GoPay 0812xxx"
                  className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                <button
                  type="button"
                  disabled={isSavingPaymentInfo}
                  onClick={handleSavePaymentInfo}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-slate-700 dark:hover:bg-slate-600"
                >
                  {isSavingPaymentInfo ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  <span>Simpan</span>
                </button>
              </div>
            </div>

            {/* Pratinjau Teks WA */}
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Pratinjau Pesan Grup WhatsApp
                </label>
                <button
                  type="button"
                  disabled={isResyncing}
                  onClick={handleResyncItemsFromTransactions}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-60 dark:bg-indigo-500/15 dark:text-indigo-300"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${isResyncing ? 'animate-spin' : ''}`}
                  />
                  <span>
                    {isResyncing ? 'Menyinkronkan...' : 'Sinkron Ulang Rincian'}
                  </span>
                </button>
              </div>
              <pre className="max-h-48 overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50 p-3 font-sans text-[11px] leading-relaxed whitespace-pre-wrap text-slate-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200">
                {waText}
              </pre>
            </div>

            {/* Tombol Aksi WA */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleCopyWaText}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {copiedWa ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-600" />
                    <span>Teks Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" />
                    <span>Salin Teks WA</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleSendWhatsApp}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-500"
              >
                <MessageCircle className="h-4 w-4" />
                <span>Kirim ke WhatsApp</span>
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}
