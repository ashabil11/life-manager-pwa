import { useEffect, useMemo, useState } from 'react'
import {
  Camera,
  Check,
  Copy,
  Loader2,
  Plus,
  Receipt,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import { getWorkspaceFields } from '../context/WorkspaceContext'
import { formatNumberInput, formatRupiah } from '../lib/format'
import { supabase } from '../lib/supabase'

function compressImageToDataUrl(file, maxWidth = 1280, quality = 0.75) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const objUrl = URL.createObjectURL(file)
    img.onload = () => {
      URL.revokeObjectURL(objUrl)
      const scale = img.width > maxWidth ? maxWidth / img.width : 1
      const w = Math.round(img.width * scale)
      const h = Math.round(img.height * scale)
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      ctx.drawImage(img, 0, 0, w, h)
      resolve(canvas.toDataURL('image/jpeg', quality))
    }
    img.onerror = () => {
      URL.revokeObjectURL(objUrl)
      reject(new Error('Gagal memproses gambar struk.'))
    }
    img.src = objUrl
  })
}

export default function SplitBillItemModal({
  isOpen,
  onClose,
  userId,
  activeWorkspace,
  onSaved,
}) {
  const [title, setTitle] = useState('')
  const [participants, setParticipants] = useState(['Saya'])
  const [newPersonName, setNewPersonName] = useState('')
  const [items, setItems] = useState([])
  const [taxAmount, setTaxAmount] = useState('')
  const [serviceAmount, setServiceAmount] = useState('')
  const [deliveryAmount, setDeliveryAmount] = useState('')
  const [discountAmount, setDiscountAmount] = useState('')
  const [isScanning, setIsScanning] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [copiedWa, setCopiedWa] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    if (!isOpen) return
    setTitle('')
    setParticipants(['Saya'])
    setNewPersonName('')
    setItems([
      {
        id: 'init-1',
        name: '',
        price: '',
        assignees: ['Saya'],
      },
    ])
    setTaxAmount('')
    setServiceAmount('')
    setDeliveryAmount('')
    setDiscountAmount('')
    setCopiedWa(false)
    setErrorMessage('')
  }, [isOpen])

  const handleAddPerson = () => {
    const trimmed = newPersonName.trim()
    if (!trimmed) return
    if (
      participants.some((p) => p.toLowerCase() === trimmed.toLowerCase())
    ) {
      setNewPersonName('')
      return
    }
    setParticipants((prev) => [...prev, trimmed])
    setNewPersonName('')
  }

  const handleRemovePerson = (person) => {
    if (person === 'Saya') return
    setParticipants((prev) => prev.filter((p) => p !== person))
    setItems((prev) =>
      prev.map((it) => ({
        ...it,
        assignees: it.assignees.filter((a) => a !== person),
      })),
    )
  }

  const handleScanReceiptFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || isScanning) return
    setIsScanning(true)
    setErrorMessage('')
    try {
      const imageBase64 = await compressImageToDataUrl(file, 1280, 0.75)
      const res = await fetch('/api/ai/scan-receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64, mimeType: 'image/jpeg' }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data?.error || 'Gagal memindai struk dengan AI.')
      }
      if (data.merchant) {
        setTitle((prev) => prev || data.merchant)
      }
      if (Array.isArray(data.items) && data.items.length > 0) {
        let detectedDiscount = 0
        const positiveItems = []
        data.items.forEach((it, idx) => {
          const p = Math.round(Number(it.price ?? it.amount) || 0)
          if (p < 0) {
            detectedDiscount += Math.abs(p)
          } else if (p > 0) {
            positiveItems.push({
              id: `scan-${Date.now()}-${idx}`,
              name: it.qty > 1 ? `${it.name} ×${it.qty}` : it.name,
              price: String(p),
              assignees: ['Saya'],
            })
          }
        })
        if (positiveItems.length > 0) {
          setItems(positiveItems)
        }
        if (detectedDiscount > 0) {
          setDiscountAmount(String(detectedDiscount))
        }
      }
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal memindai struk.')
    } finally {
      setIsScanning(false)
    }
  }

  const toggleItemAssignee = (itemId, person) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== itemId) return it
        const exists = it.assignees.includes(person)
        return {
          ...it,
          assignees: exists
            ? it.assignees.filter((a) => a !== person)
            : [...it.assignees, person],
        }
      }),
    )
  }

  // Perhitungan proporsional per orang
  const calculation = useMemo(() => {
    const subtotals = new Map()
    const itemBreakdowns = new Map()
    for (const p of participants) {
      subtotals.set(p, 0)
      itemBreakdowns.set(p, [])
    }

    let grandSubtotal = 0
    for (const it of items) {
      const price = Number(it.price) || 0
      if (price <= 0 || it.assignees.length === 0) continue
      grandSubtotal += price
      const share = price / it.assignees.length
      for (const person of it.assignees) {
        if (!subtotals.has(person)) continue
        subtotals.set(person, subtotals.get(person) + share)
        itemBreakdowns.get(person).push({
          name: it.name.trim() || 'Item',
          share: Math.round(share),
          sharedWith: it.assignees.length,
        })
      }
    }

    const extraCharges =
      (Number(taxAmount) || 0) +
      (Number(serviceAmount) || 0) +
      (Number(deliveryAmount) || 0)
    const discount = Number(discountAmount) || 0
    const netAdjustment = extraCharges - discount

    const perPerson = participants.map((person) => {
      const sub = subtotals.get(person) || 0
      const ratio = grandSubtotal > 0 ? sub / grandSubtotal : 0
      const adj = Math.round(netAdjustment * ratio)
      const finalTotal = Math.max(0, Math.round(sub + adj))
      return {
        name: person,
        subtotal: Math.round(sub),
        adjustment: adj,
        total: finalTotal,
        items: itemBreakdowns.get(person) || [],
      }
    })

    const grandTotal = Math.max(0, Math.round(grandSubtotal + netAdjustment))
    return { grandSubtotal, extraCharges, discount, grandTotal, perPerson }
  }, [
    participants,
    items,
    taxAmount,
    serviceAmount,
    deliveryAmount,
    discountAmount,
  ])

  const waText = useMemo(() => {
    const header = `*SPLIT BILL: ${title.trim() || 'Nongkrong / Makan Bersama'}*`
    const lines = [
      header,
      `Total Akhir: *${formatRupiah(calculation.grandTotal)}*`,
      '',
    ]
    for (const p of calculation.perPerson) {
      if (p.total <= 0) continue
      lines.push(`👤 *${p.name}*: *${formatRupiah(p.total)}*`)
      p.items.forEach((it) => {
        lines.push(
          `  • ${it.name}${it.sharedWith > 1 ? ` (bagi ${it.sharedWith})` : ''}: ${formatRupiah(it.share)}`,
        )
      })
      if (p.adjustment !== 0) {
        lines.push(
          `  • Pajak/Ongkir/Diskon: ${p.adjustment > 0 ? '+' : '-'}${formatRupiah(Math.abs(p.adjustment))}`,
        )
      }
    }
    return lines.join('\n')
  }, [title, calculation])

  if (!isOpen) return null

  const handleCopyWa = async () => {
    try {
      await navigator.clipboard.writeText(waText)
      setCopiedWa(true)
      setTimeout(() => setCopiedWa(false), 2000)
    } catch {
      // ignore
    }
  }

  const handleSaveToDebts = async () => {
    if (!supabase || !userId || isSaving) return
    const friendsToBill = calculation.perPerson.filter(
      (p) => p.name !== 'Saya' && p.total > 0,
    )
    if (friendsToBill.length === 0) {
      setErrorMessage(
        'Tambahkan minimal 1 teman (selain Saya) yang memiliki item untuk disimpan ke Piutang.',
      )
      return
    }

    setIsSaving(true)
    setErrorMessage('')
    try {
      const eventTitle = title.trim() || 'Split Bill Struk'
      const payloads = friendsToBill.map((f) => {
        const itemsText = f.items
          .map((it) => `${it.name} (${it.share.toLocaleString('id-ID')})`)
          .join(', ')
        return {
          user_id: userId,
          type: 'piutang',
          person_name: f.name,
          amount: f.total,
          paid_amount: 0,
          source_wallet_id: null,
          description: `Split Bill ${eventTitle}: ${itemsText}`,
          status: 'unpaid',
          ...getWorkspaceFields(activeWorkspace),
        }
      })

      const { error } = await supabase.from('debts').insert(payloads)
      if (error) throw error

      onSaved?.(
        `Berhasil menyimpan ${friendsToBill.length} catatan Piutang dari Split Bill "${eventTitle}"!`,
      )
      onClose()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menyimpan catatan piutang.')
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
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
              <Receipt className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Split Bill Struk (Per Item)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Pajak, ongkir &amp; diskon otomatis dibagi proporsional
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
          {errorMessage && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              {errorMessage}
            </div>
          )}

          {/* Nama Tempat + Scan Struk AI */}
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Nama Resto / Acara (misal: Kopi Kenangan)"
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <label className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-500">
              {isScanning ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Camera className="h-3.5 w-3.5" />
              )}
              <span>{isScanning ? 'Memindai...' : 'Scan Struk (AI)'}</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleScanReceiptFile}
                disabled={isScanning}
                className="hidden"
              />
            </label>
          </div>

          {/* Langkah 2: Daftar Peserta */}
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/50">
            <p className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
              <Users className="h-3.5 w-3.5 text-emerald-600" />
              <span>Peserta ({participants.length} orang)</span>
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {participants.map((p) => (
                <span
                  key={p}
                  className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 shadow-2xs dark:bg-slate-900 dark:text-slate-200"
                >
                  <span>{p}</span>
                  {p !== 'Saya' && (
                    <button
                      type="button"
                      onClick={() => handleRemovePerson(p)}
                      className="text-slate-400 hover:text-rose-500"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </span>
              ))}
            </div>
            <div className="mt-2.5 flex gap-2">
              <input
                type="text"
                value={newPersonName}
                onChange={(e) => setNewPersonName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    handleAddPerson()
                  }
                }}
                placeholder="Tambah nama teman..."
                className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={handleAddPerson}
                className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
              >
                + Tambah
              </button>
            </div>
          </div>

          {/* Langkah 3: Daftar Item & Assign */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                Daftar Item &amp; Pemesan
              </p>
              <button
                type="button"
                onClick={() =>
                  setItems((prev) => [
                    ...prev,
                    {
                      id: `item-${Date.now()}-${prev.length}`,
                      name: '',
                      price: '',
                      assignees: ['Saya'],
                    },
                  ])
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Tambah Item</span>
              </button>
            </div>

            <div className="max-h-56 space-y-2.5 overflow-y-auto pr-1">
              {items.map((item, idx) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-700 dark:bg-slate-800/60"
                >
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={item.name}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((it) =>
                            it.id === item.id
                              ? { ...it, name: e.target.value }
                              : it,
                          ),
                        )
                      }
                      placeholder={`Menu / Item ${idx + 1}`}
                      className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="text"
                      inputMode="numeric"
                      value={formatNumberInput(item.price)}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((it) =>
                            it.id === item.id
                              ? {
                                  ...it,
                                  price: e.target.value.replace(/\D/g, ''),
                                }
                              : it,
                          ),
                        )
                      }
                      placeholder="Harga (Rp)"
                      className="w-26 shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-right text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setItems((prev) => prev.filter((it) => it.id !== item.id))
                      }
                      className="rounded-lg p-1 text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* Chip Assign Pemesan */}
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {participants.map((person) => {
                      const active = item.assignees.includes(person)
                      return (
                        <button
                          key={person}
                          type="button"
                          onClick={() => toggleItemAssignee(item.id, person)}
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold transition ${
                            active
                              ? 'bg-emerald-600 text-white'
                              : 'bg-white text-slate-500 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-400'
                          }`}
                        >
                          {active ? '✓ ' : ''}
                          {person}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Langkah 4: Pajak, Service, Ongkir, Diskon */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                Pajak / PB1 (Rp)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={formatNumberInput(taxAmount)}
                onChange={(e) => setTaxAmount(e.target.value.replace(/\D/g, ''))}
                placeholder="0"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                Service (Rp)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={formatNumberInput(serviceAmount)}
                onChange={(e) =>
                  setServiceAmount(e.target.value.replace(/\D/g, ''))
                }
                placeholder="0"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                Ongkir (Rp)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={formatNumberInput(deliveryAmount)}
                onChange={(e) =>
                  setDeliveryAmount(e.target.value.replace(/\D/g, ''))
                }
                placeholder="0"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                Diskon/Voucher
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={formatNumberInput(discountAmount)}
                onChange={(e) =>
                  setDiscountAmount(e.target.value.replace(/\D/g, ''))
                }
                placeholder="0"
                className="w-full rounded-xl border border-emerald-200 bg-emerald-50/50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
              />
            </div>
          </div>

          {/* Ringkasan Tagihan per Orang */}
          <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/60 p-3.5 dark:border-emerald-500/30 dark:bg-emerald-500/10">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1 font-bold text-emerald-900 dark:text-emerald-200">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Ringkasan Tagihan</span>
              </span>
              <span className="font-extrabold text-emerald-800 dark:text-emerald-300">
                Total: {formatRupiah(calculation.grandTotal)}
              </span>
            </div>
            <div className="mt-2 space-y-1.5">
              {calculation.perPerson.map((p) => (
                <div
                  key={p.name}
                  className="flex items-center justify-between text-xs"
                >
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {p.name}
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {formatRupiah(p.total)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Tombol Aksi */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleCopyWa}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {copiedWa ? (
                <>
                  <Check className="h-4 w-4 text-emerald-600" />
                  <span>Tersalin!</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  <span>Salin Rekap WA</span>
                </>
              )}
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={handleSaveToDebts}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-60"
            >
              {isSaving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <span>Simpan ke Piutang</span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
