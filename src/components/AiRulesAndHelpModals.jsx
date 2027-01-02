import { useEffect, useState } from 'react'
import { HelpCircle, RotateCcw, Save, Settings, Sparkles, X } from 'lucide-react'
import {
  DEFAULT_AI_RULES,
  parseCommaList,
  resetAiRules,
  saveAiRules,
} from '../lib/aiRules'

export function AiRulesModal({ isOpen, onClose, rules, onSaved }) {
  const [stripWords, setStripWords] = useState(DEFAULT_AI_RULES.stripWords)
  const [reimburseKeywords, setReimburseKeywords] = useState(
    DEFAULT_AI_RULES.reimburseKeywords,
  )
  const [aliases, setAliases] = useState('')
  const [extraInstructions, setExtraInstructions] = useState('')

  useEffect(() => {
    if (!isOpen) return
    setStripWords(rules?.stripWords ?? DEFAULT_AI_RULES.stripWords)
    setReimburseKeywords(
      rules?.reimburseKeywords ?? DEFAULT_AI_RULES.reimburseKeywords,
    )
    setAliases(rules?.aliases ?? '')
    setExtraInstructions(rules?.extraInstructions ?? '')
  }, [isOpen, rules])

  if (!isOpen) return null

  const handleSave = (e) => {
    e.preventDefault()
    const next = {
      stripWords: stripWords.trim(),
      reimburseKeywords: reimburseKeywords.trim(),
      aliases: aliases.trim(),
      extraInstructions: extraInstructions.trim(),
    }
    saveAiRules(next)
    onSaved?.(next)
    onClose()
  }

  const handleReset = () => {
    const defaults = resetAiRules()
    setStripWords(defaults.stripWords)
    setReimburseKeywords(defaults.reimburseKeywords)
    setAliases(defaults.aliases)
    setExtraInstructions(defaults.extraInstructions)
    onSaved?.(defaults)
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-900/60 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
              <Settings className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Aturan &amp; Kamus Voice AI
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Sesuaikan cara AI memahami catatan &amp; kebiasaan Anda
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

        <form onSubmit={handleSave} className="mt-4 space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Kata Indikator yang Dibuang dari Catatan
            </label>
            <p className="mb-1.5 text-[10px] text-slate-500 dark:text-slate-400">
              Pisahkan dengan koma. Dipakai deteksi tipe, lalu dihapus agar
              catatan rapi.
            </p>
            <textarea
              rows={2}
              value={stripWords}
              onChange={(e) => setStripWords(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Kata Kunci Reimburse / Talangan
            </label>
            <p className="mb-1.5 text-[10px] text-slate-500 dark:text-slate-400">
              Pisahkan dengan koma. Jika terucap, otomatis masuk mode Talangan
              (Piutang).
            </p>
            <textarea
              rows={2}
              value={reimburseKeywords}
              onChange={(e) => setReimburseKeywords(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Kamus Alias Dompet &amp; Kategori
            </label>
            <p className="mb-1.5 text-[10px] text-slate-500 dark:text-slate-400">
              Satu aturan per baris, misal: <code>QRIS -&gt; BCA</code>
            </p>
            <textarea
              rows={3}
              value={aliases}
              onChange={(e) => setAliases(e.target.value)}
              placeholder={`QRIS -> BCA\nwarkop / ngopi -> Makan & Minum\nbensin -> Transportasi`}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Instruksi Tambahan Bebas (Opsional)
            </label>
            <textarea
              rows={2}
              value={extraInstructions}
              onChange={(e) => setExtraInstructions(e.target.value)}
              placeholder="Contoh: Kalau tidak menyebut nama dompet, otomatis pakai Cash Dompet."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Default</span>
            </button>
            <button
              type="submit"
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              <Save className="h-3.5 w-3.5" />
              <span>Simpan Aturan</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export function AiHelpModal({ isOpen, onClose, rules, onOpenRules }) {
  if (!isOpen) return null

  const stripList = parseCommaList(rules?.stripWords)
  const reimburseList = parseCommaList(rules?.reimburseKeywords)
  const aliasLines = String(rules?.aliases || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-900/60 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
              <HelpCircle className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Panduan Cepat Voice AI
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Contoh kalimat &amp; aturan aktif saat ini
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

        <div className="mt-4 space-y-4">
          {/* Pola Rekomendasi */}
          <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/60 p-3 dark:border-indigo-500/30 dark:bg-indigo-500/10">
            <p className="text-[10px] font-bold tracking-wide text-indigo-700 uppercase dark:text-indigo-300">
              Format Rekomendasi Voice AI
            </p>
            <p className="mt-1 text-xs font-bold text-slate-900 dark:text-white">
              [Judul] + [Jenis] + [Item] + [Nominal] + [Dompet]
            </p>
            <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
              Contoh: &ldquo;<strong>Ngopi</strong> <em>beli</em>{' '}
              <strong>es teh dan mie</strong> <strong>10000</strong>{' '}
              <strong>cash</strong>&rdquo;
            </p>
          </div>

          {/* Contoh Kalimat Siap Pakai */}
          <div className="space-y-2">
            <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">
              <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
              <span>Contoh Kalimat Siap Pakai</span>
            </p>
            <div className="space-y-2 text-xs">
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-800/50">
                <p className="text-[10px] font-bold text-indigo-600 uppercase dark:text-indigo-400">
                  Multi-item (total saja)
                </p>
                <p className="mt-0.5 text-slate-800 dark:text-slate-200">
                  &ldquo;Ngopi beli es teh dan mie 10000 cash&rdquo;
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-800/50">
                <p className="text-[10px] font-bold text-emerald-600 uppercase dark:text-emerald-400">
                  Multi-item (harga satuan)
                </p>
                <p className="mt-0.5 text-slate-800 dark:text-slate-200">
                  &ldquo;Belanja beli mie 8rb, kopi 5rb, es teh 4rb pakai
                  QRIS&rdquo;
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-800/50">
                <p className="text-[10px] font-bold text-amber-600 uppercase dark:text-amber-400">
                  Reimburse / Talangan
                </p>
                <p className="mt-0.5 text-slate-800 dark:text-slate-200">
                  &ldquo;Membelikan salep buat Andi 35rb pakai cash&rdquo;
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-800/50">
                <p className="text-[10px] font-bold text-sky-600 uppercase dark:text-sky-400">
                  Utang / Agenda
                </p>
                <p className="mt-0.5 text-slate-800 dark:text-slate-200">
                  &ldquo;Budi pinjam 50rb&rdquo; atau &ldquo;Besok jam 7 malam
                  rapat asrama&rdquo;
                </p>
              </div>
            </div>
          </div>

          {/* Ringkasan Aturan Aktif */}
          <div className="space-y-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-800/40">
            <p className="text-[11px] font-bold tracking-wide text-slate-600 uppercase dark:text-slate-300">
              Ringkasan Aturan Aktif
            </p>
            <div>
              <p className="text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                Kata Kunci Reimburse ({reimburseList.length}):
              </p>
              <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                {reimburseList.length > 0 ? reimburseList.join(', ') : '—'}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-semibold text-indigo-700 dark:text-indigo-300">
                Kata Indikator Dibuang ({stripList.length}):
              </p>
              <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                {stripList.length > 0 ? stripList.join(', ') : '—'}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                Kamus Alias ({aliasLines.length}):
              </p>
              <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                {aliasLines.length > 0
                  ? aliasLines.join(' • ')
                  : 'Belum ada alias khusus.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose()
              onOpenRules?.()
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500"
          >
            <Settings className="h-3.5 w-3.5" />
            <span>Ubah Aturan AI</span>
          </button>
        </div>
      </div>
    </div>
  )
}
