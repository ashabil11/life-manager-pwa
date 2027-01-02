import { createClient } from '@supabase/supabase-js'
import * as webpushModule from 'web-push'

const webpush = webpushModule.default || webpushModule

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res
      .status(405)
      .json({ error: 'Metode tidak diizinkan. Gunakan POST.' })
  }

  const supabaseUrl =
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const vapidPublicKey =
    process.env.VAPID_PUBLIC_KEY || process.env.VITE_VAPID_PUBLIC_KEY
  const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY
  const vapidSubject =
    process.env.VAPID_SUBJECT || 'mailto:admin@mylifemanager.app'

  if (!supabaseUrl || !serviceRoleKey || !vapidPublicKey || !vapidPrivateKey) {
    return res.status(200).json({
      ok: false,
      sent: 0,
      skipped: 'VAPID atau Supabase service key belum dikonfigurasi.',
    })
  }

  try {
    const body =
      typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}
    const {
      workspace_id,
      sender_user_id,
      title,
      body: msgBody,
      url = '/',
    } = body

    if (!workspace_id || !sender_user_id || !title) {
      return res.status(400).json({
        error: 'workspace_id, sender_user_id, dan title wajib diisi.',
      })
    }

    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey)

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false },
    })

    // 1. Cari anggota lain di workspace_id (kecuali pengirim)
    const { data: members, error: memErr } = await supabase
      .from('workspace_members')
      .select('user_id')
      .eq('workspace_id', workspace_id)
      .neq('user_id', sender_user_id)

    if (memErr) throw memErr

    const recipientIds = Array.from(
      new Set((members || []).map((m) => m.user_id).filter(Boolean)),
    )
    if (recipientIds.length === 0) {
      return res.status(200).json({ ok: true, sent: 0 })
    }

    // 2. Ambil langganan push aktif anggota lain
    const { data: subs, error: subErr } = await supabase
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth')
      .in('user_id', recipientIds)

    if (subErr) throw subErr
    if (!subs || subs.length === 0) {
      return res.status(200).json({ ok: true, sent: 0 })
    }

    const payload = JSON.stringify({
      title,
      body: msgBody || '',
      icon: '/pwa-192x192.png',
      badge: '/badge-96x96.png',
      url,
      tag: `ws-${workspace_id}-${Date.now()}`,
    })

    let sent = 0
    const expiredIds = []

    await Promise.all(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            payload,
          )
          sent += 1
        } catch (err) {
          if (err?.statusCode === 404 || err?.statusCode === 410) {
            expiredIds.push(sub.id)
          }
        }
      }),
    )

    if (expiredIds.length > 0) {
      await supabase.from('push_subscriptions').delete().in('id', expiredIds)
    }

    return res.status(200).json({ ok: true, sent })
  } catch (err) {
    return res.status(500).json({
      error: err?.message || 'Gagal mengirim notifikasi ke Ruang Bersama.',
    })
  }
}
