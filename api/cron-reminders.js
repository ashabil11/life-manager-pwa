import { createClient } from '@supabase/supabase-js'

function formatRupiahPlain(value) {
  const num = Number(value) || 0
  return `Rp ${new Intl.NumberFormat('id-ID').format(Math.round(num))}`
}

function getWibTodayParts() {
  const now = new Date()
  const wibDateStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
  const wibTimeStr = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(now)

  const [year, month, day] = wibDateStr.split('-').map(Number)
  return { year, month, day, wibDateStr, wibTimeStr }
}

function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/**
 * Menghitung selisih hari menuju tanggal jatuh tempo berikutnya (1-31)
 * dengan akurat menangani pergantian bulan (28/29/30/31 hari).
 */
function getDaysUntilBillingDay(billingDay, todayYear, todayMonth, todayDay) {
  const safeBillingDay = Math.min(31, Math.max(1, Number(billingDay) || 1))
  const todayUtc = Date.UTC(todayYear, todayMonth - 1, todayDay)

  const dayThisMonth = Math.min(
    safeBillingDay,
    daysInMonth(todayYear, todayMonth),
  )
  const thisMonthUtc = Date.UTC(todayYear, todayMonth - 1, dayThisMonth)

  if (thisMonthUtc >= todayUtc) {
    const daysUntil = Math.round((thisMonthUtc - todayUtc) / 86400000)
    const targetMonth = `${todayYear}-${String(todayMonth).padStart(2, '0')}`
    return { daysUntil, targetMonth, targetDay: dayThisMonth }
  }

  const nextYear = todayMonth === 12 ? todayYear + 1 : todayYear
  const nextMonth = todayMonth === 12 ? 1 : todayMonth + 1
  const dayNextMonth = Math.min(
    safeBillingDay,
    daysInMonth(nextYear, nextMonth),
  )
  const nextMonthUtc = Date.UTC(nextYear, nextMonth - 1, dayNextMonth)
  const daysUntil = Math.round((nextMonthUtc - todayUtc) / 86400000)
  const targetMonth = `${nextYear}-${String(nextMonth).padStart(2, '0')}`
  return { daysUntil, targetMonth, targetDay: dayNextMonth }
}

