import { Clock, Loader2, LogOut, RefreshCw, ShieldX } from 'lucide-react'

export default function ApprovalGateScreen({
  status = 'pending',
  fullName = '',
  email = '',
  isChecking = false,
  onRecheck,
  onLogout,
}) {
  const isRejected = status === 'rejected'

  return (
    <div className="min-h-dvh w-full bg-slate-100 flex items-center justify-center px-4 py-8 dark:bg-slate-950">
      <div className="w-full max-w-md rounded-3xl border border-slate-200/80 bg-white p-7 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="relative mx-auto h-16 w-16">
          <img
            src="/logo.png"
            alt="My Life Manager"
            className="h-16 w-16 rounded-xl object-cover shadow-xs ring-1 ring-slate-200/80 dark:ring-slate-700/80"
          />
          <span
            className={`absolute -right-1.5 -bottom-1.5 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white shadow-xs dark:border-slate-900 ${
              isRejected
                ? 'bg-rose-100 text-rose-600 dark:bg-rose-500/20 dark:text-rose-400'
                : 'bg-amber-100 text-amber-600 dark:bg-amber-500/20 dark:text-amber-400'
            }`}
          >
            {isRejected ? (
              <ShieldX className="h-3.5 w-3.5" />
            ) : (
              <Clock className="h-3.5 w-3.5" />
            )}
          </span>
        </div>

        <h1 className="mt-4 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          {isRejected ? 'Akses Ditolak' : 'Menunggu Persetujuan Admin'}
        </h1>

        <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {isRejected
            ? 'Maaf, permintaan akses akun Anda tidak disetujui atau telah dicabut oleh Admin.'
            : 'Akun Anda berhasil terdaftar dan sedang menunggu persetujuan dari Admin sebelum dapat menggunakan My Life Manager.'}
        </p>

        {/* Info Akun Terdaftar */}
        <div className="mt-5 rounded-2xl border border-slate-200/80 bg-slate-50 px-4 py-3 text-left text-xs dark:border-slate-800 dark:bg-slate-800/60">
          {fullName && (
            <p className="font-bold text-slate-900 dark:text-white">
              {fullName}
            </p>
          )}
          <p className="truncate text-slate-500 dark:text-slate-400">{email}</p>
        </div>

        <div className="mt-6 flex flex-col gap-2.5">
          {!isRejected && (
            <button
              id="recheck-approval-button"
              type="button"
              onClick={onRecheck}
              disabled={isChecking}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              {isChecking ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Memeriksa status...</span>
                </>
              ) : (
                <>
                  <RefreshCw className="h-4 w-4" />
                  <span>Cek Status</span>
                </>
              )}
            </button>
          )}

          <button
            id="approval-logout-button"
            type="button"
            onClick={onLogout}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700/80"
          >
            <LogOut className="h-4 w-4" />
            <span>Logout</span>
          </button>
        </div>
      </div>
    </div>
  )
}
