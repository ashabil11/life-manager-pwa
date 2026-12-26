import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { formatRupiah, formatShortDate } from './format'

export function generateMonthlyPdfReport({
  monthKey,
  monthLabel,
  totalIncome = 0,
  totalExpense = 0,
  netCashflow = 0,
  walletsSummary = [],
  categoryRows = [],
  transactionRows = [],
}) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const pageWidth = doc.internal.pageSize.getWidth()
  const printDate = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

  // Header
  doc.setFillColor(15, 23, 42) // slate-900
  doc.rect(0, 0, pageWidth, 28, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFontSize(15)
  doc.setFont('helvetica', 'bold')
  doc.text('Laporan Keuangan - My Life Manager', 14, 13)

  doc.setFontSize(9.5)
  doc.setFont('helvetica', 'normal')
  doc.text(`Periode: ${monthLabel || monthKey}`, 14, 21)
  doc.text(`Tanggal Cetak: ${printDate}`, pageWidth - 14, 21, {
    align: 'right',
  })

  let currentY = 36

  // 1. Ringkasan Arus Kas
  doc.setTextColor(15, 23, 42)
  doc.setFontSize(11)
  doc.setFont('helvetica', 'bold')
  doc.text('1. Ringkasan Arus Kas', 14, currentY)
  currentY += 3

  autoTable(doc, {
    startY: currentY,
    head: [['Indikator', 'Nominal']],
    body: [
      ['Total Pemasukan', formatRupiah(totalIncome)],
      ['Total Pengeluaran', formatRupiah(totalExpense)],
      [
        'Selisih Bersih (Net Cashflow)',
        `${netCashflow >= 0 ? '+' : ''}${formatRupiah(netCashflow)}`,
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 9 },
    bodyStyles: { fontSize: 9 },
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } },
    margin: { left: 14, right: 14 },
  })

  currentY = doc.lastAutoTable.finalY + 8

  // 2. Saldo Akhir per Dompet Aktif
  if (walletsSummary.length > 0) {
    doc.setFontSize(11)
    doc.setFont('helvetica', 'bold')
    doc.text('2. Saldo Akhir per Dompet Aktif', 14, currentY)
    currentY += 3

    autoTable(doc, {
      startY: currentY,
      head: [['Nama Dompet', 'Saldo Akhir']],
      body: walletsSummary.map((w) => [w.name, formatRupiah(w.balance)]),
      theme: 'grid',
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 9 },
      bodyStyles: { fontSize: 9 },
      columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } },
      margin: { left: 14, right: 14 },
    })

    currentY = doc.lastAutoTable.finalY + 8
  }

  // 3. Rincian Pengeluaran per Kategori
  doc.setFontSize(11)
  doc.setFont('helvetica', 'bold')
  doc.text('3. Rincian Pengeluaran per Kategori', 14, currentY)
  currentY += 3

  autoTable(doc, {
    startY: currentY,
    head: [['Kategori', 'Jumlah Transaksi', 'Total', 'Persentase']],
    body:
      categoryRows.length > 0
        ? categoryRows.map((c) => [
            c.name,
            String(c.count),
            formatRupiah(c.total),
            `${c.percentage}%`,
          ])
        : [['Belum ada pengeluaran pada periode ini', '-', '-', '-']],
    theme: 'striped',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 9 },
    bodyStyles: { fontSize: 8.5 },
    columnStyles: {
      1: { halign: 'center' },
      2: { halign: 'right' },
      3: { halign: 'right' },
    },
    margin: { left: 14, right: 14 },
  })

  currentY = doc.lastAutoTable.finalY + 8

  // 4. Daftar Transaksi Bulan Tersebut
  doc.setFontSize(11)
  doc.setFont('helvetica', 'bold')
  doc.text('4. Daftar Transaksi', 14, currentY)
  currentY += 3

  autoTable(doc, {
    startY: currentY,
    head: [['Tanggal', 'Kategori', 'Dompet', 'Catatan', 'Tipe', 'Nominal']],
    body:
      transactionRows.length > 0
        ? transactionRows.map((t) => [
            formatShortDate(t.date),
            t.category,
            t.wallet,
            t.note || '-',
            t.typeLabel,
            formatRupiah(t.amount),
          ])
        : [['-', 'Belum ada transaksi pada periode ini', '-', '-', '-', '-']],
    theme: 'striped',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8 },
    columnStyles: {
      5: { halign: 'right', fontStyle: 'bold' },
    },
    margin: { left: 14, right: 14 },
  })

  const safeMonthKey = monthKey || 'semua'
  doc.save(`Laporan-Keuangan-${safeMonthKey}.pdf`)
}
