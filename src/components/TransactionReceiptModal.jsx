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

function wrapTextLines(ctx, text, maxWidth, maxLines = 3) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return ['Transaksi']
  const lines = []
  let current = words[0]
  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate
    } else {
      lines.push(current)
      current = words[i]
      if (lines.length === maxLines - 1) {
        const rest = [current, ...words.slice(i + 1)].join(' ')
        lines.push(truncateText(ctx, rest, maxWidth))
        return lines
      }
    }
  }
  lines.push(truncateText(ctx, current, maxWidth))
  return lines
}

async function renderReceiptToPngBlob(receipt) {
  const W = 900
  const OUTER_PAD = 36
  const CARD_X = OUTER_PAD
  const CARD_Y = OUTER_PAD
  const CARD_W = W - OUTER_PAD * 2
  const PAD = CARD_X + 44
  const INNER_W = W - PAD * 2
  const FONT_FAMILY = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'

  const badge = getTypeBadge(receipt.type)
  const badgeBg =
    receipt.type === 'cross_transfer'
      ? '#3B82F6'
      : receipt.type === 'transfer'
        ? '#0284C7'
        : receipt.type === 'income'
          ? '#10B981'
          : '#E11D48'

  const items = Array.isArray(receipt.items) ? receipt.items : []
  const hasDebtBox = Boolean(receipt.debtBreakdown)
  const hasItemsBox = !hasDebtBox && items.length > 0
  const hasDestBal =
    typeof receipt.destBalanceAfter === 'number' &&
    !Number.isNaN(receipt.destBalanceAfter) &&
    Boolean(receipt.toWallet)

  // Ukur jumlah baris judul terlebih dahulu agar tinggi dinamis akurat
  const measureCanvas = document.createElement('canvas')
  const measureCtx = measureCanvas.getContext('2d')
  if (!measureCtx) throw new Error('Canvas 2D tidak didukung browser ini.')
  measureCtx.font = `600 28px ${FONT_FAMILY}`
  const titleLines = wrapTextLines(
    measureCtx,
    receipt.title || 'Transaksi',
    INNER_W,
    3,
  )
  const extraTitleH = Math.max(0, titleLines.length - 1) * 36

  // Hitung tinggi canvas secara dinamis agar tidak pernah terpotong
  let contentH = 420 + extraTitleH // Header + Judul (wrapped) + Nominal 60px + Tanggal + divider
  if (receipt.fromWallet && receipt.toWallet) {
    contentH += receipt.toSpaceName ? 88 : 54
  } else if (receipt.fromWallet) {
    contentH += 54
  }
  if (receipt.categoryName) contentH += 46
  if (hasDebtBox) {
    const db = receipt.debtBreakdown
    contentH += 20 + 118 + (db.regularAmount > 0 ? 44 : 0) + 20
  }
  if (hasItemsBox) {
    const visibleCount = Math.min(items.length, 15)
    contentH += 20 + 78 + visibleCount * 40 + 20
  }
  if (hasDestBal) {
    contentH += 16 + 80 + 16
  }
  contentH += 72 // Footer + padding bawah 48px

  const H = OUTER_PAD * 2 + contentH
  const CARD_H = H - OUTER_PAD * 2

  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D tidak didukung browser ini.')

  // 1. Background luar gelap elegan (#0F172A)
  ctx.fillStyle = '#0F172A'
  ctx.fillRect(0, 0, W, H)

  // 2. Kartu utama (#1E293B) dengan border (#334155) dan sudut radius 24
  drawRoundedRect(ctx, CARD_X, CARD_Y, CARD_W, CARD_H, 24)
  ctx.fillStyle = '#1E293B'
  ctx.fill()
  ctx.strokeStyle = '#334155'
  ctx.lineWidth = 2
  ctx.stroke()

  let y = CARD_Y + 62

  // 3. Header: Kiri badge "M" + "My Life Manager", Kanan pill tipe transaksi
  drawRoundedRect(ctx, PAD, y - 24, 48, 48, 14)
  ctx.fillStyle = '#10B981'
  ctx.fill()
  ctx.fillStyle = '#FFFFFF'
  ctx.font = `800 26px ${FONT_FAMILY}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('M', PAD + 24, y + 1)

  ctx.textAlign = 'left'
  ctx.fillStyle = '#F8FAFC'
  ctx.font = `700 24px ${FONT_FAMILY}`
  ctx.fillText('My Life Manager', PAD + 64, y)

  ctx.font = `700 18px ${FONT_FAMILY}`
  const badgeW = ctx.measureText(badge.label).width + 36
  drawRoundedRect(ctx, W - PAD - badgeW, y - 20, badgeW, 40, 20)
  ctx.fillStyle = badgeBg
  ctx.fill()
  ctx.fillStyle = '#FFFFFF'
  ctx.textAlign = 'center'
  ctx.fillText(badge.label, W - PAD - badgeW / 2, y + 1)

  y += 48
  // Garis pemisah tipis horizontal #334155
  ctx.strokeStyle = '#334155'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(PAD, y)
  ctx.lineTo(W - PAD, y)
  ctx.stroke()

  // 4. Bagian Tengah (Rata Tengah): Judul (word-wrap), Nominal 60px, Tanggal
  y += 52
  ctx.textAlign = 'center'
  ctx.fillStyle = '#94A3B8'
  ctx.font = `600 28px ${FONT_FAMILY}`
  titleLines.forEach((line, idx) => {
    ctx.fillText(line, W / 2, y + idx * 36)
  })
  y += extraTitleH

  y += 72
  ctx.fillStyle = '#FFFFFF'
  ctx.font = `800 60px ${FONT_FAMILY}`
  ctx.fillText(formatRupiah(receipt.amount), W / 2, y)

  y += 48
  ctx.fillStyle = '#94A3B8'
  ctx.font = `500 24px ${FONT_FAMILY}`
  ctx.fillText(formatReceiptDate(receipt.date), W / 2, y)

  y += 44
  ctx.strokeStyle = '#334155'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(PAD, y)
  ctx.lineTo(W - PAD, y)
  ctx.stroke()

  // 5. Baris Alur Dana & Kategori (2 Kolom)
  y += 40
  if (receipt.fromWallet && receipt.toWallet) {
    ctx.textAlign = 'left'
    ctx.fillStyle = '#94A3B8'
    ctx.font = `500 22px ${FONT_FAMILY}`
    ctx.fillText('Alur Dana', PAD, y)

    ctx.textAlign = 'right'
    ctx.fillStyle = '#F8FAFC'
    ctx.font = `700 22px ${FONT_FAMILY}`
    ctx.fillText(
      truncateText(
        ctx,
        `${receipt.fromWallet} → ${receipt.toWallet}`,
        INNER_W - 150,
      ),
      W - PAD,
      y,
    )
    y += 32
    if (receipt.toSpaceName) {
      ctx.fillStyle = '#60A5FA'
      ctx.font = `600 19px ${FONT_FAMILY}`
      ctx.fillText(receipt.toSpaceName, W - PAD, y)
      y += 34
    } else {
      y += 14
    }
  } else if (receipt.fromWallet) {
    ctx.textAlign = 'left'
    ctx.fillStyle = '#94A3B8'
    ctx.font = `500 22px ${FONT_FAMILY}`
    ctx.fillText('Dompet', PAD, y)

    ctx.textAlign = 'right'
    ctx.fillStyle = '#F8FAFC'
    ctx.font = `700 22px ${FONT_FAMILY}`
    ctx.fillText(receipt.fromWallet, W - PAD, y)
    y += 46
  }

  if (receipt.categoryName) {
    ctx.textAlign = 'left'
    ctx.fillStyle = '#94A3B8'
    ctx.font = `500 22px ${FONT_FAMILY}`
    ctx.fillText('Kategori', PAD, y)

    ctx.textAlign = 'right'
    ctx.fillStyle = '#F8FAFC'
    ctx.font = `700 22px ${FONT_FAMILY}`
    ctx.fillText(receipt.categoryName, W - PAD, y)
    y += 46
  }

  // 6. Kotak Rincian Pembagian (#263248, radius 16, padding 24px)
  if (hasDebtBox) {
    const db = receipt.debtBreakdown
    const boxH = 118 + (db.regularAmount > 0 ? 44 : 0)
    y += 10
    drawRoundedRect(ctx, PAD, y, INNER_W, boxH, 16)
    ctx.fillStyle = '#263248'
    ctx.fill()

    let by = y + 36
    ctx.textAlign = 'left'
    ctx.fillStyle = '#F59E0B'
    ctx.font = `700 20px ${FONT_FAMILY}`
    ctx.fillText('RINCIAN PEMBAGIAN', PAD + 24, by)

    by += 40
    if (db.regularAmount > 0) {
      ctx.textAlign = 'left'
      ctx.fillStyle = '#CBD5E1'
      ctx.font = `500 21px ${FONT_FAMILY}`
      ctx.fillText('Setor/Transfer Biasa', PAD + 24, by)

      ctx.textAlign = 'right'
      ctx.fillStyle = '#F8FAFC'
      ctx.font = `700 21px ${FONT_FAMILY}`
      ctx.fillText(formatRupiah(db.regularAmount), W - PAD - 24, by)
      by += 44
    }

    ctx.textAlign = 'left'
    ctx.fillStyle = '#CBD5E1'
    ctx.font = `500 21px ${FONT_FAMILY}`
    const debtLabel = `Cicilan Utang (${db.debtPerson})`
    const truncatedDebtLabel = truncateText(ctx, debtLabel, INNER_W - 310)
    ctx.fillText(truncatedDebtLabel, PAD + 24, by)

    if (db.isDebtPaidOff) {
      const labelW = ctx.measureText(truncatedDebtLabel).width
      const pillX = PAD + 24 + labelW + 12
      drawRoundedRect(ctx, pillX, by - 14, 76, 28, 14)
      ctx.fillStyle = '#10B981'
      ctx.fill()
      ctx.fillStyle = '#FFFFFF'
      ctx.font = `700 15px ${FONT_FAMILY}`
      ctx.textAlign = 'center'
      ctx.fillText('Lunas!', pillX + 38, by + 1)
    }

    ctx.textAlign = 'right'
    ctx.fillStyle = '#F8FAFC'
    ctx.font = `700 21px ${FONT_FAMILY}`
    ctx.fillText(formatRupiah(db.debtAmount), W - PAD - 24, by)

    y += boxH + 20
  }

  // 7. Kotak Rincian Item (#263248, radius 16, padding 24px)
  if (hasItemsBox) {
    const visibleItems = items.slice(0, 15)
    const boxH = 78 + visibleItems.length * 40
    y += 10
    drawRoundedRect(ctx, PAD, y, INNER_W, boxH, 16)
    ctx.fillStyle = '#263248'
    ctx.fill()

    let iy = y + 36
    ctx.textAlign = 'left'
    ctx.fillStyle = '#38BDF8'
    ctx.font = `700 20px ${FONT_FAMILY}`
    ctx.fillText(`RINCIAN ITEM (${items.length})`, PAD + 24, iy)

    iy += 38
    visibleItems.forEach((it) => {
      const qtyStr = Number(it.qty) > 1 ? `${it.qty}x ` : ''
      ctx.textAlign = 'left'
      ctx.fillStyle = '#E2E8F0'
      ctx.font = `500 20px ${FONT_FAMILY}`
      ctx.fillText(
        truncateText(ctx, `${qtyStr}${it.name}`, INNER_W - 220),
        PAD + 24,
        iy,
      )
      if (Number(it.amount) !== 0) {
        ctx.textAlign = 'right'
        ctx.fillStyle = '#F8FAFC'
        ctx.font = `700 20px ${FONT_FAMILY}`
        ctx.fillText(formatRupiah(it.amount), W - PAD - 24, iy)
      }
      iy += 40
    })

    y += boxH + 20
  }

  // 8. Kotak Highlight Saldo Terkini (#064E3B + border #10B981, radius 16)
  if (hasDestBal) {
    y += 8
    drawRoundedRect(ctx, PAD, y, INNER_W, 80, 16)
    ctx.fillStyle = '#064E3B'
    ctx.fill()
    ctx.strokeStyle = '#10B981'
    ctx.lineWidth = 2
    ctx.stroke()

    ctx.textAlign = 'left'
    ctx.fillStyle = '#A7F3D0'
    ctx.font = `600 21px ${FONT_FAMILY}`
    ctx.fillText(
      truncateText(ctx, `Saldo ${receipt.toWallet} sekarang`, INNER_W - 260),
      PAD + 24,
      y + 41,
    )
    ctx.textAlign = 'right'
    ctx.fillStyle = '#FFFFFF'
    ctx.font = `800 24px ${FONT_FAMILY}`
    ctx.fillText(formatRupiah(receipt.destBalanceAfter), W - PAD - 24, y + 41)
    y += 96
  }

  // 9. Footer rata tengah
  ctx.textAlign = 'center'
  ctx.fillStyle = '#64748B'
  ctx.font = `500 18px ${FONT_FAMILY}`
  ctx.fillText('Dicatat otomatis via My Life Manager', W / 2, H - OUTER_PAD - 30)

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