async function sendOneSignalPush({
  appId,
  restApiKey,
  externalIds,
  title,
  message,
}) {
  const res = await fetch('https://api.onesignal.com/notifications', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Key ${restApiKey}`,
    },
    body: JSON.stringify({
      app_id: appId,
      target_channel: 'push',
      include_aliases: {
        external_id: externalIds,
      },
      headings: { en: title, id: title },
      contents: { en: message, id: message },
      url: 'https://mylife-mngr.vercel.app',
    }),
  })

  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(
      data?.errors?.[0] ||
        data?.message ||
        `OneSignal API error (${res.status})`,
    )
  }
  return data
}

export default async function handler(req, res) {
  // Validasi CRON_SECRET jika diatur di Environment Variables
  const cronSecret = process.env.CRON_SECRET
  if (cronSecret) {
    const authHeader = req.headers.authorization || ''
    const querySecret = req.query?.secret || ''
    if (
      authHeader !== `Bearer ${cronSecret}` &&
      querySecret !== cronSecret
    ) {
      return res.status(401).json({ error: 'Unauthorized' })
    }
  }

  const supabaseUrl =
    process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const oneSignalAppId =
    process.env.ONESIGNAL_APP_ID || process.env.VITE_ONESIGNAL_APP_ID
  const oneSignalRestKey = process.env.ONESIGNAL_REST_API_KEY

  if (!supabaseUrl || !serviceRoleKey) {
    return res.status(500).json({
      error:
        'Missing VITE_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variable.',
    })
  }

  if (!oneSignalAppId || !oneSignalRestKey) {
    return res.status(500).json({
      error:
        'Missing ONESIGNAL_APP_ID or ONESIGNAL_REST_API_KEY environment variable.',
    })
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const { year, month, day, wibDateStr, wibTimeStr } = getWibTodayParts()
  const details = []
  let sentCount = 0

  try {
    // 1. Ambil semua Patungan & Tagihan Rutin aktif
    const [subsRes, billsRes] = await Promise.all([
      supabase
        .from('shared_subscriptions')
        .select('*')
        .neq('is_active', false),
      supabase.from('recurring_bills').select('*').neq('is_active', false),
    ])

    if (subsRes.error) throw subsRes.error
    if (billsRes.error) throw billsRes.error

    // Saring yang H-3 atau Hari-H (H-0)
    const dueSubs = (subsRes.data || [])
      .map((sub) => ({
        sub,
        dueInfo: getDaysUntilBillingDay(sub.billing_day, year, month, day),
      }))
      .filter(({ dueInfo }) => dueInfo.daysUntil === 3 || dueInfo.daysUntil === 0)

    const dueBills = (billsRes.data || [])
      .map((bill) => ({
        bill,
        dueInfo: getDaysUntilBillingDay(bill.due_day, year, month, day),
      }))
      .filter(
        ({ bill, dueInfo }) =>
          (dueInfo.daysUntil === 3 || dueInfo.daysUntil === 0) &&
          bill.last_paid_month !== dueInfo.targetMonth,
      )

    if (dueSubs.length === 0 && dueBills.length === 0) {
      return res.status(200).json({
        checkedAtWIB: `${wibDateStr} (${wibTimeStr} WIB)`,
        sentCount: 0,
        details: [],
      })
    }

    // 2. Ambil anggota, pembayaran anggota, dan pembayaran tagihan untuk Patungan yang jatuh tempo
    let subMembers = []
    let subPayments = []
    let subBillPayments = []

    if (dueSubs.length > 0) {
      const subIds = dueSubs.map(({ sub }) => sub.id)
      const targetMonths = [
        ...new Set(dueSubs.map(({ dueInfo }) => dueInfo.targetMonth)),
      ]

      const [mRes, pRes, bpRes] = await Promise.all([
        supabase
          .from('shared_subscription_members')
          .select('*')
          .in('subscription_id', subIds),
        supabase
          .from('shared_subscription_payments')
          .select('*')
          .in('subscription_id', subIds)
          .in('billing_month', targetMonths),
        supabase
          .from('shared_subscription_bill_payments')
          .select('*')
          .in('subscription_id', subIds)
          .in('billing_month', targetMonths),
      ])

      if (mRes.error) throw mRes.error
      if (pRes.error) throw pRes.error
      if (bpRes.error) throw bpRes.error

      subMembers = mRes.data || []
      subPayments = pRes.data || []
      subBillPayments = bpRes.data || []
    }

    // 3. Ambil anggota workspace untuk semua item yang memiliki workspace_id
    const workspaceIds = [
      ...new Set([
        ...dueSubs.map(({ sub }) => sub.workspace_id).filter(Boolean),
        ...dueBills.map(({ bill }) => bill.workspace_id).filter(Boolean),
      ]),
    ]

    const wsMembersByWsId = new Map()
    if (workspaceIds.length > 0) {
      const { data: wsMembers, error: wsErr } = await supabase
        .from('workspace_members')
        .select('workspace_id, user_id')
        .in('workspace_id', workspaceIds)
      if (wsErr) throw wsErr

      for (const wm of wsMembers || []) {
        if (!wsMembersByWsId.has(wm.workspace_id)) {
          wsMembersByWsId.set(wm.workspace_id, [])
        }
        wsMembersByWsId.get(wm.workspace_id).push(wm.user_id)
      }
    }

    const resolveRecipients = (item) => {
      if (item.workspace_id && wsMembersByWsId.has(item.workspace_id)) {
        return [...new Set(wsMembersByWsId.get(item.workspace_id))]
      }
      return item.user_id ? [item.user_id] : []
    }

    // 4. Ambil preferensi notifikasi semua kandidat penerima dari profiles
    const allCandidateUserIds = [
      ...new Set([
        ...dueSubs.flatMap(({ sub }) => resolveRecipients(sub)),
        ...dueBills.flatMap(({ bill }) => resolveRecipients(bill)),
      ]),
    ]

    const allowedUserSet = new Set(allCandidateUserIds)
    if (allCandidateUserIds.length > 0) {
      const { data: profiles, error: profErr } = await supabase
        .from('profiles')
        .select('id, notification_prefs')
        .in('id', allCandidateUserIds)
      if (profErr) throw profErr

      for (const prof of profiles || []) {
        const prefs = prof.notification_prefs || {}
        if (prefs.enabled === false || prefs.bills === false) {
          allowedUserSet.delete(prof.id)
        }
      }
    }

    // 5. Kirim notifikasi Patungan (Shared Subscriptions)
    for (const { sub, dueInfo } of dueSubs) {
      const membersForSub = subMembers.filter(
        (m) => m.subscription_id === sub.id,
      )
      const paymentsForMonth = subPayments.filter(
        (p) =>
          p.subscription_id === sub.id &&
          p.billing_month === dueInfo.targetMonth &&
          Boolean(p.is_paid),
      )
      const paidMemberIds = new Set(paymentsForMonth.map((p) => p.member_id))
      const unpaidCount = membersForSub.filter(
        (m) => !paidMemberIds.has(m.id),
      ).length
      const isBillPaid = subBillPayments.some(
        (bp) =>
          bp.subscription_id === sub.id &&
          bp.billing_month === dueInfo.targetMonth,
      )

      // Hanya kirim jika tagihan belum dibayar ATAU masih ada anggota belum bayar
      if (isBillPaid && unpaidCount === 0) {
        details.push({
          type: 'shared_subscription',
          name: sub.name,
          status: 'skipped_all_paid',
        })
        continue
      }

      const recipients = resolveRecipients(sub).filter((uid) =>
        allowedUserSet.has(uid),
      )
      if (recipients.length === 0) {
        details.push({
          type: 'shared_subscription',
          name: sub.name,
          status: 'skipped_prefs_disabled',
        })
        continue
      }

      const title =
        dueInfo.daysUntil === 0
          ? `🚨 Hari Ini Jatuh Tempo: Patungan ${sub.name}`
          : `⏰ H-3 Patungan ${sub.name}`

      const unpaidText =
        unpaidCount > 0
          ? `${unpaidCount}/${membersForSub.length} anggota belum bayar — buka aplikasi untuk kirim pengingat WA 1-klik.`
          : 'Semua anggota sudah lunas, jangan lupa bayar tagihan layanan.'

      const message = `Jatuh tempo tgl ${dueInfo.targetDay} (${formatRupiahPlain(sub.total_price)}). ${unpaidText}`

      try {
        await sendOneSignalPush({
          appId: oneSignalAppId,
          restApiKey: oneSignalRestKey,
          externalIds: recipients,
          title,
          message,
        })
        sentCount += 1
        details.push({
          type: 'shared_subscription',
          name: sub.name,
          daysUntil: dueInfo.daysUntil,
          targetMonth: dueInfo.targetMonth,
          recipientsCount: recipients.length,
          status: 'sent',
        })
      } catch (err) {
        details.push({
          type: 'shared_subscription',
          name: sub.name,
          status: 'error',
          error: err?.message || 'Failed to send OneSignal notification',
        })
      }
    }

    // 6. Kirim notifikasi Tagihan Rutin (Recurring Bills)
    for (const { bill, dueInfo } of dueBills) {
      const recipients = resolveRecipients(bill).filter((uid) =>
        allowedUserSet.has(uid),
      )
      if (recipients.length === 0) {
        details.push({
          type: 'recurring_bill',
          name: bill.name,
          status: 'skipped_prefs_disabled',
        })
        continue
      }

      const title =
        dueInfo.daysUntil === 0
          ? `🚨 Hari Ini Jatuh Tempo: ${bill.name}`
          : `⏰ H-3 Tagihan ${bill.name}`

      const message = `Tagihan rutin jatuh tempo tgl ${dueInfo.targetDay} sebesar ${formatRupiahPlain(bill.amount)}. Buka aplikasi untuk bayar & catat otomatis.`

      try {
        await sendOneSignalPush({
          appId: oneSignalAppId,
          restApiKey: oneSignalRestKey,
          externalIds: recipients,
          title,
          message,
        })
        sentCount += 1
        details.push({
          type: 'recurring_bill',
          name: bill.name,
          daysUntil: dueInfo.daysUntil,
          targetMonth: dueInfo.targetMonth,
          recipientsCount: recipients.length,
          status: 'sent',
        })
      } catch (err) {
        details.push({
          type: 'recurring_bill',
          name: bill.name,
          status: 'error',
          error: err?.message || 'Failed to send OneSignal notification',
        })
      }
    }

    return res.status(200).json({
      checkedAtWIB: `${wibDateStr} (${wibTimeStr} WIB)`,
      sentCount,
      details,
    })
  } catch (err) {
    return res.status(500).json({
      checkedAtWIB: `${wibDateStr} (${wibTimeStr} WIB)`,
      error: err?.message || 'Internal server error',
    })
  }
}
