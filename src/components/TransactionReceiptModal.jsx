import { useRef, useState } from 'react'
import {
  Check,
  CheckCircle2,
  Copy,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  X,
} from 'lucide-react'
import { formatRupiah } from '../lib/format'

function formatReceiptDate(dateStr) {
  if (!dateStr) return '-'
  const parts = String(dateStr).slice(0, 10).split('-')
  if (parts.length !== 3) return dateStr
  return `${parts[2]}/${parts[1]}/${parts[0]}`
}

function getTypeBadge(type) {
  if (type === 'cross_transfer') {
    return {
      label: 'Transfer Lintas Ruang',
      cls: 'bg-indigo-100 text-indigo-700',
    }
  }
  if (type === 'transfer') {
    return { label: 'Transfer', cls: 'bg-sky-100 text-sky-700' }
  }
  if (type === 'income') {
    return { label: 'Pemasukan', cls: 'bg-emerald-100 text-emerald-700' }
  }
  return { label: 'Pengeluaran', cls: 'bg-rose-100 text-rose-700' }
}

function buildWhatsappText(receipt) {
  const lines = []
  const badge = getTypeBadge(receipt.type).label
  lines.push(`🧾 *Bukti Transaksi — My Life Manager*`)
  lines.push(`📌 *${receipt.title || 'Transaksi'}* (${badge})`)
  lines.push(`📅 Tanggal: ${formatReceiptDate(receipt.date)}`)
  lines.push(`💰 Nominal Total: *${formatRupiah(receipt.amount)}*`)

  if (receipt.fromWallet && receipt.toWallet) {
    lines.push(
      `🏦 Dari: ${receipt.fromWallet} → Ke: ${receipt.toWallet}${receipt.toSpaceName ? ` (${receipt.toSpaceName})` : ''}`,
    )
  } else if (receipt.fromWallet) {
    lines.push(`🏦 Dompet: ${receipt.fromWallet}`)
  }

  if (receipt.categoryName) {
    lines.push(`🏷️ Kategori: ${receipt.categoryName}`)
  }

  if (receipt.debtBreakdown) {
    const { regularAmount, debtAmount, debtPerson, isDebtPaidOff } =
      receipt.debtBreakdown
    lines.push('')
    lines.push(`📋 *Rincian Pembagian:*`)
    if (regularAmount > 0) {
      lines.push(`• Setor/Transfer Biasa: ${formatRupiah(regularAmount)}`)
    }
    lines.push(
      `• Cicilan Utang (${debtPerson}): ${formatRupiah(debtAmount)}${isDebtPaidOff ? ' ✅ Lunas!' : ''}`,
    )
  } else if (Array.isArray(receipt.items) && receipt.items.length > 0) {
    lines.push('')
    lines.push(`📋 *Rincian Item:*`)
    receipt.items.forEach((it) => {
      const qtyStr = Number(it.qty) > 1 ? `${it.qty}x ` : ''
      const amtStr = Number(it.amount) !== 0 ? ` — ${formatRupiah(it.amount)}` : ''
      lines.push(`• ${qtyStr}${it.name}${amtStr}`)
    })
  }

  if (
    typeof receipt.destBalanceAfter === 'number' &&
    !Number.isNaN(receipt.destBalanceAfter) &&
    receipt.toWallet
  ) {
    lines.push('')
    lines.push(
      `✨ Saldo *${receipt.toWallet}* sekarang: *${formatRupiah(receipt.destBalanceAfter)}*`,
    )
  }

  return lines.join('\n')
}

