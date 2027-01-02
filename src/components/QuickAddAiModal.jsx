import { useEffect, useRef, useState } from 'react'
import {
  CalendarClock,
  CheckSquare,
  HandCoins,
  HelpCircle,
  Loader2,
  Mic,
  ReceiptText,
  Settings,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Wallet,
  X,
  Zap,
} from 'lucide-react'
import {
  applyWorkspaceScope,
  getWorkspaceFields,
  useWorkspace,
} from '../context/WorkspaceContext'
import { loadAiRules } from '../lib/aiRules'
import {
  encodeTransferDescription,
  formatNumberInput,
  formatRupiah,
  getTodayDateString,
  terbilangRupiah,
} from '../lib/format'
import { supabase } from '../lib/supabase'
import { AiHelpModal, AiRulesModal } from './AiRulesAndHelpModals'

function detectSupportedAudioMime() {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
    return ''
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ]
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported?.(mime)) {
      return mime
    }
  }
  return ''
}

function formatDuration(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, '0')
  const s = String(sec % 60).padStart(2, '0')
  return `${m}:${s}`
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const base64 = result.includes(',') ? result.split(',').pop() : result
      resolve(base64 || '')
    }
    reader.onerror = () => reject(new Error('Gagal membaca data audio.'))
    reader.readAsDataURL(blob)
  })
}

