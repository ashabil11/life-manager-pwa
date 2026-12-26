const ONESIGNAL_APP_ID = import.meta.env.VITE_ONESIGNAL_APP_ID?.trim() || ''

const DEFAULT_TIMEOUT_MS = 8000
const CDN_LOAD_TIMEOUT_MS = 5000
const DEFAULT_TIMEOUT_MESSAGE =
  'Koneksi ke OneSignal timeout. Pastikan AdBlocker mati dan Service Worker aktif.'

export const isOneSignalConfigured = Boolean(ONESIGNAL_APP_ID)

export function isBrowserNotificationSupported() {
  if (typeof window === 'undefined') return false
  return 'Notification' in window && 'serviceWorker' in navigator
}

export function withTimeout(
  promise,
  ms = DEFAULT_TIMEOUT_MS,
  message = DEFAULT_TIMEOUT_MESSAGE,
) {
  let timerId
  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => {
      reject(new Error(message))
    }, ms)
  })

  return Promise.race([Promise.resolve(promise), timeoutPromise]).finally(() => {
    clearTimeout(timerId)
  })
}

function waitForOneSignal(timeoutMs = CDN_LOAD_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined') {
      reject(new Error('OneSignal hanya berjalan di browser.'))
      return
    }

    // Jika SDK sudah ter-load dan siap di window.OneSignal
    if (
      window.OneSignal &&
      typeof window.OneSignal.init === 'function'
    ) {
      resolve(window.OneSignal)
      return
    }

    let settled = false
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true
        reject(
          new Error(
            'SDK OneSignal tidak termuat dari CDN dalam 5 detik. Kemungkinan terblokir AdBlocker atau jaringan bermasalah.',
          ),
        )
      }
    }, timeoutMs)

    window.OneSignalDeferred = window.OneSignalDeferred || []
    window.OneSignalDeferred.push((OneSignal) => {
      if (!settled) {
        settled = true
        clearTimeout(timer)
        resolve(OneSignal)
      }
    })
  })
}

export async function initOneSignal() {
  if (!isOneSignalConfigured) return null
  if (!isBrowserNotificationSupported()) return null

  if (window.__oneSignalInitPromise) {
    return withTimeout(
      window.__oneSignalInitPromise,
      DEFAULT_TIMEOUT_MS,
      DEFAULT_TIMEOUT_MESSAGE,
    )
  }

  const initFlow = (async () => {
    const OneSignal = await waitForOneSignal(CDN_LOAD_TIMEOUT_MS)
    try {
      await withTimeout(
        OneSignal.init({
          appId: ONESIGNAL_APP_ID,
          serviceWorkerPath: 'onesignal/OneSignalSDKWorker.js',
          serviceWorkerParam: { scope: '/onesignal/' },
          allowLocalhostAsSecureOrigin: true,
        }),
        DEFAULT_TIMEOUT_MS,
        DEFAULT_TIMEOUT_MESSAGE,
      )
    } catch (err) {
      const msg = (err?.message || String(err || '')).toLowerCase()
      if (!msg.includes('already initialized')) {
        throw err
      }
    }
    return OneSignal
  })().catch((err) => {
    window.__oneSignalInitPromise = null
    throw err
  })

  window.__oneSignalInitPromise = initFlow
  return withTimeout(initFlow, DEFAULT_TIMEOUT_MS, DEFAULT_TIMEOUT_MESSAGE)
}

export async function getNotificationStatus() {
  if (!isOneSignalConfigured) {
    return {
      configured: false,
      supported: isBrowserNotificationSupported(),
      optedIn: false,
      permission:
        typeof window !== 'undefined' && 'Notification' in window
          ? window.Notification.permission
          : 'default',
    }
  }

  if (!isBrowserNotificationSupported()) {
    return {
      configured: true,
      supported: false,
      optedIn: false,
      permission: 'unsupported',
    }
  }

  const OneSignal = await withTimeout(
    initOneSignal(),
    DEFAULT_TIMEOUT_MS,
    DEFAULT_TIMEOUT_MESSAGE,
  )
  const optedIn = Boolean(OneSignal?.User?.PushSubscription?.optedIn)
  const permission =
    typeof window !== 'undefined' && 'Notification' in window
      ? window.Notification.permission
      : 'default'

  return {
    configured: true,
    supported: true,
    optedIn,
    permission,
  }
}

export async function enableNotifications() {
  const OneSignal = await withTimeout(
    initOneSignal(),
    DEFAULT_TIMEOUT_MS,
    DEFAULT_TIMEOUT_MESSAGE,
  )
  if (!OneSignal) {
    throw new Error('OneSignal belum siap atau tidak didukung di browser ini.')
  }

  await withTimeout(
    OneSignal.Notifications.requestPermission(),
    DEFAULT_TIMEOUT_MS,
    DEFAULT_TIMEOUT_MESSAGE,
  )
  await withTimeout(
    OneSignal.User.PushSubscription.optIn(),
    DEFAULT_TIMEOUT_MS,
    DEFAULT_TIMEOUT_MESSAGE,
  )

  return getNotificationStatus()
}

export async function disableNotifications() {
  const OneSignal = await withTimeout(
    initOneSignal(),
    DEFAULT_TIMEOUT_MS,
    DEFAULT_TIMEOUT_MESSAGE,
  )
  if (!OneSignal) {
    throw new Error('OneSignal belum siap atau tidak didukung di browser ini.')
  }

  await withTimeout(
    OneSignal.User.PushSubscription.optOut(),
    DEFAULT_TIMEOUT_MS,
    DEFAULT_TIMEOUT_MESSAGE,
  )

  return getNotificationStatus()
}
