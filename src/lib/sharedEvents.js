export function buildGroupedTransactionItems(transactions, categoryMap) {
  return (transactions || []).map((tx) => {
    const title =
      (tx.description || '').trim() ||
      categoryMap?.get(tx.category_id)?.name ||
      'Pengeluaran'
    const subItems = Array.isArray(tx.items_json)
      ? tx.items_json
          .map((sub) => {
            const subName = (sub?.name || '').trim()
            const subAmt = Math.round(Number(sub?.amount) || 0)
            if (!subName || subAmt === 0) return null
            return {
              name: sub?.qty > 1 ? `${subName} ×${sub.qty}` : subName,
              amount: subAmt,
            }
          })
          .filter(Boolean)
      : []

    return {
      transaction_id: tx.id || null,
      title,
      date: tx.transaction_date || null,
      amount: Math.round(Number(tx.amount) || 0),
      receipt_url: tx.receipt_url || null,
      sub_items: subItems,
    }
  })
}

export function flattenTransactionsToItems(transactions, categoryMap) {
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

export function buildItemsBreakdownFromList(items) {
  if (!Array.isArray(items) || items.length === 0) return ''
  const parts = items.slice(0, 10).map((it) => {
    const label = it?.title || it?.name || 'Item'
    const amt = Math.round(Number(it?.amount) || 0)
    const amtStr =
      amt < 0
        ? `-${Math.abs(amt).toLocaleString('id-ID')}`
        : amt.toLocaleString('id-ID')
    return `${label} (${amtStr})`
  })
  const extra = items.length > 10 ? `, +${items.length - 10} item lainnya` : ''
  return `Rincian (${items.length} item): ${parts.join(', ')}${extra}`
}

/**
 * Menambahkan belanja susulan ke Patungan Acara (shared_events) yang sudah ada
 * tanpa mengubah share_token, tanpa mereset paid_amount anggota, dan tanpa memotong saldo dompet lagi.
 */
export async function appendExpensesToSharedEvent({
  supabase,
  sharedEvent,
  newItems = [],
  addedAmount = 0,
  sourceTxIds = [],
}) {
  if (!supabase || !sharedEvent?.id) {
    throw new Error('Data acara patungan tidak valid.')
  }
  const cleanAdded = Math.round(Number(addedAmount) || 0)
  if (cleanAdded <= 0) {
    throw new Error('Nominal tambahan harus lebih dari 0.')
  }

  const existingItems = Array.isArray(sharedEvent.items_json)
    ? sharedEvent.items_json
    : []
  const mergedItems = [...existingItems, ...newItems]

  const prevTotal = Math.round(Number(sharedEvent.total_amount) || 0)
  const peopleCount = Math.max(1, Math.round(Number(sharedEvent.people_count) || 1))
  const newTotal = prevTotal + cleanAdded
  const newPerPerson = Math.round(newTotal / peopleCount)

  // 1. Update shared_events (share_token tetap utuh)
  const { error: eventErr } = await supabase
    .from('shared_events')
    .update({
      items_json: mergedItems,
      total_amount: newTotal,
      per_person_amount: newPerPerson,
    })
    .eq('id', sharedEvent.id)
  if (eventErr) throw eventErr

  // 2. Ambil semua kartu Piutang anggota yang tertaut ke shared_event_id ini
  const { data: linkedDebts, error: debtsFetchErr } = await supabase
    .from('debts')
    .select('id, paid_amount, status, paid_at')
    .eq('shared_event_id', sharedEvent.id)
  if (debtsFetchErr) throw debtsFetchErr

  const breakdown = buildItemsBreakdownFromList(mergedItems)
  const updatedDesc = `Patungan ${sharedEvent.title} (${peopleCount} orang)${breakdown ? ` — ${breakdown}` : ''}`

  // Update tiap anggota dengan tetap mempertahankan paid_amount
  // Jika sebelumnya lunas (paid) namun sekarang paid_amount < newPerPerson -> ubah jadi unpaid (cicil)
  for (const debt of linkedDebts || []) {
    const paidAmt = Number(debt.paid_amount) || 0
    const isStillPaid = paidAmt >= newPerPerson
    const { error: updErr } = await supabase
      .from('debts')
      .update({
        amount: newPerPerson,
        description: updatedDesc,
        status: isStillPaid ? 'paid' : 'unpaid',
        paid_at: isStillPaid ? debt.paid_at || new Date().toISOString() : null,
      })
      .eq('id', debt.id)
    if (updErr) throw updErr
  }

  // 3. Tandai transaksi sumber agar tidak terpilih dua kali (tanpa memotong saldo dompet lagi)
  const firstDebtId = linkedDebts?.[0]?.id || null
  if (Array.isArray(sourceTxIds) && sourceTxIds.length > 0 && firstDebtId) {
    await supabase
      .from('transactions')
      .update({ converted_to_debt_id: firstDebtId })
      .in('id', sourceTxIds)
  }

  return {
    newTotal,
    newPerPerson,
    updatedMembersCount: (linkedDebts || []).length,
  }
}