export default function TransactionReceiptModal({ isOpen, onClose, receipt }) {
  const cardRef = useRef(null)
  const [copied, setCopied] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const [toastMsg, setToastMsg] = useState('')

  if (!isOpen || !receipt) return null

  const badge = getTypeBadge(receipt.type)
  const summaryText = buildWhatsappText(receipt)

  const handleShareWhatsapp = () => {
    const encoded = encodeURIComponent(summaryText)
    window.open(`https://wa.me/?text=${encoded}`, '_blank', 'noopener,noreferrer')
  }

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(summaryText)
      setCopied(true)
      setToastMsg('Teks berhasil disalin!')
      setTimeout(() => {
        setCopied(false)
        setToastMsg('')
      }, 2200)
    } catch {
      setToastMsg('Gagal menyalin teks.')
    }
  }

  const handleShareImage = async () => {
    if (!cardRef.current || isExporting) return
    setIsExporting(true)
    setToastMsg('')
    try {
      const { default: html2canvas } = await import('html2canvas')
      const canvas = await html2canvas(cardRef.current, {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true,
      })

      const blob = await new Promise((resolve) =>
        canvas.toBlob(resolve, 'image/png'),
      )
      if (!blob) throw new Error('Gagal membuat gambar struk.')

      const fileName = `struk-${(receipt.title || 'transaksi')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 24)}-${receipt.date || 'today'}.png`
      const file = new File([blob], fileName, { type: 'image/png' })

      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `Bukti Transaksi - ${receipt.title || 'My Life Manager'}`,
          text: summaryText,
        })
      } else {
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = fileName
        document.body.appendChild(a)
        a.click()
        a.remove()
        URL.revokeObjectURL(url)
        setToastMsg('Gambar struk berhasil diunduh!')
        setTimeout(() => setToastMsg(''), 2400)
      }
    } catch (err) {
      if (err?.name !== 'AbortError') {
        setToastMsg('Gagal mengekspor gambar struk.')
      }
    } finally {
      setIsExporting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-900/60 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-slate-200 bg-slate-50 p-5 shadow-2xl sm:rounded-3xl safe-area-bottom dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Bukti Transaksi
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Kartu Struk Digital (selalu terang agar hasil PNG tajam & mudah dibaca) */}
        <div
          ref={cardRef}
          className="rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-xs"
        >
          {/* Header Struk */}
          <div className="flex items-center justify-between gap-2 border-b border-dashed border-slate-200 pb-3">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold text-white">
                M
              </div>
              <span className="text-xs font-bold tracking-tight text-slate-900">
                My Life Manager
              </span>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${badge.cls}`}
            >
              {badge.label}
            </span>
          </div>

          {/* Nominal & Judul */}
          <div className="py-4 text-center">
            <p className="text-xs font-semibold text-slate-500">
              {receipt.title || 'Transaksi'}
            </p>
            <p className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900">
              {formatRupiah(receipt.amount)}
            </p>
            <p className="mt-1 text-[11px] font-medium text-slate-400">
              {formatReceiptDate(receipt.date)}
            </p>
          </div>

          {/* Detail Dompet & Kategori */}
          <div className="space-y-2 border-t border-dashed border-slate-200 pt-3 text-xs">
            {receipt.fromWallet && receipt.toWallet ? (
              <div className="flex items-start justify-between gap-2">
                <span className="text-slate-500">Alur Dana</span>
                <span className="text-right font-semibold text-slate-800">
                  {receipt.fromWallet} &rarr; {receipt.toWallet}
                  {receipt.toSpaceName ? (
                    <span className="block text-[10px] font-medium text-indigo-600">
                      {receipt.toSpaceName}
                    </span>
                  ) : null}
                </span>
              </div>
            ) : receipt.fromWallet ? (
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Dompet</span>
                <span className="font-semibold text-slate-800">
                  {receipt.fromWallet}
                </span>
              </div>
            ) : null}

            {receipt.categoryName && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Kategori</span>
                <span className="font-semibold text-slate-800">
                  {receipt.categoryName}
                </span>
              </div>
            )}
          </div>

          {/* Rincian Pembagian Cicilan Utang */}
          {receipt.debtBreakdown && (
            <div className="mt-3 space-y-1.5 rounded-xl bg-amber-50 p-3 text-xs">
              <p className="text-[10px] font-bold tracking-wide text-amber-800 uppercase">
                Rincian Pembagian
              </p>
              {receipt.debtBreakdown.regularAmount > 0 && (
                <div className="flex items-center justify-between text-slate-700">
                  <span>Setor/Transfer Biasa</span>
                  <span className="font-semibold">
                    {formatRupiah(receipt.debtBreakdown.regularAmount)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between text-slate-700">
                <span className="inline-flex items-center gap-1">
                  <span>Cicilan Utang ({receipt.debtBreakdown.debtPerson})</span>
                  {receipt.debtBreakdown.isDebtPaidOff && (
                    <span className="rounded-full bg-emerald-600 px-1.5 py-0.2 text-[9px] font-bold text-white">
                      Lunas!
                    </span>
                  )}
                </span>
                <span className="font-semibold">
                  {formatRupiah(receipt.debtBreakdown.debtAmount)}
                </span>
              </div>
            </div>
          )}

          {/* Rincian Item Belanja */}
          {!receipt.debtBreakdown &&
            Array.isArray(receipt.items) &&
            receipt.items.length > 0 && (
              <div className="mt-3 space-y-1 rounded-xl bg-slate-50 p-3 text-xs">
                <p className="text-[10px] font-bold tracking-wide text-slate-500 uppercase">
                  Rincian Item ({receipt.items.length})
                </p>
                {receipt.items.map((it, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-2 text-[11px] text-slate-700"
                  >
                    <span className="truncate">
                      {Number(it.qty) > 1 ? `${it.qty}x ` : ''}
                      {it.name}
                    </span>
                    {Number(it.amount) !== 0 && (
                      <span className="shrink-0 font-semibold">
                        {formatRupiah(it.amount)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}

          {/* Highlight Saldo Terkini Dompet Tujuan */}
          {typeof receipt.destBalanceAfter === 'number' &&
            !Number.isNaN(receipt.destBalanceAfter) &&
            receipt.toWallet && (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs">
                <span className="font-medium text-emerald-800">
                  Saldo {receipt.toWallet} sekarang
                </span>
                <span className="font-extrabold text-emerald-700">
                  {formatRupiah(receipt.destBalanceAfter)}
                </span>
              </div>
            )}
        </div>

        {toastMsg && (
          <div className="mt-3 flex items-center justify-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>{toastMsg}</span>
          </div>
        )}

        {/* 3 Tombol Aksi */}
        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <button
            type="button"
            onClick={handleShareWhatsapp}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-500"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            <span>WhatsApp</span>
          </button>
          <button
            type="button"
            onClick={handleCopyText}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>{copied ? 'Disalin' : 'Salin Teks'}</span>
          </button>
          <button
            type="button"
            disabled={isExporting}
            onClick={handleShareImage}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60 dark:bg-indigo-600 dark:hover:bg-indigo-500"
          >
            {isExporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ImageIcon className="h-3.5 w-3.5" />
            )}
            <span>Share Gambar</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-2.5 w-full rounded-xl py-2 text-xs font-semibold text-slate-500 hover:bg-slate-200/60 dark:text-slate-400 dark:hover:bg-slate-800"
        >
          Tutup
        </button>
      </div>
    </div>
  )
}
