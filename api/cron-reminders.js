import { createClient } from '@supabase/supabase-js'
import * as webpushModule from 'web-push'
import { runAutoUpdateGoldAssets } from './assets/update-gold-price.js'

const webpush = webpushModule.default || webpushModule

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
  const [year, month, day] = wibDateStr.split('-').map(Number)
  const tomorrowDate = new Date(Date.UTC(year, month - 1, day + 1))
  const wibTomorrowStr = tomorrowDate.toISOString().slice(0, 10)
  return {
    year,
    month,
    day,
    wibDateStr,
    wibTomorrowStr,
    currentMonthStr: `${year}-${String(month).padStart(2, '0')}`,
  }
}

function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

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

function diffDaysYmd(targetYmd, todayYmd) {
  if (!targetYmd) return null
  const t = new Date(`${String(targetYmd).slice(0, 10)}T00:00:00Z`)
  const now = new Date(`${todayYmd}T00:00:00Z`)
  if (Number.isNaN(t.getTime()) || Number.isNaN(now.getTime())) return null
  return Math.round((t.getTime() - now.getTime()) / 86400000)
}

export default async function handler(req, res) {
  const body =
    req.method === 'POST'
      ? typeof req.body === 'string'
        ? JSON.parse(req.body || '{}')
        : req.body || {}
      : {}
  const testUserId =
    req.method === 'POST' && typeof body?.testUserId === 'string'
      ? body.testUserId.trim()
      : ''

  // Validasi CRON_SECRET untuk panggilan cron terjadwal (GET)
  const cronSecret = process.env.CRON_SECRET
  if (!testUserId && cronSecret) {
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
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const vapidPublicKey =
    process.env.VAPID_PUBLIC_KEY || process.env.VITE_VAPID_PUBLIC_KEY
  const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY
  const vapidSubject =
    process.env.VAPID_SUBJECT || 'mailto:admin@mylifemanager.app'

  if (!supabaseUrl || !serviceRoleKey) {
    return res.status(500).json({
      error: 'SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY belum diatur.',
    })
  }
  if (!vapidPublicKey || !vapidPrivateKey) {
    return res.status(500).json({
      error: 'VAPID_PUBLIC_KEY atau VAPID_PRIVATE_KEY belum diatur.',
    })
  }

  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey)

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  })

  const { year, month, day, wibDateStr, wibTomorrowStr, currentMonthStr } =
    getWibTodayParts()

  try {
    // 0. Auto-Update Harga Emas Harian (terisolasi agar tidak mengganggu pengingat/auto-debit)
    try {
      await runAutoUpdateGoldAssets(supabase, {
        userId: testUserId || null,
      })
    } catch (goldErr) {
      console.error('Gold price auto-update skipped:', goldErr?.message || goldErr)
    }

    // 1. Ambil perangkat yang berlangganan Web Push
    let subsQuery = supabase
      .from('push_subscriptions')
      .select('id, user_id, endpoint, p256dh, auth')
    if (testUserId) {
      subsQuery = subsQuery.eq('user_id', testUserId)
    }
    const { data: allSubs, error: subsErr } = await subsQuery
    if (subsErr) throw subsErr

    if (!allSubs || allSubs.length === 0) {
      return res.status(200).json({
        ok: true,
        date: wibDateStr,
        notificationsSent: 0,
        message: 'Tidak ada perangkat terdaftar di push_subscriptions.',
      })
    }

    const subsByUser = new Map()
    for (const s of allSubs) {
      if (!subsByUser.has(s.user_id)) subsByUser.set(s.user_id, [])
      subsByUser.get(s.user_id).push(s)
    }
    const userIds = Array.from(subsByUser.keys())

    // 2. Ambil preferensi notifikasi & data pengingat untuk semua user terkait
    const [
      profilesRes,
      debtsRes,
      billsRes,
      sharedSubsRes,
      agendasRes,
      servicesRes,
      habitsRes,
      habitLogsRes,
    ] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, notification_prefs')
        .in('id', userIds),
      supabase
        .from('debts')
        .select(
          'id, user_id, type, person_name, amount, paid_amount, due_date, status',
        )
        .in('user_id', userIds)
        .neq('status', 'paid')
        .not('due_date', 'is', null),
      supabase
        .from('recurring_bills')
        .select(
          'id, user_id, workspace_id, name, amount, due_day, last_paid_month, is_active, is_auto_debit, wallet_id, category_id, last_auto_debited_month',
        )
        .in('user_id', userIds)
        .eq('is_active', true),
      supabase
        .from('shared_subscriptions')
        .select('id, user_id, name, billing_day, is_active')
        .in('user_id', userIds)
        .eq('is_active', true),
      supabase
        .from('agendas')
        .select('id, user_id, title, due_at, status')
        .in('user_id', userIds)
        .eq('status', 'pending'),
      supabase
        .from('maintenance_schedules')
        .select('id, user_id, title, next_due_date')
        .in('user_id', userIds)
        .not('next_due_date', 'is', null),
      supabase.from('habits').select('id, user_id, name').in('user_id', userIds),
      supabase
        .from('habit_logs')
        .select('habit_id, user_id')
        .in('user_id', userIds)
        .eq('completed_date', wibDateStr),
    ])

    const prefsByUser = new Map()
    for (const p of profilesRes.data || []) {
      prefsByUser.set(p.id, p.notification_prefs || {})
    }

    const isCategoryAllowed = (uid, key) => {
      const prefs = prefsByUser.get(uid)
      if (!prefs) return true
      if (prefs.enabled === false) return false
      if (prefs[key] === false) return false
      return true
    }

    const notificationsByUser = new Map()
    const pushQueueItem = (uid, item) => {
      if (!notificationsByUser.has(uid)) notificationsByUser.set(uid, [])
      notificationsByUser.get(uid).push(item)
    }

    // a) Utang / Piutang jatuh tempo Hari Ini (H-0) atau Besok (H-1)
    for (const d of debtsRes.data || []) {
      if (!isCategoryAllowed(d.user_id, 'bills')) continue
      const diff = diffDaysYmd(d.due_date, wibDateStr)
      if (diff === 0 || diff === 1) {
        const rem = Math.max(
          0,
          (Number(d.amount) || 0) - (Number(d.paid_amount) || 0),
        )
        const label = d.type === 'piutang' ? 'Piutang' : 'Utang'
        const when = diff === 0 ? 'Hari Ini' : 'Besok (H-1)'
        pushQueueItem(d.user_id, {
          title: `💳 ${label} Jatuh Tempo ${when}`,
          body: `${d.person_name} — Sisa ${formatRupiahPlain(rem)}`,
          tag: `debt-${d.id}`,
          url: '/',
        })
      }
    }

    // b) Tagihan Berulang: Eksekusi Auto-Debit (H-0) & Pengingat (H-3, H-1, H-0)
    const autoDebitWalletIds = Array.from(
      new Set(
        (billsRes.data || [])
          .filter((b) => b.is_auto_debit && b.wallet_id)
          .map((b) => b.wallet_id),
      ),
    )
    const walletNameById = new Map()
    if (autoDebitWalletIds.length > 0) {
      const { data: adWallets } = await supabase
        .from('wallets')
        .select('id, name')
        .in('id', autoDebitWalletIds)
      for (const w of adWallets || []) {
        walletNameById.set(w.id, w.name)
      }
    }

    for (const b of billsRes.data || []) {
      const { daysUntil, targetMonth } = getDaysUntilBillingDay(
        b.due_day,
        year,
        month,
        day,
      )

      // 1. Eksekusi Auto-Debit pada hari H (tangani tgl 29-31 via getDaysUntilBillingDay)
      if (
        b.is_auto_debit &&
        b.wallet_id &&
        daysUntil === 0 &&
        targetMonth === currentMonthStr &&
        b.last_auto_debited_month !== currentMonthStr &&
        b.last_paid_month !== currentMonthStr
      ) {
        // Kunci anti-dobel secara atomik sebelum insert transaksi
        const { data: lockedRows, error: lockErr } = await supabase
          .from('recurring_bills')
          .update({
            last_auto_debited_month: currentMonthStr,
            last_paid_month: currentMonthStr,
          })
          .eq('id', b.id)
          .or(
            `last_auto_debited_month.is.null,last_auto_debited_month.neq.${currentMonthStr}`,
          )
          .select('id')

        if (!lockErr && lockedRows && lockedRows.length > 0) {
          const txPayload = {
            user_id: b.user_id,
            wallet_id: b.wallet_id,
            category_id: b.category_id || null,
            type: 'expense',
            amount: Number(b.amount) || 0,
            transaction_date: wibDateStr,
            description: `Auto-Debit: ${b.name}`,
          }
          if (b.workspace_id) {
            txPayload.workspace_id = b.workspace_id
          }
          const { error: txErr } = await supabase
            .from('transactions')
            .insert(txPayload)

          if (!txErr) {
            const walletName = walletNameById.get(b.wallet_id) || 'Dompet'
            pushQueueItem(b.user_id, {
              title: 'Auto-Debit Tercatat',
              body: `${b.name} sebesar ${formatRupiahPlain(b.amount)} otomatis dipotong dari ${walletName}.`,
              tag: `autodebit-${b.id}-${currentMonthStr}`,
              url: '/',
            })
          }
        }
        // Jangan kirim pengingat "jangan lupa bayar" yang redundan pada hari H
        continue
      }

      // 2. Pengingat tagihan reguler (lewati jika sudah lunas/auto-debit bulan ini)
      if (!isCategoryAllowed(b.user_id, 'bills')) continue
      if (b.is_auto_debit && daysUntil === 0) continue
      if (
        (daysUntil === 0 || daysUntil === 1 || daysUntil === 3) &&
        b.last_paid_month !== targetMonth &&
        b.last_auto_debited_month !== targetMonth
      ) {
        const when = daysUntil === 0 ? 'Hari Ini' : `H-${daysUntil}`
        pushQueueItem(b.user_id, {
          title: `🧾 Tagihan ${when}: ${b.name}`,
          body: `Nominal ${formatRupiahPlain(b.amount)} • Jatuh tempo tgl ${b.due_day}`,
          tag: `bill-${b.id}`,
          url: '/',
        })
      }
    }

    // b2) Patungan Langganan mendekati jatuh tempo (H-3, H-1, H-0), kecualikan anggota yang sudah lunas/rapel
    const dueSharedSubs = []
    for (const sub of sharedSubsRes.data || []) {
      if (!isCategoryAllowed(sub.user_id, 'bills')) continue
      const { daysUntil, targetMonth } = getDaysUntilBillingDay(
        sub.billing_day,
        year,
        month,
        day,
      )
      if (daysUntil === 0 || daysUntil === 1 || daysUntil === 3) {
        dueSharedSubs.push({ sub, daysUntil, targetMonth })
      }
    }
    if (dueSharedSubs.length > 0) {
      const subIds = dueSharedSubs.map((d) => d.sub.id)
      const targetMonths = Array.from(
        new Set(dueSharedSubs.map((d) => d.targetMonth)),
      )
      const [subMembersRes, subPaymentsRes] = await Promise.all([
        supabase
          .from('shared_subscription_members')
          .select('id, subscription_id, member_name, paid_until')
          .in('subscription_id', subIds),
        supabase
          .from('shared_subscription_payments')
          .select('subscription_id, member_id, billing_month, is_paid')
          .in('subscription_id', subIds)
          .in('billing_month', targetMonths),
      ])

      const membersBySub = new Map()
      for (const m of subMembersRes.data || []) {
        if (!membersBySub.has(m.subscription_id)) {
          membersBySub.set(m.subscription_id, [])
        }
        membersBySub.get(m.subscription_id).push(m)
      }
      const paidKeySet = new Set()
      for (const p of subPaymentsRes.data || []) {
        if (p.is_paid) {
          paidKeySet.add(`${p.subscription_id}:${p.member_id}:${p.billing_month}`)
        }
      }

      for (const { sub, daysUntil, targetMonth } of dueSharedSubs) {
        const subMembers = membersBySub.get(sub.id) || []
        const unpaidMembers = subMembers.filter((m) => {
          if (m.paid_until && m.paid_until >= targetMonth) return false
          if (paidKeySet.has(`${sub.id}:${m.id}:${targetMonth}`)) return false
          return true
        })
        if (unpaidMembers.length > 0) {
          const when = daysUntil === 0 ? 'Hari Ini' : `H-${daysUntil}`
          pushQueueItem(sub.user_id, {
            title: `🤝 Patungan ${when}: ${sub.name}`,
            body: `${unpaidMembers.length} anggota belum bayar untuk periode ${targetMonth} (tgl ${sub.billing_day})`,
            tag: `shared-sub-${sub.id}-${targetMonth}`,
            url: '/',
          })
        }
      }
    }

    // c) Agenda hari ini
    for (const a of agendasRes.data || []) {
      if (!isCategoryAllowed(a.user_id, 'agendas')) continue
      const dueStr = String(a.due_at || '').slice(0, 10)
      if (dueStr === wibDateStr) {
        pushQueueItem(a.user_id, {
          title: '📅 Agenda Hari Ini',
          body: a.title || 'Ada agenda yang perlu diselesaikan hari ini.',
          tag: `agenda-${a.id}`,
          url: '/',
        })
      }
    }

    // d) Jadwal Servis jatuh tempo hari ini atau H-3 / H-1
    for (const s of servicesRes.data || []) {
      if (!isCategoryAllowed(s.user_id, 'services')) continue
      const diff = diffDaysYmd(s.next_due_date, wibDateStr)
      if (diff === 0 || diff === 1 || diff === 3) {
        const when = diff === 0 ? 'Hari Ini' : `H-${diff}`
        pushQueueItem(s.user_id, {
          title: `🔧 Jadwal Servis ${when}`,
          body: `${s.title || 'Perawatan kendaraan'} jatuh tempo ${s.next_due_date}`,
          tag: `service-${s.id}`,
          url: '/',
        })
      }
    }

    // e) Pengingat Habit Harian (jika ada habit yang belum dicentang hari ini)
    const completedHabitIds = new Set(
      (habitLogsRes.data || []).map((l) => l.habit_id),
    )
    const pendingHabitsByUser = new Map()
    for (const h of habitsRes.data || []) {
      if (!isCategoryAllowed(h.user_id, 'habits')) continue
      if (completedHabitIds.has(h.id)) continue
      if (!pendingHabitsByUser.has(h.user_id)) {
        pendingHabitsByUser.set(h.user_id, [])
      }
      pendingHabitsByUser.get(h.user_id).push(h.name)
    }
    for (const [uid, habitNames] of pendingHabitsByUser.entries()) {
      if (habitNames.length > 0) {
        pushQueueItem(uid, {
          title: `🔥 ${habitNames.length} Habit Belum Dicentang Hari Ini`,
          body: habitNames.slice(0, 3).join(', '),
          tag: `habits-${wibDateStr}`,
          url: '/',
        })
      }
    }

    // 3. Kirim Web Push ke setiap perangkat user & bersihkan subscription expired
    let totalSent = 0
    const expiredSubIds = []

    for (const [uid, items] of notificationsByUser.entries()) {
      const userSubs = subsByUser.get(uid) || []
      if (userSubs.length === 0 || items.length === 0) continue

      const toSend =
        items.length <= 3
          ? items
          : [
              {
                title: `🔔 ${items.length} Pengingat Hari Ini — My Life Manager`,
                body: items
                  .slice(0, 3)
                  .map((i) => i.body)
                  .join(' • '),
                tag: `daily-digest-${wibDateStr}`,
                url: '/',
              },
            ]

      for (const notif of toSend) {
        const payload = JSON.stringify({
          title: notif.title,
          body: notif.body,
          icon: '/pwa-192x192.png',
          badge: '/badge-96x96.png',
          tag: notif.tag,
          url: notif.url || '/',
        })

        for (const sub of userSubs) {
          try {
            await webpush.sendNotification(
              {
                endpoint: sub.endpoint,
                keys: { p256dh: sub.p256dh, auth: sub.auth },
              },
              payload,
            )
            totalSent += 1
          } catch (pushErr) {
            if (pushErr?.statusCode === 404 || pushErr?.statusCode === 410) {
              expiredSubIds.push(sub.id)
            }
          }
        }
      }
    }

    if (expiredSubIds.length > 0) {
      await supabase
        .from('push_subscriptions')
        .delete()
        .in('id', Array.from(new Set(expiredSubIds)))
    }

    return res.status(200).json({
      ok: true,
      date: wibDateStr,
      tomorrow: wibTomorrowStr,
      usersChecked: userIds.length,
      notificationsSent: totalSent,
      expiredCleaned: expiredSubIds.length,
      message:
        totalSent > 0
          ? `Cron berhasil! ${totalSent} notifikasi pengingat terkirim.`
          : 'Cron berhasil berjalan! Tidak ada pengingat yang jatuh tempo hari ini.',
    })
  } catch (err) {
    return res.status(500).json({
      error: err?.message || 'Gagal menjalankan cron pengingat Web Push.',
    })
  }
}
