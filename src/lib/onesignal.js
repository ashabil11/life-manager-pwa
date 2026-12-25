const ONESIGNAL_APP_ID = import.meta.env.VITE_ONESIGNAL_APP_ID?.trim() || ''

export const isOneSignalConfigured = Boolean(ONESIGNAL_APP_ID)

export function isBrowserNotificationSupported() {
  if (typeof window === 'undefined') return false
  return 'Notification' in window && 'serviceWorker' in navigator
}

function waitForOneSignal(timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined') {
      reject(new Error('OneSignal hanya berjalan di browser.'))
      return
    }

    let settled = false
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true
        reject(
          new Error(
            'SDK OneSignal gagal dimuat. Periksa koneksi internet atau pemblokir iklan Anda.',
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
    return window.__oneSignalInitPromise
  }

  window.__oneSignalInitPromise = (async () => {
    const OneSignal = await waitForOneSignal()
    try {
      await OneSignal.init({
        appId: ONESIGNAL_APP_ID,
        serviceWorkerPath: 'onesignal/OneSignalSDKWorker.js',
        serviceWorkerParam: { scope: '/onesignal/' },
        allowLocalhostAsSecureOrigin: true,
      })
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

  return window.__oneSignalInitPromise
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

  const OneSignal = await initOneSignal()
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
  const OneSignal = await initOneSignal()
  if (!OneSignal) {
    throw new Error('OneSignal belum siap atau tidak didukung di browser ini.')
  }

  await OneSignal.Notifications.requestPermission()
  await OneSignal.User.PushSubscription.optIn()

  return getNotificationStatus()
}

export async function disableNotifications() {
  const OneSignal = await initOneSignal()
  if (!OneSignal) {
    throw new Error('OneSignal belum siap atau tidak didukung di browser ini.')
  }

  await OneSignal.User.PushSubscription.optOut()

  return getNotificationStatus()
}
