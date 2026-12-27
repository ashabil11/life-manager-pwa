const PIN_CONFIG_KEY = 'lm_pin_config'
const LAST_ACTIVE_KEY = 'lm_last_active_at'
const PIN_BYPASS_UNTIL_KEY = 'lm_pin_bypass_until'

export async function hashPin(pin) {
  const clean = String(pin || '').trim()
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(`mylife_pin_v1:${clean}`)
    const digest = await crypto.subtle.digest('SHA-256', encoded)
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
  }
  // Fallback sederhana jika Web Crypto tidak tersedia (non-HTTPS localhost lama)
  let hash = 0
  for (let i = 0; i < clean.length; i += 1) {
    hash = (hash << 5) - hash + clean.charCodeAt(i)
    hash |= 0
  }
  return `fallback_${Math.abs(hash).toString(16)}`
}

export function getPinConfig() {
  try {
    const raw = localStorage.getItem(PIN_CONFIG_KEY)
    if (!raw) {
      return {
        enabled: false,
        hash: '',
        length: 4,
        autoLockMode: 'immediate', // 'immediate' | '5min'
      }
    }
    const parsed = JSON.parse(raw)
    return {
      enabled: Boolean(parsed?.enabled && parsed?.hash),
      hash: parsed?.hash || '',
      length: parsed?.length === 6 ? 6 : 4,
      autoLockMode: parsed?.autoLockMode === '5min' ? '5min' : 'immediate',
    }
  } catch {
    return {
      enabled: false,
      hash: '',
      length: 4,
      autoLockMode: 'immediate',
    }
  }
}

export function savePinConfig(config) {
  try {
    localStorage.setItem(PIN_CONFIG_KEY, JSON.stringify(config))
  } catch {
    // ignore storage errors
  }
}

export function clearPinConfig() {
  try {
    localStorage.removeItem(PIN_CONFIG_KEY)
    localStorage.removeItem(LAST_ACTIVE_KEY)
    localStorage.removeItem(PIN_BYPASS_UNTIL_KEY)
  } catch {
    // ignore storage errors
  }
}

export function markLastActive() {
  try {
    localStorage.setItem(LAST_ACTIVE_KEY, String(Date.now()))
  } catch {
    // ignore
  }
}

export function markPickerActive(durationMs = 2 * 60 * 1000) {
  try {
    localStorage.setItem(PIN_BYPASS_UNTIL_KEY, String(Date.now() + durationMs))
    markLastActive()
  } catch {
    // ignore
  }
}

export function isPinBypassActive() {
  try {
    const raw = localStorage.getItem(PIN_BYPASS_UNTIL_KEY)
    if (!raw) return false
    const until = Number(raw)
    if (Date.now() < until) return true
    localStorage.removeItem(PIN_BYPASS_UNTIL_KEY)
    return false
  } catch {
    return false
  }
}

export function clearPinBypass() {
  try {
    localStorage.removeItem(PIN_BYPASS_UNTIL_KEY)
  } catch {
    // ignore
  }
}

export function shouldAutoLockAfterInactivity(autoLockMode) {
  if (autoLockMode !== '5min') return false
  if (isPinBypassActive()) return false
  try {
    const raw = localStorage.getItem(LAST_ACTIVE_KEY)
    if (!raw) return false
    const elapsedMs = Date.now() - Number(raw)
    return elapsedMs >= 5 * 60 * 1000
  } catch {
    return false
  }
}

export function shouldLockOnInitialLoad(config) {
  if (!config?.enabled) return false
  if (isPinBypassActive()) return false
  if (config.autoLockMode === '5min') {
    try {
      const raw = localStorage.getItem(LAST_ACTIVE_KEY)
      if (!raw) return true
      const elapsedMs = Date.now() - Number(raw)
      return elapsedMs >= 5 * 60 * 1000
    } catch {
      return true
    }
  }
  return true
}
