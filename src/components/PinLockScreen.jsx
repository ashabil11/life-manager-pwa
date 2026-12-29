import { useCallback, useEffect, useRef, useState } from 'react'
import { Delete, Fingerprint, Loader2, LogOut } from 'lucide-react'
import { hashPin } from '../lib/security'
import {
  isBiometricEnabled,
  isBiometricSupported,
  verifyBiometric,
} from '../utils/biometricAuth'

const NUMPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del']

export default function PinLockScreen({
  expectedHash,
  pinLength = 4,
  onUnlock,
  onForgotPinLogout,
}) {
  const [entered, setEntered] = useState('')
  const [isShaking, setIsShaking] = useState(false)
  const [errorText, setErrorText] = useState('')
  const [isChecking, setIsChecking] = useState(false)
  const [canUseBiometric, setCanUseBiometric] = useState(false)
  const [isVerifyingBiometric, setIsVerifyingBiometric] = useState(false)
  const autoPromptedRef = useRef(false)

  const handleBiometricUnlock = useCallback(async () => {
    if (isVerifyingBiometric) return
    setIsVerifyingBiometric(true)
    setErrorText('')
    try {
      const ok = await verifyBiometric()
      if (ok) {
        onUnlock()
      }
    } catch {
      setErrorText(
        'Verifikasi dibatalkan, silakan masukkan PIN atau coba lagi.',
      )
    } finally {
      setIsVerifyingBiometric(false)
    }
  }, [isVerifyingBiometric, onUnlock])

  useEffect(() => {
    let active = true
    if (!isBiometricEnabled()) {
      setCanUseBiometric(false)
      return undefined
    }
    isBiometricSupported().then((supported) => {
      if (!active) return
      setCanUseBiometric(supported)
      if (supported && !autoPromptedRef.current) {
        autoPromptedRef.current = true
        handleBiometricUnlock()
      }
    })
    return () => {
      active = false
    }
  }, [handleBiometricUnlock])

  const verifyPin = useCallback(
    async (candidate) => {
      setIsChecking(true)
      try {
        const hashed = await hashPin(candidate)
        if (hashed === expectedHash) {
          setErrorText('')
          setEntered('')
          onUnlock()
        } else {
          setErrorText('PIN salah. Silakan coba lagi.')
          setIsShaking(true)
          setTimeout(() => {
            setIsShaking(false)
            setEntered('')
          }, 420)
        }
      } finally {
        setIsChecking(false)
      }
    },
    [expectedHash, onUnlock],
  )

  const handleDigit = useCallback(
    (digit) => {
      if (isChecking || isShaking) return
      setErrorText('')
      setEntered((prev) => {
        if (prev.length >= pinLength) return prev
        const next = prev + digit
        if (next.length === pinLength) {
          verifyPin(next)
        }
        return next
      })
    },
    [isChecking, isShaking, pinLength, verifyPin],
  )

  const handleBackspace = useCallback(() => {
    if (isChecking || isShaking) return
    setErrorText('')
    setEntered((prev) => prev.slice(0, -1))
  }, [isChecking, isShaking])

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key >= '0' && e.key <= '9') {
        handleDigit(e.key)
      } else if (e.key === 'Backspace') {
        handleBackspace()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleDigit, handleBackspace])

  return (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-slate-950 px-6 py-8 text-white">
      <div className="w-full max-w-xs text-center">
        <img
          src="/logo.png"
          alt="My Life Manager"
          className="mx-auto mb-4 h-16 w-16 rounded-xl object-cover shadow-md ring-1 ring-slate-800"
        />

        <h1 className="text-lg font-bold tracking-tight text-white">
          My Life Manager
        </h1>
        <p className="mt-1 text-xs text-slate-400">
          Masukkan {pinLength} digit PIN untuk membuka aplikasi
        </p>

        {/* Indikator Titik PIN */}
        <div
          className={`mt-7 flex items-center justify-center gap-3.5 ${
            isShaking ? 'animate-pin-shake' : ''
          }`}
        >
          {Array.from({ length: pinLength }).map((_, idx) => {
            const filled = idx < entered.length
            return (
              <span
                key={idx}
                className={`h-3.5 w-3.5 rounded-full border-2 transition-all duration-150 ${
                  filled
                    ? 'scale-110 border-emerald-400 bg-emerald-400'
                    : 'border-slate-600 bg-transparent'
                }`}
              />
            )
          })}
        </div>

        <div className="mt-3 h-5">
          {errorText && (
            <p className="text-xs font-medium text-rose-400">{errorText}</p>
          )}
        </div>

        {/* Numpad Angka Besar */}
        <div className="mt-5 grid grid-cols-3 gap-3.5">
          {NUMPAD_KEYS.map((key, idx) => {
            if (key === '') {
              if (canUseBiometric) {
                return (
                  <button
                    key={`bio-${idx}`}
                    type="button"
                    disabled={isVerifyingBiometric}
                    onClick={handleBiometricUnlock}
                    aria-label="Buka dengan Biometrik"
                    title="Buka dengan Biometrik"
                    className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-emerald-500/40 bg-emerald-500/15 text-emerald-400 transition hover:bg-emerald-500/25 active:scale-95 disabled:opacity-60"
                  >
                    {isVerifyingBiometric ? (
                      <Loader2 className="h-6 w-6 animate-spin" />
                    ) : (
                      <Fingerprint className="h-7 w-7" />
                    )}
                  </button>
                )
              }
              return <div key={`empty-${idx}`} />
            }
            if (key === 'del') {
              return (
                <button
                  key="del"
                  type="button"
                  onClick={handleBackspace}
                  aria-label="Hapus digit"
                  className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-slate-900 text-slate-300 transition hover:bg-slate-800 active:scale-95"
                >
                  <Delete className="h-5 w-5" />
                </button>
              )
            }
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleDigit(key)}
                className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-slate-800 bg-slate-900 text-2xl font-semibold text-white transition hover:bg-slate-800 active:scale-95 active:bg-emerald-600"
              >
                {key}
              </button>
            )
          })}
        </div>

        {canUseBiometric && (
          <button
            type="button"
            disabled={isVerifyingBiometric}
            onClick={handleBiometricUnlock}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25 active:scale-[0.99] disabled:opacity-60"
          >
            {isVerifyingBiometric ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Fingerprint className="h-4 w-4" />
            )}
            <span>
              {isVerifyingBiometric
                ? 'Memverifikasi biometrik...'
                : 'Buka dengan Biometrik'}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={onForgotPinLogout}
          className="mt-6 inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 transition hover:text-rose-400"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Lupa PIN? Logout untuk Reset</span>
        </button>
      </div>
    </div>
  )
}