export default function QuickAddAiModal({
  isOpen,
  onClose,
  userId,
  onSaved,
  onTransactionCreated,
}) {
  const { activeWorkspace } = useWorkspace()
  const [wallets, setWallets] = useState([])
  const [categories, setCategories] = useState([])
  const [inputText, setInputText] = useState('')
  const [aiRules, setAiRules] = useState(() => loadAiRules())
  const [isRulesModalOpen, setIsRulesModalOpen] = useState(false)
  const [isHelpModalOpen, setIsHelpModalOpen] = useState(false)

  // Audio recording state (MediaRecorder)
  const [isRecording, setIsRecording] = useState(false)
  const [recordSeconds, setRecordSeconds] = useState(0)
  const [micDenied, setMicDenied] = useState(false)
  const mediaRecorderRef = useRef(null)
  const mediaStreamRef = useRef(null)
  const audioChunksRef = useRef([])
  const timerRef = useRef(null)
  const cancelRecordingRef = useRef(false)
  const audioFileInputRef = useRef(null)

  // Parsing & Saving state
  const [isParsing, setIsParsing] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [transcript, setTranscript] = useState('')
  const [parsedItems, setParsedItems] = useState([])

  const stopMediaResources = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop())
      mediaStreamRef.current = null
    }
    mediaRecorderRef.current = null
    setIsRecording(false)
    setRecordSeconds(0)
  }

  useEffect(() => {
    if (!isOpen || !supabase || !userId) return
    setInputText('')
    setParsedItems([])
    setTranscript('')
    setErrorMessage('')
    setSuccessMessage('')
    setMicDenied(false)
    setAiRules(loadAiRules())
    stopMediaResources()

    Promise.all([
      applyWorkspaceScope(
        supabase
          .from('wallets')
          .select('id, name, is_archived')
          .order('created_at', { ascending: true }),
        userId,
        activeWorkspace,
      ),
      supabase
        .from('categories')
        .select('id, name, type, parent_id')
        .order('created_at', { ascending: true }),
    ]).then(([wRes, cRes]) => {
      setWallets((wRes.data || []).filter((w) => !w.is_archived))
      setCategories((cRes.data || []).filter((c) => !c.parent_id))
    })

    return () => {
      stopMediaResources()
    }
  }, [isOpen, userId, activeWorkspace])

  if (!isOpen) return null

  const callParseApi = async ({
    text = '',
    audioBase64 = '',
    audioMimeType = '',
  }) => {
    setIsParsing(true)
    setErrorMessage('')
    setSuccessMessage('')
    try {
      const res = await fetch('/api/ai/parse-transaction', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: text.trim(),
          audioBase64,
          audioMimeType,
          aiRules,
          aliases: aiRules.aliases || '',
          wallets: wallets.map((w) => ({ id: w.id, name: w.name })),
          categories: categories.map((c) => ({
            id: c.id,
            name: c.name,
            type: c.type,
          })),
          today: getTodayDateString(),
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data?.error || `Gagal parsing (status ${res.status}).`)
      }

      const rawItems =
        Array.isArray(data.items) && data.items.length > 0
          ? data.items
          : [
              {
                intent: 'transaction',
                type: data.type || 'expense',
                amount: data.amount || 0,
                description: data.description || text.trim(),
                sub_items: data.sub_items || [],
                category_id: data.category_id || '',
                wallet_id: data.wallet_id || wallets[0]?.id || '',
                target_wallet_id:
                  data.target_wallet_id ||
                  wallets[1]?.id ||
                  wallets[0]?.id ||
                  '',
                date: data.date || getTodayDateString(),
              },
            ]

      const mapped = rawItems.map((item, idx) => {
        const key = `${Date.now()}-${idx}`
        if (item.intent === 'debt') {
          return {
            _key: key,
            checked: true,
            intent: 'debt',
            person_name: item.person_name || '',
            direction: item.direction === 'payable' ? 'payable' : 'receivable',
            amount: String(Math.round(Number(item.amount) || 0)),
            description: item.description || '',
            due_date: item.due_date || '',
            wallet_id: wallets[0]?.id || '',
            target_wallet_id: wallets[1]?.id || wallets[0]?.id || '',
            category_id: '',
            date: getTodayDateString(),
            type: 'expense',
            sub_items: [],
          }
        }
        if (item.intent === 'agenda') {
          return {
            _key: key,
            checked: true,
            intent: 'agenda',
            title: item.title || '',
            date: item.date || getTodayDateString(),
            time: item.time || '09:00',
            notes: item.notes || '',
          }
        }
        if (item.intent === 'reimburse' || item.is_reimburse) {
          return {
            _key: key,
            checked: true,
            intent: 'reimburse',
            type: 'expense',
            reimburse_person: item.reimburse_person || item.person_name || '',
            person_name: item.reimburse_person || item.person_name || '',
            direction: 'receivable',
            amount: String(Math.round(Number(item.amount) || 0)),
            description: item.description || text.trim(),
            sub_items: Array.isArray(item.sub_items) ? item.sub_items : [],
            category_id: item.category_id || '',
            wallet_id: item.wallet_id || wallets[0]?.id || '',
            target_wallet_id: wallets[1]?.id || wallets[0]?.id || '',
            date: item.date || getTodayDateString(),
            due_date: '',
          }
        }
        return {
          _key: key,
          checked: true,
          intent: 'transaction',
          type: item.type || 'expense',
          reimburse_person: '',
          person_name: '',
          direction: 'receivable',
          amount: String(Math.round(Number(item.amount) || 0)),
          description: item.description || text.trim(),
          sub_items: Array.isArray(item.sub_items) ? item.sub_items : [],
          category_id: item.category_id || '',
          wallet_id: item.wallet_id || wallets[0]?.id || '',
          target_wallet_id:
            item.target_wallet_id || wallets[1]?.id || wallets[0]?.id || '',
          date: item.date || getTodayDateString(),
          due_date: '',
        }
      })

      setTranscript(data.transcript || text.trim() || '')
      setParsedItems(mapped)
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal memproses input dengan AI.')
    } finally {
      setIsParsing(false)
    }
  }

  const handleStartRecording = async () => {
    setErrorMessage('')
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setMicDenied(true)
      setErrorMessage(
        'Browser ini tidak mendukung perekaman audio langsung. Gunakan upload audio atau ketik teks.',
      )
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      mediaStreamRef.current = stream
      const mimeType = detectSupportedAudioMime()
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream)

      audioChunksRef.current = []
      cancelRecordingRef.current = false

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data)
        }
      }

      recorder.onstop = async () => {
        const shouldCancel = cancelRecordingRef.current
        const finalMime = recorder.mimeType || mimeType || 'audio/webm'
        const chunks = [...audioChunksRef.current]
        stopMediaResources()

        if (shouldCancel || chunks.length === 0) return

        try {
          const blob = new Blob(chunks, { type: finalMime })
          const base64 = await blobToBase64(blob)
          await callParseApi({
            text: inputText,
            audioBase64: base64,
            audioMimeType: finalMime,
          })
        } catch (err) {
          setErrorMessage(err?.message || 'Gagal memproses rekaman audio.')
        }
      }

      mediaRecorderRef.current = recorder
      recorder.start()
      setIsRecording(true)
      setRecordSeconds(0)
      timerRef.current = setInterval(() => {
        setRecordSeconds((s) => s + 1)
      }, 1000)
    } catch {
      setMicDenied(true)
      setErrorMessage(
        'Izin mikrofon ditolak atau tidak tersedia. Anda bisa mengetik teks atau unggah file audio.',
      )
      stopMediaResources()
    }
  }

  const handleStopAndProcess = () => {
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== 'inactive'
    ) {
      cancelRecordingRef.current = false
      mediaRecorderRef.current.stop()
    }
  }

  const handleCancelRecording = () => {
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== 'inactive'
    ) {
      cancelRecordingRef.current = true
      mediaRecorderRef.current.stop()
    } else {
      stopMediaResources()
    }
  }

  const handleUploadAudioFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const base64 = await blobToBase64(file)
      await callParseApi({
        text: inputText,
        audioBase64: base64,
        audioMimeType: file.type || 'audio/webm',
      })
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal membaca file audio.')
    }
  }

  const handleParseText = async (e) => {
    e.preventDefault()
    if (!inputText.trim() || isParsing) return
    await callParseApi({ text: inputText })
  }

  const updateItem = (key, patch) => {
    setParsedItems((prev) =>
      prev.map((item) => (item._key === key ? { ...item, ...patch } : item)),
    )
  }

  const removeItem = (key) => {
    setParsedItems((prev) => prev.filter((item) => item._key !== key))
  }

  const checkedItems = parsedItems.filter((i) => i.checked)

  const handleSaveAll = async (e) => {
    e.preventDefault()
    if (!supabase || !userId || checkedItems.length === 0 || isSaving) return

    // Validasi sebelum menyimpan
    for (let i = 0; i < checkedItems.length; i += 1) {
      const item = checkedItems[i]
      if (item.intent === 'transaction') {
        const amt = Number(item.amount) || 0
        if (amt <= 0) {
          setErrorMessage(`Item #${i + 1}: Nominal transaksi harus lebih dari 0.`)
          return
        }
        if (!item.wallet_id) {
          setErrorMessage(`Item #${i + 1}: Pilih dompet terlebih dahulu.`)
          return
        }
        if (
          item.type === 'transfer' &&
          (!item.target_wallet_id || item.target_wallet_id === item.wallet_id)
        ) {
          setErrorMessage(
            `Item #${i + 1}: Dompet tujuan transfer harus berbeda dari dompet asal.`,
          )
          return
        }
      } else if (item.intent === 'reimburse') {
        if (!item.reimburse_person?.trim()) {
          setErrorMessage(
            `Item #${i + 1}: Isi nama orang ("Ditagihkan ke") untuk mode Reimburse / Talangan.`,
          )
          return
        }
        if ((Number(item.amount) || 0) <= 0) {
          setErrorMessage(`Item #${i + 1}: Nominal talangan harus lebih dari 0.`)
          return
        }
        if (!item.wallet_id) {
          setErrorMessage(`Item #${i + 1}: Pilih dompet sumber terlebih dahulu.`)
          return
        }
      } else if (item.intent === 'debt') {
        if (!item.person_name?.trim()) {
          setErrorMessage(
            `Item #${i + 1}: Nama orang pada utang/piutang wajib diisi.`,
          )
          return
        }
        if ((Number(item.amount) || 0) <= 0) {
          setErrorMessage(
            `Item #${i + 1}: Nominal utang/piutang harus lebih dari 0.`,
          )
          return
        }
      } else if (item.intent === 'agenda') {
        if (!item.title?.trim()) {
          setErrorMessage(`Item #${i + 1}: Judul agenda wajib diisi.`)
          return
        }
      }
    }

    setIsSaving(true)
    setErrorMessage('')
    let txCount = 0
    let reimburseCount = 0
    let debtCount = 0
    let agendaCount = 0

    try {
      for (const item of checkedItems) {
        const itemsJsonPayload =
          Array.isArray(item.sub_items) && item.sub_items.length > 0
            ? item.sub_items.map((s) => ({
                name: s.name,
                qty: Number(s.qty) || 1,
                amount: Math.round(Number(s.price) || 0),
              }))
            : null

        if (item.intent === 'transaction') {
          const numericAmount = Number(item.amount) || 0
          const payload =
            item.type === 'transfer'
              ? {
                  user_id: userId,
                  wallet_id: item.wallet_id,
                  category_id: null,
                  type: 'transfer',
                  amount: numericAmount,
                  transaction_date: item.date || getTodayDateString(),
                  description: encodeTransferDescription(
                    item.target_wallet_id,
                    item.description,
                  ),
                  ...getWorkspaceFields(activeWorkspace, true),
                }
              : {
                  user_id: userId,
                  wallet_id: item.wallet_id,
                  category_id: item.category_id || null,
                  type: item.type,
                  amount: numericAmount,
                  transaction_date: item.date || getTodayDateString(),
                  description: item.description.trim() || null,
                  ...(itemsJsonPayload ? { items_json: itemsJsonPayload } : {}),
                  ...getWorkspaceFields(activeWorkspace, true),
                }

          const { data: inserted, error } = await supabase
            .from('transactions')
            .insert(payload)
            .select('id')
            .single()
          if (error) throw error
          txCount += 1
          onTransactionCreated?.({
            id: inserted?.id,
            amount: numericAmount,
            type: item.type,
          })
        } else if (item.intent === 'reimburse') {
          // 1 Klik = 2 Aksi Sinkron: Pengeluaran di transactions + Piutang di debts
          const numericAmount = Number(item.amount) || 0
          const person = item.reimburse_person.trim()
          const desc = item.description?.trim() || 'Talangan'

          const { data: insertedTx, error: txErr } = await supabase
            .from('transactions')
            .insert({
              user_id: userId,
              wallet_id: item.wallet_id,
              category_id: item.category_id || null,
              type: 'expense',
              amount: numericAmount,
              transaction_date: item.date || getTodayDateString(),
              description: `Talangan (${person}): ${desc}`,
              ...(itemsJsonPayload ? { items_json: itemsJsonPayload } : {}),
              ...getWorkspaceFields(activeWorkspace, true),
            })
            .select('id')
            .single()
          if (txErr) throw txErr

          const { error: debtErr } = await supabase.from('debts').insert({
            user_id: userId,
            type: 'piutang',
            person_name: person,
            amount: numericAmount,
            paid_amount: 0,
            source_wallet_id: item.wallet_id,
            description: `Talangan: ${desc}`,
            due_date: item.due_date || null,
            status: 'unpaid',
            ...getWorkspaceFields(activeWorkspace),
          })
          if (debtErr) throw debtErr

          reimburseCount += 1
          onTransactionCreated?.({
            id: insertedTx?.id,
            amount: numericAmount,
            type: 'expense',
          })
        } else if (item.intent === 'debt') {
          const { error } = await supabase.from('debts').insert({
            user_id: userId,
            type: item.direction === 'payable' ? 'hutang' : 'piutang',
            person_name: item.person_name.trim(),
            amount: Number(item.amount) || 0,
            paid_amount: 0,
            source_wallet_id: null,
            description: item.description?.trim() || null,
            due_date: item.due_date || null,
            status: 'unpaid',
            ...getWorkspaceFields(activeWorkspace),
          })
          if (error) throw error
          debtCount += 1
        } else if (item.intent === 'agenda') {
          const datePart = item.date || getTodayDateString()
          const timePart = item.time || '09:00'
          const dueAtIso = new Date(`${datePart}T${timePart}:00`).toISOString()
          const { error } = await supabase.from('agendas').insert({
            user_id: userId,
            title: item.title.trim(),
            notes: item.notes?.trim() || null,
            due_at: dueAtIso,
            priority: 'medium',
            recurrence: 'none',
            status: 'pending',
          })
          if (error) throw error
          agendaCount += 1
        }
      }

      const summaryParts = []
      if (txCount > 0) summaryParts.push(`${txCount} transaksi`)
      if (reimburseCount > 0)
        summaryParts.push(`${reimburseCount} talangan (+piutang)`)
      if (debtCount > 0) summaryParts.push(`${debtCount} utang/piutang`)
      if (agendaCount > 0) summaryParts.push(`${agendaCount} agenda`)

      setSuccessMessage(`Berhasil menyimpan ${summaryParts.join(', ')}.`)
      setParsedItems([])
      setTranscript('')
      setInputText('')
      onSaved?.()

      setTimeout(() => {
        onClose()
      }, 900)
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menyimpan beberapa item.')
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
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom dark:border-slate-800 dark:bg-slate-900">
        {/* Header + Ikon Bantuan (?) & Aturan (⚙️) */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
              <Zap className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Catat Cepat (AI)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Suara langsung ke Gemini • Multi-item, talangan &amp; agenda
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setIsHelpModalOpen(true)}
              aria-label="Panduan Cepat Voice AI"
              title="Panduan Cepat Voice AI"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-emerald-600 dark:hover:bg-slate-800 dark:hover:text-emerald-400"
            >
              <HelpCircle className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setIsRulesModalOpen(true)}
              aria-label="Aturan & Kamus Voice AI"
              title="Aturan & Kamus Voice AI"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-indigo-600 dark:hover:bg-slate-800 dark:hover:text-indigo-400"
            >
              <Settings className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                handleCancelRecording()
                onClose()
              }}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {errorMessage && (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            {errorMessage}
          </div>
        )}

        {successMessage && (
          <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
            {successMessage}
          </div>
        )}

        {/* Input Suara Langsung (MediaRecorder) + Teks */}
        <form onSubmit={handleParseText} className="mt-3 space-y-2.5">
          {isRecording ? (
            <div className="flex flex-col gap-2 rounded-2xl border border-rose-200 bg-rose-50/70 p-3 dark:border-rose-500/30 dark:bg-rose-500/10">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-500" />
                  <span className="text-xs font-bold text-rose-700 dark:text-rose-300">
                    Merekam suara... {formatDuration(recordSeconds)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCancelRecording}
                  className="text-[11px] font-semibold text-slate-500 hover:text-slate-700 dark:text-slate-400"
                >
                  Batal
                </button>
              </div>
              <button
                type="button"
                onClick={handleStopAndProcess}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-rose-600 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-rose-500"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                <span>Stop &amp; Proses dengan AI</span>
              </button>
            </div>
          ) : (
            <>
              <div className="flex gap-2">
                <textarea
                  rows={2}
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder='Contoh: "Beli mie, kopi, es teh 24rb cash" atau "Membelikan salep buat Andi 35rb"'
                  className="flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                <button
                  type="button"
                  disabled={isParsing}
                  onClick={handleStartRecording}
                  title="Rekam Suara Langsung ke Gemini AI"
                  className="flex w-12 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-600 transition hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
                >
                  <Mic className="h-4 w-4" />
                  <span className="text-[9px] font-bold">Rekam</span>
                </button>
              </div>

              {micDenied && (
                <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                  <span>Alternatif: unggah file rekaman audio</span>
                  <button
                    type="button"
                    onClick={() => audioFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-500"
                  >
                    <Upload className="h-3 w-3" />
                    <span>Pilih Audio</span>
                  </button>
                  <input
                    ref={audioFileInputRef}
                    type="file"
                    accept="audio/*"
                    onChange={handleUploadAudioFile}
                    className="hidden"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={isParsing || !inputText.trim()}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-500 disabled:opacity-60"
              >
                {isParsing ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Memproses dengan Gemini AI...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Analisis Kalimat</span>
                  </>
                )}
              </button>
            </>
          )}
        </form>

        {/* Pratinjau Multi-Item & Multi-Intent */}
        {parsedItems.length > 0 && (
          <form onSubmit={handleSaveAll} className="mt-4 space-y-3">
            {transcript && (
              <div className="rounded-xl border border-indigo-200/70 bg-indigo-50/50 px-3 py-2 text-[11px] text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200">
                <span className="font-bold">Dipahami AI:</span> &ldquo;
                {transcript}&rdquo;
              </div>
            )}

            <div className="space-y-2.5">
              {parsedItems.map((item) => {
                const isTx = item.intent === 'transaction'
                const isReimburse = item.intent === 'reimburse'
                const isDebt = item.intent === 'debt'
                const isAgenda = item.intent === 'agenda'
                const filteredCategories = categories.filter(
                  (c) =>
                    c.type === (item.type === 'income' ? 'income' : 'expense'),
                )

                return (
                  <div
                    key={item._key}
                    className={`rounded-2xl border p-3 transition ${
                      item.checked
                        ? isReimburse
                          ? 'border-amber-200/90 bg-amber-50/40 dark:border-amber-500/30 dark:bg-amber-500/5'
                          : 'border-emerald-200/80 bg-emerald-50/30 dark:border-emerald-500/30 dark:bg-emerald-500/5'
                        : 'border-slate-200 bg-slate-50/50 opacity-60 dark:border-slate-800 dark:bg-slate-800/30'
                    }`}
                  >
                    {/* Card Top Bar */}
                    <div className="mb-2.5 flex items-center justify-between gap-2">
                      <label className="flex cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          checked={item.checked}
                          onChange={(e) =>
                            updateItem(item._key, { checked: e.target.checked })
                          }
                          className="h-4 w-4 rounded border-slate-300 accent-emerald-600"
                        />
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            isReimburse
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                              : isTx
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                                : isDebt
                                  ? 'bg-orange-100 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300'
                                  : 'bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300'
                          }`}
                        >
                          {isReimburse ? (
                            <>
                              <ReceiptText className="h-3 w-3" />
                              <span>Reimburse / Talangan</span>
                            </>
                          ) : isTx ? (
                            <>
                              <Wallet className="h-3 w-3" />
                              <span>Transaksi</span>
                            </>
                          ) : isDebt ? (
                            <>
                              <HandCoins className="h-3 w-3" />
                              <span>Utang / Piutang</span>
                            </>
                          ) : (
                            <>
                              <CalendarClock className="h-3 w-3" />
                              <span>Agenda</span>
                            </>
                          )}
                        </span>
                      </label>
                      <button
                        type="button"
                        onClick={() => removeItem(item._key)}
                        aria-label="Hapus item"
                        className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {/* Segmented Quick-Mode Switcher untuk item finansial */}
                    {!isAgenda && (
                      <div className="mb-2.5 grid grid-cols-4 gap-1 rounded-xl bg-slate-200/60 p-0.5 dark:bg-slate-800/80">
                        {[
                          {
                            id: 'expense',
                            label: 'Keluar',
                            active: isTx && item.type === 'expense',
                            onClick: () =>
                              updateItem(item._key, {
                                intent: 'transaction',
                                type: 'expense',
                              }),
                          },
                          {
                            id: 'reimburse',
                            label: 'Talangan',
                            active: isReimburse,
                            onClick: () =>
                              updateItem(item._key, {
                                intent: 'reimburse',
                                type: 'expense',
                                reimburse_person:
                                  item.reimburse_person || item.person_name || '',
                              }),
                          },
                          {
                            id: 'debt',
                            label: 'Utang/Piut',
                            active: isDebt,
                            onClick: () =>
                              updateItem(item._key, {
                                intent: 'debt',
                                person_name:
                                  item.person_name || item.reimburse_person || '',
                              }),
                          },
                          {
                            id: 'income',
                            label: 'Masuk',
                            active: isTx && item.type === 'income',
                            onClick: () =>
                              updateItem(item._key, {
                                intent: 'transaction',
                                type: 'income',
                              }),
                          },
                        ].map((pill) => (
                          <button
                            key={pill.id}
                            type="button"
                            onClick={pill.onClick}
                            className={`rounded-lg py-1 text-[10px] font-semibold transition ${
                              pill.active
                                ? pill.id === 'reimburse'
                                  ? 'bg-amber-600 text-white shadow-2xs'
                                  : 'bg-slate-900 text-white shadow-2xs dark:bg-emerald-600'
                                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                            }`}
                          >
                            {pill.label}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Fields: Transaction & Reimburse */}
                    {(isTx || isReimburse) && (
                      <div className="space-y-2.5">
                        {isReimburse && (
                          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-2.5 dark:border-amber-500/30 dark:bg-amber-500/10">
                            <label className="mb-1 block text-[10px] font-bold text-amber-800 dark:text-amber-300">
                              Ditagihkan ke / Nama Orang{' '}
                              <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="text"
                              required
                              value={item.reimburse_person || ''}
                              onChange={(e) =>
                                updateItem(item._key, {
                                  reimburse_person: e.target.value,
                                })
                              }
                              placeholder="Contoh: Andi, Budi, Ibu"
                              className="w-full rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-amber-500 focus:outline-none dark:border-amber-500/30 dark:bg-slate-900 dark:text-slate-100"
                            />
                            <p className="mt-1 text-[10px] text-amber-700 dark:text-amber-300/80">
                              Otomatis potong saldo dompet &amp; catat sebagai
                              Piutang.
                            </p>
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="mb-0.5 block text-[10px] font-semibold text-slate-600 dark:text-slate-400">
                              Nominal (Rp)
                            </label>
                            <input
                              type="text"
                              inputMode="numeric"
                              value={formatNumberInput(item.amount)}
                              onChange={(e) =>
                                updateItem(item._key, {
                                  amount: e.target.value.replace(/\D/g, ''),
                                })
                              }
                              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            />
                            {Number(item.amount) > 0 && (
                              <p className="mt-0.5 truncate text-[10px] text-emerald-700 dark:text-emerald-400">
                                {terbilangRupiah(Number(item.amount))}
                              </p>
                            )}
                          </div>
                          <div>
                            <label className="mb-0.5 block text-[10px] font-semibold text-slate-600 dark:text-slate-400">
                              Tanggal
                            </label>
                            <input
                              type="date"
                              value={item.date}
                              onChange={(e) =>
                                updateItem(item._key, { date: e.target.value })
                              }
                              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="mb-0.5 block text-[10px] font-semibold text-slate-600 dark:text-slate-400">
                            Keterangan
                          </label>
                          <input
                            type="text"
                            value={item.description}
                            onChange={(e) =>
                              updateItem(item._key, {
                                description: e.target.value,
                              })
                            }
                            className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          />
                        </div>

                        {/* Pratinjau Chip Rincian Item (sub_items -> items_json) */}
                        {Array.isArray(item.sub_items) &&
                          item.sub_items.length > 0 && (
                            <div>
                              <p className="mb-1 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                                Rincian Item ({item.sub_items.length}) — otomatis
                                masuk ke Struk:
                              </p>
                              <div className="flex flex-wrap gap-1">
                                {item.sub_items.map((sub, sIdx) => (
                                  <span
                                    key={`${item._key}-sub-${sIdx}`}
                                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                                  >
                                    <span>
                                      {sub.qty > 1 ? `${sub.qty}x ` : ''}
                                      {sub.name}
                                    </span>
                                    {Number(sub.price) > 0 && (
                                      <span className="font-bold text-emerald-600 dark:text-emerald-400">
                                        {formatRupiah(sub.price)}
                                      </span>
                                    )}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="mb-0.5 block text-[10px] font-semibold text-slate-600 dark:text-slate-400">
                              {item.type === 'transfer'
                                ? 'Dompet Asal'
                                : isReimburse
                                  ? 'Dompet Sumber'
                                  : 'Dompet'}
                            </label>
                            <select
                              value={item.wallet_id}
                              onChange={(e) =>
                                updateItem(item._key, {
                                  wallet_id: e.target.value,
                                })
                              }
                              className="w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            >
                              {wallets.map((w) => (
                                <option key={w.id} value={w.id}>
                                  {w.name}
                                </option>
                              ))}
                            </select>
                          </div>

                          {item.type === 'transfer' ? (
                            <div>
                              <label className="mb-0.5 block text-[10px] font-semibold text-slate-600 dark:text-slate-400">
                                Dompet Tujuan
                              </label>
                              <select
                                value={item.target_wallet_id}
                                onChange={(e) =>
                                  updateItem(item._key, {
                                    target_wallet_id: e.target.value,
                                  })
                                }
                                className="w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                              >
                                {wallets.map((w) => (
                                  <option key={w.id} value={w.id}>
                                    {w.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                          ) : (
                            <div>
                              <label className="mb-0.5 block text-[10px] font-semibold text-slate-600 dark:text-slate-400">
                                Kategori
                              </label>
                              <select
                                value={item.category_id}
                                onChange={(e) =>
                                  updateItem(item._key, {
                                    category_id: e.target.value,
                                  })
                                }
                                className="w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                              >
                                <option value="">Pilih Kategori</option>
                                {filteredCategories.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Fields: Debt */}
                    {isDebt && (
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-2 gap-1">
                          {[
                            { id: 'receivable', label: 'Piutang (Orang Utang)' },
                            { id: 'payable', label: 'Utang (Saya Utang)' },
                          ].map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                updateItem(item._key, { direction: opt.id })
                              }
                              className={`rounded-lg py-1 text-[11px] font-semibold transition ${
                                item.direction === opt.id
                                  ? 'bg-amber-600 text-white'
                                  : 'bg-white text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="mb-0.5 block text-[10px] font-semibold text-slate-600 dark:text-slate-400">
                              Nama Orang
                            </label>
                            <input
                              type="text"
                              value={item.person_name}
                              onChange={(e) =>
                                updateItem(item._key, {
                                  person_name: e.target.value,
                                })
                              }
                              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            />
                          </div>
                          <div>
                            <label className="mb-0.5 block text-[10px] font-semibold text-slate-600 dark:text-slate-400">
                              Nominal (Rp)
                            </label>
                            <input
                              type="text"
                              inputMode="numeric"
                              value={formatNumberInput(item.amount)}
                              onChange={(e) =>
                                updateItem(item._key, {
                                  amount: e.target.value.replace(/\D/g, ''),
                                })
                              }
                              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            />
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="mb-0.5 block text-[10px] font-semibold text-slate-600 dark:text-slate-400">
                              Keterangan
                            </label>
                            <input
                              type="text"
                              value={item.description}
                              onChange={(e) =>
                                updateItem(item._key, {
                                  description: e.target.value,
                                })
                              }
                              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            />
                          </div>
                          <div>
                            <label className="mb-0.5 block text-[10px] font-semibold text-slate-600 dark:text-slate-400">
                              Jatuh Tempo
                            </label>
                            <input
                              type="date"
                              value={item.due_date || ''}
                              onChange={(e) =>
                                updateItem(item._key, {
                                  due_date: e.target.value,
                                })
                              }
                              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Fields: Agenda */}
                    {isAgenda && (
                      <div className="space-y-2.5">
                        <div>
                          <label className="mb-0.5 block text-[10px] font-semibold text-slate-600 dark:text-slate-400">
                            Judul Agenda
                          </label>
                          <input
                            type="text"
                            value={item.title}
                            onChange={(e) =>
                              updateItem(item._key, { title: e.target.value })
                            }
                            className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="mb-0.5 block text-[10px] font-semibold text-slate-600 dark:text-slate-400">
                              Tanggal
                            </label>
                            <input
                              type="date"
                              value={item.date}
                              onChange={(e) =>
                                updateItem(item._key, { date: e.target.value })
                              }
                              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            />
                          </div>
                          <div>
                            <label className="mb-0.5 block text-[10px] font-semibold text-slate-600 dark:text-slate-400">
                              Jam
                            </label>
                            <input
                              type="time"
                              value={item.time || '09:00'}
                              onChange={(e) =>
                                updateItem(item._key, { time: e.target.value })
                              }
                              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="mb-0.5 block text-[10px] font-semibold text-slate-600 dark:text-slate-400">
                            Catatan
                          </label>
                          <input
                            type="text"
                            value={item.notes || ''}
                            onChange={(e) =>
                              updateItem(item._key, { notes: e.target.value })
                            }
                            className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            <button
              type="submit"
              disabled={isSaving || checkedItems.length === 0}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-500 disabled:opacity-60"
            >
              {isSaving ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Menyimpan {checkedItems.length} item...</span>
                </>
              ) : (
                <>
                  <CheckSquare className="h-3.5 w-3.5" />
                  <span>Simpan Semua ({checkedItems.length} Item)</span>
                </>
              )}
            </button>
          </form>
        )}
      </div>

      {/* Modal Pengaturan Aturan AI (⚙️) & Panduan Cepat (?) */}
      <AiRulesModal
        isOpen={isRulesModalOpen}
        onClose={() => setIsRulesModalOpen(false)}
        rules={aiRules}
        onSaved={(next) => setAiRules(next)}
      />
      <AiHelpModal
        isOpen={isHelpModalOpen}
        onClose={() => setIsHelpModalOpen(false)}
        rules={aiRules}
        onOpenRules={() => setIsRulesModalOpen(true)}
      />
    </div>
  )
}
