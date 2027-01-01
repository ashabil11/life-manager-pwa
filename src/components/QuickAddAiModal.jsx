import { useEffect, useState } from 'react'
import { Loader2, Mic, MicOff, Sparkles, X, Zap } from 'lucide-react'
import {
  applyWorkspaceScope,
  getWorkspaceFields,
  useWorkspace,
} from '../context/WorkspaceContext'
import {
  encodeTransferDescription,
  formatNumberInput,
  getTodayDateString,
  terbilangRupiah,
} from '../lib/format'
import { supabase } from '../lib/supabase'

const isSpeechSupported =
  typeof window !== 'undefined' &&
  Boolean(window.SpeechRecognition || window.webkitSpeechRecognition)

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
  const [isListening, setIsListening] = useState(false)
  const [isParsing, setIsParsing] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [parsed, setParsed] = useState(null)

  useEffect(() => {
    if (!isOpen || !supabase || !userId) return
    setInputText('')
    setParsed(null)
    setErrorMessage('')
    setIsListening(false)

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
  }, [isOpen, userId, activeWorkspace])

  if (!isOpen) return null

  const handleStartVoice = () => {
    if (!isSpeechSupported) {
      setErrorMessage(
        'Browser ini belum mendukung input suara. Silakan ketik kalimat transaksi secara manual.',
      )
      return
    }
    setErrorMessage('')
    const SpeechRec =
      window.SpeechRecognition || window.webkitSpeechRecognition
    const recognition = new SpeechRec()
    recognition.lang = 'id-ID'
    recognition.interimResults = false
    recognition.maxAlternatives = 1

    setIsListening(true)
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || ''
      if (transcript) {
        setInputText((prev) => (prev ? `${prev} ${transcript}` : transcript))
      }
      setIsListening(false)
    }
    recognition.onerror = () => {
      setIsListening(false)
      setErrorMessage('Gagal menangkap suara. Pastikan izin mikrofon aktif.')
    }
    recognition.onend = () => {
      setIsListening(false)
    }
    recognition.start()
  }

  const handleParse = async (e) => {
    e.preventDefault()
    if (!inputText.trim() || isParsing) return
    setIsParsing(true)
    setErrorMessage('')
    try {
      const res = await fetch('/api/ai/parse-transaction', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: inputText.trim(),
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
      setParsed({
        type: data.type || 'expense',
        amount: String(Math.round(Number(data.amount) || 0)),
        description: data.description || inputText.trim(),
        category_id: data.category_id || '',
        wallet_id: data.wallet_id || wallets[0]?.id || '',
        target_wallet_id:
          data.target_wallet_id || wallets[1]?.id || wallets[0]?.id || '',
        date: data.date || getTodayDateString(),
      })
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal memproses teks dengan AI.')
    } finally {
      setIsParsing(false)
    }
  }

  const handleSaveParsed = async (e) => {
    e.preventDefault()
    if (!supabase || !userId || !parsed || isSaving) return
    const numericAmount = Number(parsed.amount) || 0
    if (numericAmount <= 0) {
      setErrorMessage('Nominal harus lebih dari 0.')
      return
    }
    if (!parsed.wallet_id) {
      setErrorMessage('Pilih dompet terlebih dahulu.')
      return
    }
    if (
      parsed.type === 'transfer' &&
      (!parsed.target_wallet_id || parsed.target_wallet_id === parsed.wallet_id)
    ) {
      setErrorMessage('Dompet tujuan transfer harus berbeda dari dompet asal.')
      return
    }

    setIsSaving(true)
    setErrorMessage('')
    try {
      const payload =
        parsed.type === 'transfer'
          ? {
              user_id: userId,
              wallet_id: parsed.wallet_id,
              category_id: null,
              type: 'transfer',
              amount: numericAmount,
              transaction_date: parsed.date || getTodayDateString(),
              description: encodeTransferDescription(
                parsed.target_wallet_id,
                parsed.description,
              ),
              ...getWorkspaceFields(activeWorkspace, true),
            }
          : {
              user_id: userId,
              wallet_id: parsed.wallet_id,
              category_id: parsed.category_id || null,
              type: parsed.type,
              amount: numericAmount,
              transaction_date: parsed.date || getTodayDateString(),
              description: parsed.description.trim() || null,
              ...getWorkspaceFields(activeWorkspace, true),
            }

      const { data: inserted, error } = await supabase
        .from('transactions')
        .insert(payload)
        .select('id')
        .single()
      if (error) throw error

      onSaved?.()
      onTransactionCreated?.({
        id: inserted?.id,
        amount: numericAmount,
        type: parsed.type,
      })
      onClose()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menyimpan transaksi.')
    } finally {
      setIsSaving(false)
    }
  }

  const filteredCategories = categories.filter(
    (c) => c.type === (parsed?.type === 'income' ? 'income' : 'expense'),
  )

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom dark:border-slate-800 dark:bg-slate-900">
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
                Ketik atau dikte kalimat natural bahasa Indonesia
              </p>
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

        {errorMessage && (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            {errorMessage}
          </div>
        )}

        <form onSubmit={handleParse} className="mt-4 space-y-2.5">
          <div className="flex gap-2">
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder='Contoh: "Beli ayam goreng 25rb pakai BCA"'
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <button
              type="button"
              onClick={handleStartVoice}
              title={
                isSpeechSupported
                  ? 'Input Suara (Bahasa Indonesia)'
                  : 'Input suara tidak didukung di browser ini'
              }
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${
                isListening
                  ? 'animate-pulse border-rose-500 bg-rose-500 text-white'
                  : 'border-slate-200 bg-white text-indigo-600 hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-800 dark:text-indigo-400'
              }`}
            >
              {isListening ? (
                <MicOff className="h-4 w-4" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
            </button>
          </div>
          <button
            type="submit"
            disabled={isParsing || !inputText.trim()}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-500 disabled:opacity-60"
          >
            {isParsing ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Memproses dengan AI...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" />
                <span>Analisis Kalimat</span>
              </>
            )}
          </button>
        </form>

        {parsed && (
          <form
            onSubmit={handleSaveParsed}
            className="mt-4 space-y-3 rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-3.5 dark:border-emerald-500/30 dark:bg-emerald-500/5"
          >
            <p className="text-[11px] font-bold tracking-wide text-emerald-700 uppercase dark:text-emerald-300">
              Pratinjau Hasil AI (Bisa Diedit)
            </p>

            <div className="grid grid-cols-3 gap-1.5">
              {['expense', 'income', 'transfer'].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setParsed((p) => ({ ...p, type: t }))}
                  className={`rounded-lg py-1.5 text-[11px] font-semibold transition ${
                    parsed.type === t
                      ? 'bg-slate-900 text-white dark:bg-emerald-600'
                      : 'bg-white text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {t === 'expense'
                    ? 'Pengeluaran'
                    : t === 'income'
                      ? 'Pemasukan'
                      : 'Transfer'}
                </button>
              ))}
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Nominal (Rp)
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                value={formatNumberInput(parsed.amount)}
                onChange={(e) =>
                  setParsed((p) => ({
                    ...p,
                    amount: e.target.value.replace(/\D/g, ''),
                  }))
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              {Number(parsed.amount) > 0 && (
                <p className="mt-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                  Terbaca: {terbilangRupiah(Number(parsed.amount))}
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Keterangan
              </label>
              <input
                type="text"
                value={parsed.description}
                onChange={(e) =>
                  setParsed((p) => ({ ...p, description: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  {parsed.type === 'transfer' ? 'Dompet Asal' : 'Dompet'}
                </label>
                <select
                  required
                  value={parsed.wallet_id}
                  onChange={(e) =>
                    setParsed((p) => ({ ...p, wallet_id: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>

              {parsed.type === 'transfer' ? (
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Dompet Tujuan
                  </label>
                  <select
                    required
                    value={parsed.target_wallet_id}
                    onChange={(e) =>
                      setParsed((p) => ({
                        ...p,
                        target_wallet_id: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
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
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Kategori
                  </label>
                  <select
                    value={parsed.category_id}
                    onChange={(e) =>
                      setParsed((p) => ({ ...p, category_id: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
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

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Tanggal
              </label>
              <input
                type="date"
                required
                value={parsed.date}
                onChange={(e) =>
                  setParsed((p) => ({ ...p, date: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>

            <button
              type="submit"
              disabled={isSaving}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-60"
            >
              {isSaving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <span>Simpan Transaksi</span>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
