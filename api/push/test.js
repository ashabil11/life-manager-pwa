import { createRequire } from 'module'
import { createClient } from '@supabase/supabase-js'

const require = createRequire(import.meta.url)
const webpush = require('web-push')

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res
      .status(405)
      .json({ error: 'Metode tidak diizinkan. Gunakan POST.' })
  }

  const vapidPublicKey =
    process.env.VAPID_PUBLIC_KEY || process.env.VITE_VAPID_PUBLIC_KEY
  const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY
  const vapidSubject =
    process.env.VAPID_SUBJECT || 'mailto:admin@mylifemanager.app'

  if (!vapidPublicKey || !vapidPrivateKey) {
    return res.status(500).json({
      error:
        'VAPID_PUBLIC_KEY atau VAPID_PRIVATE_KEY belum diatur di Environment Variables Vercel.',
    })
  }

  const supabaseUrl =
    process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !serviceRoleKey) {
    return res.status(500).json({
      error:
        'VITE_SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY belum diatur di Environment Variables Vercel.',
    })
  }

  try {
    const body =
      typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {}
    const { userId, delaySeconds = 0 } = body

    if (!userId) {
      return res.status(400).json({ error: 'userId wajib dikirim.' })
    }

    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey)

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false },
    })

    const { data: subs, error: subErr } = await supabase
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth')
      .eq('user_id', userId)

    if (subErr) {
      return res.status(500).json({
        error: `Gagal membaca push_subscriptions: ${subErr.message}`,
      })
    }

    if (!subs || subs.length === 0) {
      return res.status(404).json({
        error:
          'Belum ada perangkat terdaftar di push_subscriptions. Klik "Aktifkan Notifikasi" terlebih dahulu.',
      })
    }

    // Jeda opsional (maks 5 detik) agar user sempat menutup/minimize aplikasi untuk tes background
    const safeDelay = Math.min(5, Math.max(0, Number(delaySeconds) || 0))
    if (safeDelay > 0) {
      await sleep(safeDelay * 1000)
    }

    const payload = JSON.stringify({
      title: '🔔 Tes Notif Server — My Life Manager',
      body: 'Berhasil! Push Notification background (VAPID) sudah aktif di perangkat ini.',
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: 'life-manager-test-push',
      url: '/',
    })

    let sentCount = 0
    const errors = []
    const expiredIds = []

    for (const sub of subs) {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          payload,
        )
        sentCount += 1
      } catch (pushErr) {
        const statusCode = pushErr?.statusCode || 0
        if (statusCode === 404 || statusCode === 410) {
          expiredIds.push(sub.id)
          errors.push('Subscription perangkat sudah expired (otomatis dibersihkan).')
        } else {
          errors.push(pushErr?.message || `Push gagal (status ${statusCode})`)
        }
      }
    }

    if (expiredIds.length > 0) {
      await supabase.from('push_subscriptions').delete().in('id', expiredIds)
    }

    if (sentCount === 0) {
      return res.status(502).json({
        error:
          errors[0] ||
          'Gagal mengirim push ke semua perangkat terdaftar. Coba nonaktifkan lalu aktifkan ulang notifikasi.',
      })
    }

    return res.status(200).json({
      ok: true,
      sentCount,
      message: `Notifikasi berhasil dikirim ke ${sentCount} perangkat!`,
    })
  } catch (err) {
    return res.status(500).json({
      error: err?.message || 'Terjadi kesalahan saat mengirim tes notifikasi.',
    })
  }
}
