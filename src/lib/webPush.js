import { supabase } from './supabase'

const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY || ''

export const isVapidConfigured = Boolean(VAPID_PUBLIC_KEY.trim())

export function isWebPushSupported() {
  return (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  )
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

export async function getWebPushDiagnostics(userId) {
  const supported = isWebPushSupported()
  const permission =
    typeof window !== 'undefined' && 'Notification' in window
      ? window.Notification.permission
      : 'unsupported'

  if (!supported) {
    return {
      supported: false,
      vapidConfigured: isVapidConfigured,
      permission,
      swActive: false,
      subscribedInBrowser: false,
      savedInDb: false,
      endpoint: null,
    }
  }

  let swActive = false
  let subscribedInBrowser = false
  let endpoint = null
  let savedInDb = false

  try {
    const reg = await navigator.serviceWorker.getRegistration()
    swActive = Boolean(reg && (reg.active || reg.waiting || reg.installing))
    if (reg?.pushManager) {
      const sub = await reg.pushManager.getSubscription()
      if (sub?.endpoint) {
        subscribedInBrowser = true
        endpoint = sub.endpoint
      }
    }
  } catch {
    // ignore SW read errors
  }

  if (supabase && userId) {
    try {
      const query = supabase
        .from('push_subscriptions')
        .select('id, endpoint')
        .eq('user_id', userId)
      const { data } = endpoint
        ? await query.eq('endpoint', endpoint).maybeSingle()
        : await query.limit(1).maybeSingle()
      savedInDb = Boolean(data?.id)
    } catch {
      savedInDb = false
    }
  }

  return {
    supported,
    vapidConfigured: isVapidConfigured,
    permission,
    swActive,
    subscribedInBrowser,
    savedInDb,
    endpoint,
  }
}

export async function subscribeWebPush(userId) {
  if (!isWebPushSupported()) {
    throw new Error('Browser ini belum mendukung Web Push Notification.')
  }
  if (!isVapidConfigured) {
    throw new Error(
      'VITE_VAPID_PUBLIC_KEY belum diatur di Environment Variables.',
    )
  }
  if (!supabase || !userId) {
    throw new Error('Sesi pengguna tidak valid.')
  }

  let perm = window.Notification.permission
  if (perm === 'default') {
    perm = await window.Notification.requestPermission()
  }
  if (perm !== 'granted') {
    throw new Error(
      'Izin notifikasi ditolak. Aktifkan izin notifikasi di pengaturan browser/HP.',
    )
  }

  const reg = await navigator.serviceWorker.ready
  let sub = await reg.pushManager.getSubscription()
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY.trim()),
    })
  }

  const subJson = sub.toJSON()
  const p256dh = subJson?.keys?.p256dh || ''
  const auth = subJson?.keys?.auth || ''
  if (!sub.endpoint || !p256dh || !auth) {
    throw new Error('Subscription browser tidak lengkap (keys kosong).')
  }

  const { error } = await supabase.from('push_subscriptions').upsert(
    {
      user_id: userId,
      endpoint: sub.endpoint,
      p256dh,
      auth,
      user_agent: navigator.userAgent || null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'endpoint' },
  )
  if (error) throw error

  return { endpoint: sub.endpoint }
}

export async function unsubscribeWebPush(userId) {
  if (!isWebPushSupported()) return
  try {
    const reg = await navigator.serviceWorker.getRegistration()
    const sub = await reg?.pushManager?.getSubscription()
    const endpoint = sub?.endpoint || null
    if (sub) {
      await sub.unsubscribe()
    }
    if (supabase && userId && endpoint) {
      await supabase
        .from('push_subscriptions')
        .delete()
        .eq('user_id', userId)
        .eq('endpoint', endpoint)
    }
  } catch {
    // best-effort cleanup
  }
}
