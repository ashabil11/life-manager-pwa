import { useState } from 'react'
import {
  AlertCircle,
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
      canvasBg: '#e0e7ff',
      canvasText: '#4338ca',
    }
  }
  if (type === 'transfer') {
    return {
      label: 'Transfer',
      cls: 'bg-sky-100 text-sky-700',
      canvasBg: '#e0f2fe',
      canvasText: '#0369a1',
    }
  }
  if (type === 'income') {
    return {
      label: 'Pemasukan',
      cls: 'bg-emerald-100 text-emerald-700',
      canvasBg: '#d1fae5',
      canvasText: '#047857',
    }
  }
  return {
    label: 'Pengeluaran',
    cls: 'bg-rose-100 text-rose-700',
    canvasBg: '#ffe4e6',
    canvasText: '#be123c',
  }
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
      const amtStr =
        Number(it.amount) !== 0 ? ` — ${formatRupiah(it.amount)}` : ''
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

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + w - radius, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius)
  ctx.lineTo(x + w, y + h - radius)
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h)
  ctx.lineTo(x + radius, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius)
  ctx.lineTo(x, y + radius)
  ctx.quadraticCurveTo(x, y, x + radius, y)
  ctx.closePath()
}

function drawDashedLine(ctx, x1, y, x2) {
  ctx.save()
  ctx.strokeStyle = '#e2e8f0'
  ctx.lineWidth = 2
  ctx.setLineDash([8, 6])
  ctx.beginPath()
  ctx.moveTo(x1, y)
  ctx.lineTo(x2, y)
  ctx.stroke()
  ctx.restore()
}

function truncateText(ctx, text, maxWidth) {
  const str = String(text || '')
  if (ctx.measureText(str).width <= maxWidth) return str
  let out = str
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1)
  }
  return `${out}…`
}

