const BIOMETRIC_ENABLED_KEY = 'lm_biometric_enabled'
const BIOMETRIC_CRED_ID_KEY = 'lm_biometric_credential_id'

function bufferToBase64Url(buffer) {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function base64UrlToBuffer(base64url) {
  const padded = base64url
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(base64url.length / 4) * 4, '=')
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes.buffer
}

/**
 * Mengecek apakah browser & perangkat mendukung WebAuthn Platform Authenticator
 * (Sidik Jari Android, Face ID / Touch ID iOS/iPadOS, Windows Hello) pada origin aman.
 */
export async function isBiometricSupported() {
  if (typeof window === 'undefined') return false
  const isSecure =
    window.isSecureContext ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1'
  if (!isSecure) return false
  if (
    typeof window.PublicKeyCredential === 'undefined' ||
    !navigator.credentials?.create ||
    !navigator.credentials?.get
  ) {
    return false
  }
  try {
    return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
  } catch {
    return false
  }
}

export function isBiometricEnabled() {
  try {
    return (
      localStorage.getItem(BIOMETRIC_ENABLED_KEY) === 'true' &&
      Boolean(localStorage.getItem(BIOMETRIC_CRED_ID_KEY))
    )
  } catch {
    return false
  }
}

export function clearBiometricConfig() {
  try {
    localStorage.removeItem(BIOMETRIC_ENABLED_KEY)
    localStorage.removeItem(BIOMETRIC_CRED_ID_KEY)
  } catch {
    // ignore
  }
}

/**
 * Mendaftarkan autentikator biometrik perangkat ini (per perangkat) via WebAuthn.
 */
export async function registerBiometric(userLabel = 'Pengguna') {
  const supported = await isBiometricSupported()
  if (!supported) {
    throw new Error('Perangkat atau browser ini tidak mendukung kunci biometrik.')
  }

  const challenge = new Uint8Array(32)
  crypto.getRandomValues(challenge)

  const userIdBytes = new Uint8Array(16)
  crypto.getRandomValues(userIdBytes)

  const credential = await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: {
        name: 'My Life Manager',
      },
      user: {
        id: userIdBytes,
        name: userLabel || 'user@mylifemanager.local',
        displayName: userLabel || 'My Life Manager User',
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 }, // ES256
        { type: 'public-key', alg: -257 }, // RS256
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
      },
      timeout: 60000,
      attestation: 'none',
    },
  })

  if (!credential?.rawId) {
    throw new Error('Gagal mendaftarkan biometrik pada perangkat ini.')
  }

  const credentialId = bufferToBase64Url(credential.rawId)
  localStorage.setItem(BIOMETRIC_CRED_ID_KEY, credentialId)
  localStorage.setItem(BIOMETRIC_ENABLED_KEY, 'true')
  return credentialId
}

/**
 * Memverifikasi sidik jari / pengenalan wajah untuk membuka kunci aplikasi.
 */
export async function verifyBiometric() {
  const credId = localStorage.getItem(BIOMETRIC_CRED_ID_KEY)
  if (!credId) {
    throw new Error('Data biometrik belum terdaftar di perangkat ini.')
  }

  const challenge = new Uint8Array(32)
  crypto.getRandomValues(challenge)

  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge,
      allowCredentials: [
        {
          id: base64UrlToBuffer(credId),
          type: 'public-key',
          transports: ['internal'],
        },
      ],
      userVerification: 'required',
      timeout: 60000,
    },
  })

  if (!assertion) {
    throw new Error('Verifikasi biometrik tidak berhasil.')
  }
  return true
}
