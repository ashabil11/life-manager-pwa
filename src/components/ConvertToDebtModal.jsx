import { useEffect, useMemo, useState } from 'react'
import { Contact, Info, Loader2, Minus, Plus, Users, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import {
  formatNumberInput,
  formatRupiah,
  terbilangRupiah,
} from '../lib/format'
import {
  applyWorkspaceScope,
  getWorkspaceFields,
} from '../context/WorkspaceContext'
import {
  appendExpensesToSharedEvent,
  buildGroupedTransactionItems,
} from '../lib/sharedEvents'

const isContactPickerSupported =
  typeof navigator !== 'undefined' &&
  typeof window !== 'undefined' &&
  'contacts' in navigator &&
  'ContactsManager' in window

function flattenSelectedItems(transactions, categoryMap) {
  const result = []
  for (const tx of transactions || []) {
    if (Array.isArray(tx.items_json) && tx.items_json.length > 0) {
      for (const sub of tx.items_json) {
        const subName = (sub?.name || '').trim()
        const subAmt = Math.round(Number(sub?.amount) || 0)
        if (subName && subAmt !== 0) {
          result.push({
            name: sub?.qty > 1 ? `${subName} ×${sub.qty}` : subName,
            amount: subAmt,
          })
        }
      }
    } else {
      const label =
        (tx.description || '').trim() ||
        categoryMap?.get(tx.category_id)?.name ||
        'Pengeluaran'
      result.push({
        name: label,
        amount: Math.round(Number(tx.amount) || 0),
      })
    }
  }
  return result
}

function buildItemsBreakdown(transactions, categoryMap) {
  const items = flattenSelectedItems(transactions, categoryMap)
  if (items.length === 0) return ''
  const parts = items.slice(0, 10).map((it) => {
    const amtStr =
      it.amount < 0
        ? `-${Math.abs(it.amount).toLocaleString('id-ID')}`
        : it.amount.toLocaleString('id-ID')
    return `${it.name} (${amtStr})`
  })
  const extra =
    items.length > 10 ? `, +${items.length - 10} item lainnya` : ''
  return `Rincian (${items.length} item): ${parts.join(', ')}${extra}`
}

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

export default function ConvertToDebtModal({
  isOpen,
  onClose,
  selectedTransactions = [],
  categoryMap,
  defaultEventTag = '',
  userId,
  activeWorkspace,
  onConverted,
}) {
  const [activeTab, setActiveTab] = useState('single') // 'single' | 'split'
  const [isSaving, setIsSaving] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  // Tab A: 1 Catatan Piutang / Utang
  const [debtType, setDebtType] = useState('piutang')
  const [personName, setPersonName] = useState('')
  const [amountInput, setAmountInput] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [description, setDescription] = useState('')

  // Tab B: Bagi Rata (Patungan Event)
  const [splitMode, setSplitMode] = useState('new') // 'new' | 'existing'
  const [existingEvents, setExistingEvents] = useState([])
  const [selectedExistingEventId, setSelectedExistingEventId] = useState('')
  const [eventName, setEventName] = useState('')
  const [paymentInfo, setPaymentInfo] = useState('')
  const [totalPeopleInput, setTotalPeopleInput] = useState('2')
  const [includeSelf, setIncludeSelf] = useState(true)
  const [memberNames, setMemberNames] = useState([''])
  const [savedContacts, setSavedContacts] = useState([])

  const totalSelectedAmount = useMemo(
    () =>
      selectedTransactions.reduce(
        (sum, tx) => sum + (Number(tx.amount) || 0),
        0,
      ),
    [selectedTransactions],
  )

  const breakdownText = useMemo(
    () => buildItemsBreakdown(selectedTransactions, categoryMap),
    [selectedTransactions, categoryMap],
  )

  useEffect(() => {
    if (!isOpen) return
    setErrorMessage('')
    setActiveTab('single')
    setSplitMode('new')
    setDebtType('piutang')
    setPersonName('')
    setAmountInput(String(Math.round(totalSelectedAmount)))
    setDueDate('')
    setDescription(breakdownText)

    const inferredTag =
      defaultEventTag ||
      selectedTransactions.find((t) => t.event_tag)?.event_tag ||
      ''
    setEventName(inferredTag)
    setPaymentInfo('')
    setTotalPeopleInput('2')
    setIncludeSelf(true)
    setMemberNames([''])

    // Ambil saran nama orang dari catatan debts sebelumnya & daftar shared_events aktif
    if (supabase && userId) {
      applyWorkspaceScope(
        supabase.from('debts').select('person_name'),
        userId,
        activeWorkspace,
      ).then(({ data }) => {
        const unique = Array.from(
          new Set(
            (data || [])
              .map((d) => (d.person_name || '').trim())
              .filter(Boolean),
          ),
        ).sort()
        setSavedContacts(unique.slice(0, 10))
      })

      applyWorkspaceScope(
        supabase
          .from('shared_events')
          .select('*')
          .order('created_at', { ascending: false }),
        userId,
        activeWorkspace,
      ).then(({ data }) => {
        const list = data || []
        setExistingEvents(list)
        if (list.length > 0) {
          const matchedByTag = inferredTag
            ? list.find((ev) =>
                (ev.title || '')
                  .toLowerCase()
                  .includes(inferredTag.toLowerCase()),
              )
            : null
          setSelectedExistingEventId(matchedByTag?.id || list[0].id)
        } else {
          setSelectedExistingEventId('')
        }
      })
    }
  }, [
    isOpen,
    totalSelectedAmount,
    breakdownText,
    defaultEventTag,
    selectedTransactions,
    userId,
    activeWorkspace,
  ])

  const minPeople = includeSelf ? 2 : 1
  const parsedPeople =
    totalPeopleInput === '' ? 0 : parseInt(totalPeopleInput, 10)
  const isPeopleValid =
    !Number.isNaN(parsedPeople) && parsedPeople >= minPeople
  const safePeopleCount = isPeopleValid ? parsedPeople : minPeople
  const billedCount = Math.max(
    1,
    includeSelf ? safePeopleCount - 1 : safePeopleCount,
  )
  const sharePerPerson =
    isPeopleValid && parsedPeople > 0
      ? Math.round(totalSelectedAmount / parsedPeople)
      : 0

  useEffect(() => {
    if (!isPeopleValid) return
    setMemberNames((prev) => {
      const next = [...prev]
      while (next.length < billedCount) next.push('')
      return next.slice(0, billedCount)
    })
  }, [billedCount, isPeopleValid])

  if (!isOpen) return null

  const handlePickContact = async (index) => {
    if (!isContactPickerSupported) return
    try {
      const contacts = await navigator.contacts.select(['name'], {
        multiple: false,
      })
      const pickedName = contacts?.[0]?.name?.[0]
      if (pickedName) {
        if (index === -1) {
          setPersonName(pickedName)
        } else {
          setMemberNames((prev) =>
            prev.map((val, i) => (i === index ? pickedName : val)),
          )
        }
      }
    } catch {
      // User membatalkan pemilihan kontak
    }
  }

  const handleSubmitSingle = async (e) => {
    e.preventDefault()
    if (!supabase || !userId || isSaving) return

    const numericAmount = Number(amountInput) || 0
    if (!personName.trim()) {
      setErrorMessage('Nama orang / pihak wajib diisi.')
      return
    }
    if (numericAmount <= 0) {
      setErrorMessage('Nominal harus lebih dari 0.')
      return
    }

    setIsSaving(true)
    setErrorMessage('')
    try {
      const { data: createdDebt, error: debtErr } = await supabase
        .from('debts')
        .insert({
          user_id: userId,
          type: debtType,
          person_name: personName.trim(),
          amount: numericAmount,
          paid_amount: 0,
          source_wallet_id: null,
          description: description.trim() || breakdownText || null,
          due_date: dueDate || null,
          status: 'unpaid',
          ...getWorkspaceFields(activeWorkspace),
        })
        .select('id')
        .single()
      if (debtErr) throw debtErr

      const txIds = selectedTransactions.map((t) => t.id)
      if (txIds.length > 0 && createdDebt?.id) {
        await supabase
          .from('transactions')
          .update({ converted_to_debt_id: createdDebt.id })
          .in('id', txIds)
      }

      onConverted?.(
        `${debtType === 'piutang' ? 'Piutang' : 'Utang'} ${personName.trim()} (${formatRupiah(numericAmount)}) berhasil dicatat tanpa memotong saldo lagi!`,
      )
      onClose()
    } catch (err) {
      setErrorMessage(
        err?.message || 'Gagal mengonversi transaksi menjadi catatan utang/piutang.',
      )
    } finally {
      setIsSaving(false)
    }
  }

  const handleSubmitSplit = async (e) => {
    e.preventDefault()
    if (!supabase || !userId || isSaving) return
    if (!isPeopleValid) {
      setErrorMessage(`Jumlah orang minimal ${minPeople} orang.`)
      return
    }

    const validMembers = memberNames.map((n) => n.trim()).filter(Boolean)
    if (validMembers.length === 0) {
      setErrorMessage('Isi minimal 1 nama anggota yang akan ditagih.')
      return
    }
    if (sharePerPerson <= 0) {
      setErrorMessage('Nominal per orang harus lebih dari 0.')
      return
    }

    setIsSaving(true)
    setErrorMessage('')
    try {
      const cleanTitle = eventName.trim() || 'Patungan Acara'
      const titlePrefix = `Patungan ${cleanTitle}`
      const fullDesc = `${titlePrefix} (${parsedPeople} orang) — ${breakdownText}`

      const itemsJson = buildGroupedTransactionItems(
        selectedTransactions,
        categoryMap,
      )

      let createdEventId = null
      const { data: createdEvent, error: eventErr } = await supabase
        .from('shared_events')
        .insert({
          share_token: generateShareToken(12),
          user_id: userId,
          title: cleanTitle,
          total_amount: totalSelectedAmount,
          people_count: parsedPeople,
          include_self: includeSelf,
          per_person_amount: sharePerPerson,
          items_json: itemsJson,
          payment_info: paymentInfo.trim() || null,
          is_public: true,
          ...getWorkspaceFields(activeWorkspace),
        })
        .select('id')
        .single()

      if (!eventErr && createdEvent?.id) {
        createdEventId = createdEvent.id
      }

      const payloads = validMembers.map((name) => ({
        user_id: userId,
        type: 'piutang',
        person_name: name,
        amount: sharePerPerson,
        paid_amount: 0,
        source_wallet_id: null,
        shared_event_id: createdEventId,
        description: fullDesc,
        due_date: dueDate || null,
        status: 'unpaid',
        ...getWorkspaceFields(activeWorkspace),
      }))

      const { data: createdDebts, error: debtErr } = await supabase
        .from('debts')
        .insert(payloads)
        .select('id')
      if (debtErr) throw debtErr

      const firstDebtId = createdDebts?.[0]?.id || null
      const txIds = selectedTransactions.map((t) => t.id)
      if (txIds.length > 0 && firstDebtId) {
        await supabase
          .from('transactions')
          .update({ converted_to_debt_id: firstDebtId })
          .in('id', txIds)
      }

      onConverted?.(
        `Berhasil membuat ${validMembers.length} catatan Piutang @ ${formatRupiah(sharePerPerson)} untuk ${titlePrefix}!`,
        createdEventId,
      )
      onClose()
    } catch (err) {
      setErrorMessage(
        err?.message || 'Gagal membuat catatan patungan bagi rata.',
      )
    } finally {
      setIsSaving(false)
    }
  }

  const selectedExistingEvent = existingEvents.find(
    (ev) => ev.id === selectedExistingEventId,
  )

  const handleSubmitMergeExisting = async (e) => {
    e.preventDefault()
    if (!supabase || !userId || isSaving) return
    if (!selectedExistingEvent) {
      setErrorMessage('Pilih acara patungan tujuan terlebih dahulu.')
      return
    }
    if (totalSelectedAmount <= 0) {
      setErrorMessage('Total nominal tambahan harus lebih dari 0.')
      return
    }

    setIsSaving(true)
    setErrorMessage('')
    try {
      const newItems = buildGroupedTransactionItems(
        selectedTransactions,
        categoryMap,
      )
      const { newPerPerson } = await appendExpensesToSharedEvent({
        supabase,
        sharedEvent: selectedExistingEvent,
        newItems,
        addedAmount: totalSelectedAmount,
        sourceTxIds: selectedTransactions.map((t) => t.id),
      })
      onConverted?.(
        `Belanja tambahan berhasil dimasukkan ke ${selectedExistingEvent.title}. Jatah baru: ${formatRupiah(newPerPerson)}/orang`,
        selectedExistingEvent.id,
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
              Jadikan Piutang / Patungan
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {selectedTransactions.length} transaksi dipilih • Total{' '}
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {formatRupiah(totalSelectedAmount)}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Anti Double-Counting Banner */}
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-sky-200/80 bg-sky-50/70 px-3 py-2.5 text-xs text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
          <span>
            Saldo dompet tidak dipotong lagi karena sudah tercatat pada
            masing-masing transaksi.
          </span>
        </div>

        {/* Tab Switcher */}
        <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => {
              setActiveTab('single')
              setErrorMessage('')
            }}
            className={`rounded-lg py-2 text-xs font-semibold transition ${
              activeTab === 'single'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            1 Catatan Piutang / Utang
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('split')
              setErrorMessage('')
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
              activeTab === 'split'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span>Bagi Rata (Patungan)</span>
          </button>
        </div>

        {errorMessage && (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            {errorMessage}
          </div>
        )}

        {activeTab === 'single' ? (
          <form onSubmit={handleSubmitSingle} className="mt-4 space-y-3.5">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDebtType('piutang')}
                className={`rounded-xl border py-2 text-xs font-semibold transition ${
                  debtType === 'piutang'
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                    : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                Piutang (Orang Berutang)
              </button>
              <button
                type="button"
                onClick={() => setDebtType('hutang')}
                className={`rounded-xl border py-2 text-xs font-semibold transition ${
                  debtType === 'hutang'
                    ? 'border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                    : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                Utang (Saya Berutang)
              </button>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Nama Orang / Pihak
                </label>
                {isContactPickerSupported && (
                  <button
                    type="button"
                    onClick={() => handlePickContact(-1)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    <Contact className="h-3 w-3" />
                    <span>Pilih Kontak</span>
                  </button>
                )}
              </div>
              <input
                type="text"
                required
                value={personName}
                onChange={(e) => setPersonName(e.target.value)}
                placeholder="Contoh: Budi / Panitia Acara"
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
                value={formatNumberInput(amountInput)}
                onChange={(e) =>
                  setAmountInput(e.target.value.replace(/\D/g, ''))
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              {Number(amountInput) > 0 && (
                <p className="mt-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  Terbaca: {terbilangRupiah(Number(amountInput))}
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Jatuh Tempo (Opsional)
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Keterangan / Rincian
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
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
                <span>Simpan Catatan</span>
              )}
            </button>
          </form>
        ) : (
          <div className="mt-4 space-y-3.5">
            {existingEvents.length > 0 && (
              <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-800/80">
                <button
                  type="button"
                  onClick={() => {
                    setSplitMode('new')
                    setErrorMessage('')
                  }}
                  className={`rounded-lg py-1.5 text-[11px] font-semibold transition ${
                    splitMode === 'new'
                      ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Buat Patungan Baru
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSplitMode('existing')
                    setErrorMessage('')
                  }}
                  className={`rounded-lg py-1.5 text-[11px] font-semibold transition ${
                    splitMode === 'existing'
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Gabung ke Patungan Ada
                </button>
              </div>
            )}

            {splitMode === 'existing' && existingEvents.length > 0 ? (
              <form
                onSubmit={handleSubmitMergeExisting}
                className="space-y-3.5"
              >
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Pilih Patungan Acara Tujuan
                  </label>
                  <select
                    required
                    value={selectedExistingEventId}
                    onChange={(e) =>
                      setSelectedExistingEventId(e.target.value)
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    {existingEvents.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.title} ({ev.people_count} org •{' '}
                        {formatRupiah(ev.total_amount)})
                      </option>
                    ))}
                  </select>
                </div>

                {selectedExistingEvent && (() => {
                  const oldTotal =
                    Number(selectedExistingEvent.total_amount) || 0
                  const oldPerPerson =
                    Number(selectedExistingEvent.per_person_amount) || 0
                  const ppl = Math.max(
                    1,
                    Number(selectedExistingEvent.people_count) || 1,
                  )
                  const nextTotal = oldTotal + totalSelectedAmount
                  const nextPerPerson = Math.round(nextTotal / ppl)
                  const diffPerPerson = nextPerPerson - oldPerPerson

                  return (
                    <div className="space-y-1.5 rounded-2xl border border-emerald-200/80 bg-emerald-50/70 p-3.5 text-xs dark:border-emerald-500/30 dark:bg-emerald-500/10">
                      <p className="font-bold text-emerald-900 dark:text-emerald-200">
                        Pratinjau Pembaruan ({ppl} orang)
                      </p>
                      <p className="text-emerald-800 dark:text-emerald-200">
                        Total: {formatRupiah(oldTotal)} +{' '}
                        {formatRupiah(totalSelectedAmount)} ={' '}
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
                      <p className="pt-1 text-[11px] text-emerald-700/90 dark:text-emerald-300/90">
                        Link publik tidak berubah & catatan pembayaran anggota
                        yang sudah masuk tetap aman.
                      </p>
                    </div>
                  )
                })()}

                <button
                  type="submit"
                  disabled={isSaving || !selectedExistingEvent}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
                >
                  {isSaving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <span>Tambahkan ke Patungan Ini</span>
                  )}
                </button>
              </form>
            ) : (
              <form onSubmit={handleSubmitSplit} className="space-y-3.5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Nama Acara / Patungan
              </label>
              <input
                type="text"
                value={eventName}
                onChange={(e) => setEventName(e.target.value)}
                placeholder="Contoh: Bakar-Bakar Tahun Baru"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Info Rekening / Tujuan Transfer (Opsional)
              </label>
              <input
                type="text"
                value={paymentInfo}
                onChange={(e) => setPaymentInfo(e.target.value)}
                placeholder="Contoh: BCA 1234567890 a.n. Nama / ShopeePay 0812xxx"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Jumlah Orang
                </label>
                <div
                  className={`flex items-center overflow-hidden rounded-xl border bg-slate-50 dark:bg-slate-800 ${
                    !isPeopleValid
                      ? 'border-rose-400 dark:border-rose-500/70'
                      : 'border-slate-200 focus-within:border-slate-900 dark:border-slate-700 dark:focus-within:border-emerald-500'
                  }`}
                >
                  <button
                    type="button"
                    aria-label="Kurangi jumlah orang"
                    disabled={parsedPeople <= minPeople}
                    onClick={() => {
                      const next = Math.max(minPeople, (parsedPeople || minPeople) - 1)
                      setTotalPeopleInput(String(next))
                    }}
                    className="flex h-9 w-9 shrink-0 items-center justify-center text-slate-600 transition hover:bg-slate-200/70 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-700"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <input
                    type="text"
                    inputMode="numeric"
                    aria-label="Jumlah Orang"
                    value={totalPeopleInput}
                    onChange={(e) => {
                      const digitsOnly = e.target.value.replace(/\D/g, '')
                      setTotalPeopleInput(digitsOnly)
                    }}
                    placeholder={String(minPeople)}
                    className="w-full min-w-0 bg-transparent px-1 py-2 text-center text-sm font-semibold text-slate-900 focus:outline-none dark:text-slate-100"
                  />
                  <button
                    type="button"
                    aria-label="Tambah jumlah orang"
                    onClick={() => {
                      const next = (parsedPeople || 0) + 1
                      setTotalPeopleInput(String(next))
                    }}
                    className="flex h-9 w-9 shrink-0 items-center justify-center text-slate-600 transition hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
                {!isPeopleValid && (
                  <p className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                    Minimal {minPeople} orang
                  </p>
                )}
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Jatuh Tempo (Opsional)
                </label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={includeSelf}
                onChange={(e) => {
                  setIncludeSelf(e.target.checked)
                }}
                className="h-4 w-4 rounded border-slate-300 accent-emerald-600"
              />
              <span>Termasuk saya sendiri (porsi saya tidak ditagihkan)</span>
            </label>

            {/* Hasil Hitung Otomatis */}
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-xs transition ${
                isPeopleValid
                  ? 'border-emerald-200/80 bg-emerald-50/70 dark:border-emerald-500/30 dark:bg-emerald-500/10'
                  : 'border-slate-200 bg-slate-50 opacity-60 dark:border-slate-700 dark:bg-slate-800/60'
              }`}
            >
              {isPeopleValid ? (
                <p className="text-emerald-800 dark:text-emerald-200">
                  Total{' '}
                  <span className="font-bold">
                    {formatRupiah(totalSelectedAmount)}
                  </span>{' '}
                  ÷ <span className="font-bold">{parsedPeople} orang</span> ={' '}
                  <span className="text-sm font-extrabold text-emerald-700 dark:text-emerald-300">
                    {formatRupiah(sharePerPerson)} / orang
                  </span>
                </p>
              ) : (
                <p className="text-slate-500 dark:text-slate-400">
                  Masukkan minimal {minPeople} orang untuk melihat hitungan per
                  orang.
                </p>
              )}
            </div>

            {/* Daftar Anggota yang Ditagih */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Daftar Anggota yang Ditagih ({billedCount} orang)
              </label>
              {savedContacts.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {savedContacts.map((name) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => {
                        const emptyIdx = memberNames.findIndex((m) => !m.trim())
                        if (emptyIdx !== -1) {
                          setMemberNames((prev) =>
                            prev.map((v, i) => (i === emptyIdx ? name : v)),
                          )
                        }
                      }}
                      className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-emerald-500/20 dark:hover:text-emerald-300"
                    >
                      + {name}
                    </button>
                  ))}
                </div>
              )}
              <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                {memberNames.map((name, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) =>
                        setMemberNames((prev) =>
                          prev.map((v, i) =>
                            i === idx ? e.target.value : v,
                          ),
                        )
                      }
                      placeholder={`Nama Anggota ${idx + 1}`}
                      className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                    {isContactPickerSupported && (
                      <button
                        type="button"
                        onClick={() => handlePickContact(idx)}
                        title="Pilih dari Kontak HP"
                        className="rounded-xl border border-slate-200 bg-white p-2 text-indigo-600 hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-800 dark:text-indigo-400"
                      >
                        <Contact className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={isSaving || !isPeopleValid}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              {isSaving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isPeopleValid ? (
                <span>
                  Buat {billedCount} Catatan Piutang @{' '}
                  {formatRupiah(sharePerPerson)}
                </span>
              ) : (
                <span>Buat Catatan Piutang</span>
              )}
            </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
