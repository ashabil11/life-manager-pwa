import { useState } from 'react'
import {
  AlertCircle,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
} from 'lucide-react'
import { isSupabaseConfigured, supabase } from '../lib/supabase'

function translateAuthError(error) {
  if (!error) return 'Terjadi kesalahan saat masuk. Silakan coba lagi.'

  const msg = (error.message || '').toLowerCase()

  if (msg.includes('invalid login credentials')) {
    return 'Email atau kata sandi salah. Silakan periksa kembali.'
  }
  if (msg.includes('email not confirmed')) {
    return 'Email akun belum terverifikasi. Silakan konfirmasi email Anda terlebih dahulu.'
  }
  if (msg.includes('too many requests') || msg.includes('rate limit')) {
    return 'Terlalu banyak percobaan login. Silakan tunggu beberapa saat lalu coba lagi.'
  }
  if (msg.includes('failed to fetch') || msg.includes('network')) {
    return 'Tidak dapat terhubung ke server Supabase. Periksa koneksi internet Anda.'
  }

  return error.message || 'Gagal masuk. Silakan coba lagi.'
}

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  const handleSubmit = async (event) => {
    event.preventDefault()
    setErrorMessage('')

    if (!isSupabaseConfigured || !supabase) {
      setErrorMessage(
        'Konfigurasi Supabase belum lengkap. Pastikan VITE_SUPABASE_URL dan VITE_SUPABASE_PUBLISHABLE_KEY sudah diisi di .env.local.',
      )
      return
    }

    const trimmedEmail = email.trim()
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

  return (
    <div className="min-h-dvh w-full bg-slate-100 flex items-center justify-center sm:px-4 sm:py-8">
      <div className="w-full max-w-md min-h-dvh sm:min-h-0 bg-white sm:rounded-3xl sm:border sm:border-slate-200/80 sm:shadow-sm flex flex-col justify-between px-6 py-10 sm:p-8 safe-area-top safe-area-bottom">
        <div className="my-auto">
          {/* Brand Header */}
          <div className="mb-8">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 shadow-xs mb-5 relative">
              <span className="text-xl font-bold tracking-tight text-white">
                L
              </span>
              <span
                className="absolute top-2.5 right-2.5 h-2 w-2 rounded-full bg-emerald-500"
                aria-hidden="true"
              />
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              My Life Manager
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-500">
              Masuk untuk mengelola keuangan, agenda, jadwal servis, dan
              analisis pribadi Anda.
            </p>
          </div>

          {/* Env Warning */}
          {!isSupabaseConfigured && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-800"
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
              className="mb-5 flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm leading-snug text-rose-700"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Login Form */}
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label
                htmlFor="login-email"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5"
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
                  disabled={isLoading}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@email.com"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-3 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 disabled:cursor-not-allowed disabled:opacity-60"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5"
              >
                Kata Sandi
              </label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  disabled={isLoading}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan kata sandi"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-3 pl-10 pr-11 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 disabled:cursor-not-allowed disabled:opacity-60"
                />
                <button
                  id="toggle-password-visibility"
                  type="button"
                  disabled={isLoading}
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={
                    showPassword
                      ? 'Sembunyikan kata sandi'
                      : 'Tampilkan kata sandi'
                  }
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:opacity-50"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              id="login-submit-button"
              type="submit"
              disabled={isLoading}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 active:scale-[0.99] focus:outline-none focus:ring-2 focus:ring-slate-900 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Memproses masuk...</span>
                </>
              ) : (
                <span>Masuk</span>
              )}
            </button>
          </form>
        </div>

        {/* Private App Notice (No Sign Up) */}
        <div className="mt-8 pt-5 border-t border-slate-100 flex items-center justify-center gap-1.5 text-xs text-slate-400">
          <ShieldCheck className="h-3.5 w-3.5 text-slate-400" />
          <span>Aplikasi pribadi — akses khusus akun terdaftar</span>
        </div>
      </div>
    </div>
  )
}
