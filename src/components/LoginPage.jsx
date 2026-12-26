import { useState } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  User,
} from 'lucide-react'
import { isSupabaseConfigured, supabase } from '../lib/supabase'

function translateAuthError(error) {
  if (!error) return 'Terjadi kesalahan autentikasi. Silakan coba lagi.'

  const msg = (error.message || '').toLowerCase()

  if (msg.includes('invalid login credentials')) {
    return 'Email atau kata sandi salah. Silakan periksa kembali.'
  }
  if (msg.includes('email not confirmed')) {
    return 'Email akun belum terverifikasi. Silakan konfirmasi email Anda terlebih dahulu.'
  }
  if (msg.includes('user already registered') || msg.includes('already exists')) {
    return 'Email ini sudah terdaftar. Silakan masuk atau gunakan email lain.'
  }
  if (msg.includes('password should be at least')) {
    return 'Kata sandi minimal 6 karakter.'
  }
  if (msg.includes('too many requests') || msg.includes('rate limit')) {
    return 'Terlalu banyak percobaan. Silakan tunggu beberapa saat lalu coba lagi.'
  }
  if (msg.includes('failed to fetch') || msg.includes('network')) {
    return 'Tidak dapat terhubung ke server Supabase. Periksa koneksi internet Anda.'
  }

  return error.message || 'Autentikasi gagal. Silakan coba lagi.'
}

function GoogleIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  )
}