async function renderReceiptToPngBlob(receipt) {
  const W = 800
  const PAD = 48
  const INNER_W = W - PAD * 2
  const badge = getTypeBadge(receipt.type)
  const items = Array.isArray(receipt.items) ? receipt.items : []
  const hasDebtBox = Boolean(receipt.debtBreakdown)
  const hasItemsBox = !hasDebtBox && items.length > 0
  const hasDestBal =
    typeof receipt.destBalanceAfter === 'number' &&
    !Number.isNaN(receipt.destBalanceAfter) &&
    Boolean(receipt.toWallet)

  // Hitung tinggi canvas dinamis
  let H = 410
  if (receipt.fromWallet || receipt.toWallet) H += 64
  if (receipt.toSpaceName) H += 24
  if (receipt.categoryName) H += 44
  if (hasDebtBox) {
    H += 135 + (receipt.debtBreakdown.regularAmount > 0 ? 40 : 0)
  }
  if (hasItemsBox) {
    H += 90 + Math.min(items.length, 15) * 38
  }
  if (hasDestBal) H += 96
  H += 44

  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D tidak didukung browser ini.')

  // Background luar lembut
  ctx.fillStyle = '#f1f5f9'
  ctx.fillRect(0, 0, W, H)

  // Kartu struk putih
  drawRoundedRect(ctx, 24, 24, W - 48, H - 48, 32)
  ctx.fillStyle = '#ffffff'
  ctx.fill()
  ctx.strokeStyle = '#e2e8f0'
  ctx.lineWidth = 2
  ctx.stroke()

  let y = 70

  // Header: Logo kotak M + My Life Manager + Badge Tipe
  drawRoundedRect(ctx, PAD, y - 24, 44, 44, 12)
  ctx.fillStyle = '#0f172a'
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 24px system-ui, -apple-system, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('M', PAD + 22, y - 1)

  ctx.textAlign = 'left'
  ctx.fillStyle = '#0f172a'
  ctx.font = 'bold 22px system-ui, -apple-system, sans-serif'
  ctx.fillText('My Life Manager', PAD + 58, y - 1)

  ctx.font = 'bold 17px system-ui, -apple-system, sans-serif'
  const badgeW = ctx.measureText(badge.label).width + 32
  drawRoundedRect(ctx, W - PAD - badgeW, y - 18, badgeW, 34, 17)
  ctx.fillStyle = badge.canvasBg
  ctx.fill()
  ctx.fillStyle = badge.canvasText
  ctx.textAlign = 'center'
  ctx.fillText(badge.label, W - PAD - badgeW / 2, y)

  y += 42
  drawDashedLine(ctx, PAD, y, W - PAD)
  y += 48

  // Judul, Nominal Besar, Tanggal
  ctx.textAlign = 'center'
  ctx.fillStyle = '#64748b'
  ctx.font = '600 22px system-ui, -apple-system, sans-serif'
  ctx.fillText(truncateText(ctx, receipt.title || 'Transaksi', INNER_W), W / 2, y)

  y += 56
  ctx.fillStyle = '#0f172a'
  ctx.font = '800 46px system-ui, -apple-system, sans-serif'
  ctx.fillText(formatRupiah(receipt.amount), W / 2, y)

  y += 38
  ctx.fillStyle = '#94a3b8'
  ctx.font = '500 19px system-ui, -apple-system, sans-serif'
  ctx.fillText(formatReceiptDate(receipt.date), W / 2, y)

  y += 40
  drawDashedLine(ctx, PAD, y, W - PAD)
  y += 38

  // Alur Dana / Dompet
  if (receipt.fromWallet && receipt.toWallet) {
    ctx.textAlign = 'left'
    ctx.fillStyle = '#64748b'
    ctx.font = '500 20px system-ui, -apple-system, sans-serif'
    ctx.fillText('Alur Dana', PAD, y)

    ctx.textAlign = 'right'
    ctx.fillStyle = '#0f172a'
    ctx.font = '700 20px system-ui, -apple-system, sans-serif'
    ctx.fillText(
      truncateText(ctx, `${receipt.fromWallet} → ${receipt.toWallet}`, INNER_W - 150),
      W - PAD,
      y,
    )
    y += 30
    if (receipt.toSpaceName) {
      ctx.fillStyle = '#4f46e5'
      ctx.font = '600 17px system-ui, -apple-system, sans-serif'
      ctx.fillText(receipt.toSpaceName, W - PAD, y)
      y += 28
    }
  } else if (receipt.fromWallet) {
    ctx.textAlign = 'left'
    ctx.fillStyle = '#64748b'
    ctx.font = '500 20px system-ui, -apple-system, sans-serif'
    ctx.fillText('Dompet', PAD, y)

    ctx.textAlign = 'right'
    ctx.fillStyle = '#0f172a'
    ctx.font = '700 20px system-ui, -apple-system, sans-serif'
    ctx.fillText(receipt.fromWallet, W - PAD, y)
    y += 38
  }

  if (receipt.categoryName) {
    ctx.textAlign = 'left'
    ctx.fillStyle = '#64748b'
    ctx.font = '500 20px system-ui, -apple-system, sans-serif'
    ctx.fillText('Kategori', PAD, y)

    ctx.textAlign = 'right'
    ctx.fillStyle = '#0f172a'
    ctx.font = '700 20px system-ui, -apple-system, sans-serif'
    ctx.fillText(receipt.categoryName, W - PAD, y)
    y += 38
  }

  // Kotak Rincian Pembagian (Cicilan Utang)
  if (hasDebtBox) {
    const db = receipt.debtBreakdown
    const boxH = 104 + (db.regularAmount > 0 ? 40 : 0)
    y += 8
    drawRoundedRect(ctx, PAD, y, INNER_W, boxH, 18)
    ctx.fillStyle = '#fef3c7'
    ctx.fill()
    ctx.strokeStyle = '#fde68a'
    ctx.lineWidth = 2
    ctx.stroke()

    let by = y + 32
    ctx.textAlign = 'left'
    ctx.fillStyle = '#92400e'
    ctx.font = '700 16px system-ui, -apple-system, sans-serif'
    ctx.fillText('RINCIAN PEMBAGIAN', PAD + 22, by)

    by += 36
    if (db.regularAmount > 0) {
      ctx.fillStyle = '#1e293b'
      ctx.font = '500 19px system-ui, -apple-system, sans-serif'
      ctx.fillText('Setor/Transfer Biasa', PAD + 22, by)
      ctx.textAlign = 'right'
      ctx.font = '700 19px system-ui, -apple-system, sans-serif'
      ctx.fillText(formatRupiah(db.regularAmount), W - PAD - 22, by)
      by += 38
    }

    ctx.textAlign = 'left'
    ctx.fillStyle = '#1e293b'
    ctx.font = '500 19px system-ui, -apple-system, sans-serif'
    const debtLabel = `Cicilan Utang (${db.debtPerson})${db.isDebtPaidOff ? ' [LUNAS]' : ''}`
    ctx.fillText(truncateText(ctx, debtLabel, INNER_W - 220), PAD + 22, by)
    ctx.textAlign = 'right'
    ctx.font = '700 19px system-ui, -apple-system, sans-serif'
    ctx.fillText(formatRupiah(db.debtAmount), W - PAD - 22, by)

    y += boxH + 16
  }

  // Kotak Rincian Item
  if (hasItemsBox) {
    const visibleItems = items.slice(0, 15)
    const boxH = 64 + visibleItems.length * 36
    y += 8
    drawRoundedRect(ctx, PAD, y, INNER_W, boxH, 18)
    ctx.fillStyle = '#f8fafc'
    ctx.fill()
    ctx.strokeStyle = '#e2e8f0'
    ctx.lineWidth = 2
    ctx.stroke()

    let iy = y + 32
    ctx.textAlign = 'left'
    ctx.fillStyle = '#475569'
    ctx.font = '700 16px system-ui, -apple-system, sans-serif'
    ctx.fillText(`RINCIAN ITEM (${items.length})`, PAD + 22, iy)

    iy += 34
    visibleItems.forEach((it) => {
      const qtyStr = Number(it.qty) > 1 ? `${it.qty}x ` : ''
      ctx.textAlign = 'left'
      ctx.fillStyle = '#1e293b'
      ctx.font = '500 18px system-ui, -apple-system, sans-serif'
      ctx.fillText(
        truncateText(ctx, `${qtyStr}${it.name}`, INNER_W - 200),
        PAD + 22,
        iy,
      )
      if (Number(it.amount) !== 0) {
        ctx.textAlign = 'right'
        ctx.font = '700 18px system-ui, -apple-system, sans-serif'
        ctx.fillText(formatRupiah(it.amount), W - PAD - 22, iy)
      }
      iy += 36
    })
    y += boxH + 16
  }

  // Highlight Saldo Terkini Dompet Tujuan
  if (hasDestBal) {
    y += 6
    drawRoundedRect(ctx, PAD, y, INNER_W, 68, 18)
    ctx.fillStyle = '#ecfdf5'
    ctx.fill()
    ctx.strokeStyle = '#a7f3d0'
    ctx.lineWidth = 2
    ctx.stroke()

    ctx.textAlign = 'left'
    ctx.fillStyle = '#065f46'
    ctx.font = '600 19px system-ui, -apple-system, sans-serif'
    ctx.fillText(
      truncateText(ctx, `Saldo ${receipt.toWallet} sekarang`, INNER_W - 230),
      PAD + 22,
      y + 35,
    )
    ctx.textAlign = 'right'
    ctx.fillStyle = '#047857'
    ctx.font = '800 22px system-ui, -apple-system, sans-serif'
    ctx.fillText(formatRupiah(receipt.destBalanceAfter), W - PAD - 22, y + 35)
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) reject(new Error('Gagal mengonversi struk ke PNG.'))
      else resolve(blob)
    }, 'image/png')
  })
}