export default function LoginPage() {
  const [mode, setMode] = useState('login') // 'login' | 'register' | 'reset'
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [isGoogleLoading, setIsGoogleLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  const switchMode = (nextMode) => {
    setMode(nextMode)
    setErrorMessage('')
    setSuccessMessage('')
  }

  const handleGoogleSignIn = async () => {
    setErrorMessage('')
    setSuccessMessage('')
    if (!isSupabaseConfigured || !supabase) {
      setErrorMessage(
        'Konfigurasi Supabase belum lengkap. Pastikan VITE_SUPABASE_URL dan VITE_SUPABASE_PUBLISHABLE_KEY sudah diisi.',
      )
      return
    }
    setIsGoogleLoading(true)
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin },
      })
      if (error) {
        setErrorMessage(translateAuthError(error))
        setIsGoogleLoading(false)
      }
    } catch (err) {
      setErrorMessage(translateAuthError(err))
      setIsGoogleLoading(false)
    }
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setErrorMessage('')
    setSuccessMessage('')

    if (!isSupabaseConfigured || !supabase) {
      setErrorMessage(
        'Konfigurasi Supabase belum lengkap. Pastikan VITE_SUPABASE_URL dan VITE_SUPABASE_PUBLISHABLE_KEY sudah diisi di .env.local.',
      )
      return
    }

    const trimmedEmail = email.trim()

    if (mode === 'reset') {
      if (!trimmedEmail) {
        setErrorMessage('Mohon masukkan email akun Anda.')
        return
      }
      setIsLoading(true)
      try {
        const { error } = await supabase.auth.resetPasswordForEmail(
          trimmedEmail,
          { redirectTo: window.location.origin },
        )
        if (error) {
          setErrorMessage(translateAuthError(error))
        } else {
          setSuccessMessage(
            'Tautan reset kata sandi telah dikirim ke email Anda. Silakan periksa kotak masuk atau folder spam.',
          )
        }
      } catch (err) {
        setErrorMessage(translateAuthError(err))
      } finally {
        setIsLoading(false)
      }
      return
    }

    if (mode === 'register') {
      const trimmedName = fullName.trim()
      if (!trimmedName || !trimmedEmail || !password) {
        setErrorMessage('Mohon lengkapi nama lengkap, email, dan kata sandi.')
        return
      }
      if (password.length < 6) {
        setErrorMessage('Kata sandi minimal 6 karakter.')
        return
      }
      setIsLoading(true)
      try {
        const { data, error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            data: { full_name: trimmedName },
          },
        })
        if (error) {
          setErrorMessage(translateAuthError(error))
        } else if (!data?.session) {
          setSuccessMessage(
            'Pendaftaran berhasil! Silakan verifikasi email Anda (jika diminta) dan tunggu persetujuan Admin sebelum masuk.',
          )
          setPassword('')
        }
      } catch (err) {
        setErrorMessage(translateAuthError(err))
      } finally {
        setIsLoading(false)
      }
      return
    }

    // Mode login
    if (!trimmedEmail || !password) {
      setErrorMessage('Mohon isi email dan kata sandi Anda.')
      return
    }

    setIsLoading(true)
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      })

      if (error) {
        setErrorMessage(translateAuthError(error))
      }
    } catch (err) {
      setErrorMessage(translateAuthError(err))
    } finally {
      setIsLoading(false)
    }
  }

  const busy = isLoading || isGoogleLoading

  return (
    <div className="min-h-dvh w-full bg-slate-100 flex items-center justify-center sm:px-4 sm:py-8 dark:bg-slate-950">
      <div className="w-full max-w-md min-h-dvh sm:min-h-0 bg-white sm:rounded-3xl sm:border sm:border-slate-200/80 sm:shadow-sm flex flex-col justify-between px-6 py-10 sm:p-8 safe-area-top safe-area-bottom dark:bg-slate-900 dark:sm:border-slate-800">
        <div className="my-auto">
          {/* Brand Header */}
          <div className="mb-6">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 shadow-xs mb-4 relative dark:bg-slate-800">
              <span className="text-xl font-bold tracking-tight text-white">
                L
              </span>
              <span
                className="absolute top-2.5 right-2.5 h-2 w-2 rounded-full bg-emerald-500"
                aria-hidden="true"
              />
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              My Life Manager
            </h1>
            <p className="mt-1 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
              {mode === 'reset'
                ? 'Masukkan email Anda untuk menerima tautan reset kata sandi.'
                : mode === 'register'
                  ? 'Buat akun baru. Akses akan aktif setelah disetujui Admin.'
                  : 'Masuk untuk mengelola keuangan, agenda, servis, dan analisis Anda.'}
            </p>
          </div>

          {/* Tab Switcher: Masuk / Daftar Akun */}
          {mode !== 'reset' ? (
            <div className="mb-5 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80">
              <button
                id="auth-tab-login"
                type="button"
                disabled={busy}
                onClick={() => switchMode('login')}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  mode === 'login'
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                Masuk
              </button>
              <button
                id="auth-tab-register"
                type="button"
                disabled={busy}
                onClick={() => switchMode('register')}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  mode === 'register'
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                Daftar Akun
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Kembali ke halaman Masuk</span>
            </button>
          )}

          {/* Env Warning */}
          {!isSupabaseConfigured && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-800"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
              <div>
                <p className="font-semibold text-amber-900">
                  Environment Supabase belum diatur
                </p>
                <p className="mt-0.5">
                  Salin <code className="font-mono">.env.example</code> menjadi{' '}
                  <code className="font-mono">.env.local</code> dan lengkapi
                  kredensial Supabase Anda.
                </p>
              </div>
            </div>
          )}

          {/* Error Alert */}
          {errorMessage && (
            <div
              id="login-error"
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs leading-snug text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Success Alert */}
          {successMessage && (
            <div
              role="status"
              className="mb-4 flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs leading-snug text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
              <span>{successMessage}</span>
            </div>
          )}

          {/* Tombol Lanjutkan dengan Google (di tab Masuk & Daftar) */}
          {mode !== 'reset' && (
            <>
              <button
                id="google-oauth-button"
                type="button"
                disabled={busy}
                onClick={handleGoogleSignIn}
                className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700/80"
              >
                {isGoogleLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Mengalihkan ke Google...</span>
                  </>
                ) : (
                  <>
                    <GoogleIcon />
                    <span>Lanjutkan dengan Google</span>
                  </>
                )}
              </button>

              <div className="my-5 flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  atau
                </span>
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              </div>
            </>
          )}

          {/* Auth Form */}
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {mode === 'register' && (
              <div>
                <label
                  htmlFor="register-fullname"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5 dark:text-slate-300"
                >
                  Nama Lengkap
                </label>
                <div className="relative">
                  <User
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="register-fullname"
                    name="full_name"
                    type="text"
                    autoComplete="name"
                    required
                    disabled={busy}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Nama lengkap Anda"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-3 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 disabled:cursor-not-allowed disabled:opacity-60"
                  />
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="login-email"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5 dark:text-slate-300"
              >
                Email
              </label>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  required
                  disabled={busy}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@email.com"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-3 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 disabled:cursor-not-allowed disabled:opacity-60"
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300"
                  >
                    Kata Sandi
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchMode('reset')}
                      className="text-xs font-medium text-emerald-600 hover:underline dark:text-emerald-400"
                    >
                      Lupa Password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={
                      mode === 'register' ? 'new-password' : 'current-password'
                    }
                    required
                    minLength={6}
                    disabled={busy}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      mode === 'register'
                        ? 'Minimal 6 karakter'
                        : 'Masukkan kata sandi'
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-3 pl-10 pr-11 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 disabled:cursor-not-allowed disabled:opacity-60"
                  />
                  <button
                    id="toggle-password-visibility"
                    type="button"
                    disabled={busy}
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword
                        ? 'Sembunyikan kata sandi'
                        : 'Tampilkan kata sandi'
                    }
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 focus:outline-none disabled:opacity-50"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            )}

            <button
              id="login-submit-button"
              type="submit"
              disabled={busy}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 active:scale-[0.99] focus:outline-none disabled:cursor-not-allowed disabled:opacity-70 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Memproses...</span>
                </>
              ) : mode === 'register' ? (
                <span>Daftar Akun</span>
              ) : mode === 'reset' ? (
                <span>Kirim Tautan Reset</span>
              ) : (
                <span>Masuk</span>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