function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function TransactionReceiptModal({ isOpen, onClose, receipt }) {
  const [copied, setCopied] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const [toast, setToast] = useState(null)

  if (!isOpen || !receipt) return null

  const badge = getTypeBadge(receipt.type)
  const summaryText = buildWhatsappText(receipt)

  const showToast = (type, message) => {
    setToast({ type, message })
    setTimeout(() => setToast(null), 2600)
  }

  const handleShareWhatsapp = () => {
    const encoded = encodeURIComponent(summaryText)
    window.open(
      `https://wa.me/?text=${encoded}`,
      '_blank',
      'noopener,noreferrer',
    )
  }

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(summaryText)
      setCopied(true)
      showToast('success', 'Teks berhasil disalin!')
      setTimeout(() => setCopied(false), 2200)
    } catch {
      showToast('error', 'Gagal menyalin teks.')
    }
  }

  const handleShareImage = async () => {
    if (isExporting) return
    setIsExporting(true)
    setToast(null)
    try {
      const blob = await renderReceiptToPngBlob(receipt)
      const fileName = `struk-${(receipt.title || 'transaksi')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 24)}-${receipt.date || 'today'}.png`
      const file = new File([blob], fileName, { type: 'image/png' })

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            files: [file],
            title: `Bukti Transaksi - ${receipt.title || 'My Life Manager'}`,
            text: summaryText,
          })
        } catch (shareErr) {
          if (shareErr?.name === 'AbortError') return
          // Fallback otomatis ke download jika navigator.share ditolak browser
          downloadBlob(blob, fileName)
          showToast('success', 'Gambar struk berhasil diunduh!')
        }
      } else {
        downloadBlob(blob, fileName)
        showToast('success', 'Gambar struk berhasil diunduh!')
      }
    } catch {
      showToast('error', 'Gagal membuat gambar struk.')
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

        {/* Kartu Struk Digital */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-xs">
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
                <span className="text-right font-semibold text-slate-900">
                  {receipt.fromWallet} &rarr; {receipt.toWallet}
                  {receipt.toSpaceName ? (
                    <span className="block text-[10px] font-semibold text-indigo-600">
                      {receipt.toSpaceName}
                    </span>
                  ) : null}
                </span>
              </div>
            ) : receipt.fromWallet ? (
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Dompet</span>
                <span className="font-semibold text-slate-900">
                  {receipt.fromWallet}
                </span>
              </div>
            ) : null}

            {receipt.categoryName && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Kategori</span>
                <span className="font-semibold text-slate-900">
                  {receipt.categoryName}
                </span>
              </div>
            )}
          </div>

          {/* Rincian Pembagian Cicilan Utang (Kontras Tinggi) */}
          {receipt.debtBreakdown && (
            <div className="mt-3 space-y-1.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs">
              <p className="text-[10px] font-bold tracking-wide text-amber-900 uppercase">
                Rincian Pembagian
              </p>
              {receipt.debtBreakdown.regularAmount > 0 && (
                <div className="flex items-center justify-between text-slate-900">
                  <span className="font-medium">Setor/Transfer Biasa</span>
                  <span className="font-bold">
                    {formatRupiah(receipt.debtBreakdown.regularAmount)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between text-slate-900">
                <span className="inline-flex items-center gap-1 font-medium">
                  <span>Cicilan Utang ({receipt.debtBreakdown.debtPerson})</span>
                  {receipt.debtBreakdown.isDebtPaidOff && (
                    <span className="rounded-full bg-emerald-600 px-1.5 py-0.2 text-[9px] font-bold text-white">
                      Lunas!
                    </span>
                  )}
                </span>
                <span className="font-bold">
                  {formatRupiah(receipt.debtBreakdown.debtAmount)}
                </span>
              </div>
            </div>
          )}

          {/* Rincian Item Belanja */}
          {!receipt.debtBreakdown &&
            Array.isArray(receipt.items) &&
            receipt.items.length > 0 && (
              <div className="mt-3 space-y-1 rounded-xl border border-slate-200/80 bg-slate-50 p-3 text-xs">
                <p className="text-[10px] font-bold tracking-wide text-slate-600 uppercase">
                  Rincian Item ({receipt.items.length})
                </p>
                {receipt.items.map((it, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-2 text-[11px] text-slate-900"
                  >
                    <span className="truncate font-medium">
                      {Number(it.qty) > 1 ? `${it.qty}x ` : ''}
                      {it.name}
                    </span>
                    {Number(it.amount) !== 0 && (
                      <span className="shrink-0 font-bold">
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
                <span className="font-semibold text-emerald-900">
                  Saldo {receipt.toWallet} sekarang
                </span>
                <span className="font-extrabold text-emerald-700">
                  {formatRupiah(receipt.destBalanceAfter)}
                </span>
              </div>
            )}
        </div>

        {/* Toast Success / Error */}
        {toast && (
          <div
            role={toast.type === 'error' ? 'alert' : 'status'}
            className={`mt-3 flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${
              toast.type === 'error'
                ? 'border-red-500/30 bg-red-500/15 text-red-600 dark:text-red-400'
                : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
            }`}
          >
            {toast.type === 'error' ? (
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            )}
            <span>{toast.message}</span>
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
