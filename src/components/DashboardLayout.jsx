import { useCallback, useEffect, useState } from 'react'
import {
  CalendarCheck,
  CheckCircle2,
  Database,
  Loader2,
  LogOut,
  PieChart,
  RefreshCw,
  User,
  Wallet,
  Wrench,
  XCircle,
} from 'lucide-react'
import { supabase } from '../lib/supabase'

const NAV_TABS = [
  {
    id: 'keuangan',
    label: 'Keuangan',
    icon: Wallet,
    description:
      'Ringkasan saldo dompet, catatan pemasukan, dan pengeluaran harian akan hadir di sini.',
  },
  {
    id: 'agenda',
    label: 'Agenda',
    icon: CalendarCheck,
    description:
      'Daftar tugas harian, jadwal penting, dan pengingat rutin Anda akan tampil di sini.',
  },
  {
    id: 'servis',
    label: 'Servis',
    icon: Wrench,
    description:
      'Riwayat perawatan kendaraan, jadwal servis berkala, dan pengingat jatuh tempo akan dikelola di sini.',
  },
  {
    id: 'analisis',
    label: 'Analisis',
    icon: PieChart,
    description:
      'Visualisasi arus kas, tren pengeluaran bulanan, dan ringkasan progres pribadi akan ditampilkan di sini.',
  },
]

export default function DashboardLayout({ session }) {
  const [activeTab, setActiveTab] = useState('keuangan')
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const [dbCheck, setDbCheck] = useState({
    status: 'checking', // 'checking' | 'connected' | 'error'
    message: 'Menguji koneksi dan RLS ke tabel wallets...',
    errorMessage: null,
    errorCode: null,
    checkedAt: null,
  })

  const currentTab =
    NAV_TABS.find((tab) => tab.id === activeTab) ?? NAV_TABS[0]
  const ActiveTabIcon = currentTab.icon
  const userEmail = session?.user?.email ?? 'Email tidak tersedia'

  const runWalletsCheck = useCallback(async () => {
    if (!supabase) {
      return {
        status: 'error',
        message: 'Klien Supabase belum terkonfigurasi.',
        errorMessage: 'Klien Supabase belum terkonfigurasi.',
        errorCode: 'CONFIG_MISSING',
        checkedAt: new Date(),
      }
    }

    try {
      const { error } = await supabase
        .from('wallets')
        .select('id')
        .limit(1)

      if (!error) {
        return {
          status: 'connected',
          message: 'Query ke tabel wallets berhasil (koneksi & RLS aman).',
          errorMessage: null,
          errorCode: null,
          checkedAt: new Date(),
        }
      }

      return {
        status: 'error',
        message: error.message || 'Gagal menjalankan query ke tabel wallets.',
        errorMessage: error.message || 'Unknown error',
        errorCode: error.code || null,
        checkedAt: new Date(),
      }
    } catch (err) {
      return {
        status: 'error',
        message:
          err?.message || 'Gagal menghubungi Supabase. Periksa jaringan Anda.',
        errorMessage:
          err?.message || 'Gagal menghubungi Supabase. Periksa jaringan Anda.',
        errorCode: err?.code || null,
        checkedAt: new Date(),
      }
    }
  }, [])

  const checkSupabaseConnection = useCallback(async () => {
    setDbCheck((prev) => ({
      ...prev,
      status: 'checking',
      message: 'Menguji koneksi dan RLS ke tabel wallets...',
      errorMessage: null,
      errorCode: null,
    }))
    const result = await runWalletsCheck()
    setDbCheck(result)
  }, [runWalletsCheck])

  useEffect(() => {
    let isMounted = true
    runWalletsCheck().then((result) => {
      if (isMounted) {
        setDbCheck(result)
      }
    })
    return () => {
      isMounted = false
    }
  }, [runWalletsCheck])

  const handleLogout = async () => {
    if (!supabase || isLoggingOut) return
    setLogoutError('')
    setIsLoggingOut(true)
    try {
      const { error } = await supabase.auth.signOut()
      if (error) {
        setLogoutError(error.message || 'Gagal keluar dari sesi.')
      }
    } catch (err) {
      setLogoutError(err?.message || 'Terjadi kesalahan saat keluar.')
    } finally {
      setIsLoggingOut(false)
    }
  }

  const formattedCheckedAt = dbCheck.checkedAt
    ? dbCheck.checkedAt.toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : null

  return (
    <div className="min-h-dvh w-full bg-slate-100">
      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-slate-50 sm:border-x sm:border-slate-200/80 sm:shadow-sm">
        {/* Top Sticky Header */}
        <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 backdrop-blur-md safe-area-top">
          <div className="flex items-center justify-between px-4 py-3.5">
            <div className="min-w-0">
              <p className="text-[11px] font-medium tracking-wide text-slate-400 uppercase">
                My Life Manager
              </p>
              <h1 className="truncate text-lg font-bold tracking-tight text-slate-900">
                {currentTab.label}
              </h1>
            </div>

            <button
              id="logout-button"
              type="button"
              onClick={handleLogout}
              disabled={isLoggingOut}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isLoggingOut ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <LogOut className="h-3.5 w-3.5 text-slate-500" />
              )}
              <span>{isLoggingOut ? 'Keluar...' : 'Logout'}</span>
            </button>
          </div>
        </header>

        {/* Main Scrollable Content */}
        <main className="flex-1 space-y-4 px-4 pt-5 pb-24">
          {logoutError && (
            <div
              role="alert"
              className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"
            >
              {logoutError}
            </div>
          )}

          {/* Active Tab Placeholder Card */}
          <section
            aria-labelledby="active-tab-heading"
            className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs"
          >
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white">
                <ActiveTabIcon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <span className="inline-block rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                  Tab Aktif
                </span>
                <h2
                  id="active-tab-heading"
                  className="mt-1.5 text-base font-bold text-slate-900"
                >
                  Halaman {currentTab.label}
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-slate-500">
                  {currentTab.description}
                </p>
              </div>
            </div>
          </section>

          {/* Logged-in User Info Card */}
          <section
            aria-label="Informasi Akun"
            className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-700">
                <User className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-slate-400">
                  Masuk sebagai
                </p>
                <p
                  id="user-email-display"
                  className="truncate text-sm font-semibold text-slate-900"
                >
                  {userEmail}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                Aktif
              </span>
            </div>
          </section>

          {/* Supabase Connection & RLS Status Card */}
          <section
            aria-label="Status Koneksi Supabase"
            className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-slate-500" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Status Koneksi Supabase
                </h2>
              </div>

              <button
                id="recheck-supabase-button"
                type="button"
                onClick={checkSupabaseConnection}
                disabled={dbCheck.status === 'checking'}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${
                    dbCheck.status === 'checking' ? 'animate-spin' : ''
                  }`}
                />
                <span>Uji Ulang</span>
              </button>
            </div>

            <div className="mt-3 rounded-xl bg-slate-50 p-3.5">
              <div className="flex items-start gap-2.5">
                {dbCheck.status === 'checking' && (
                  <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-slate-500" />
                )}
                {dbCheck.status === 'connected' && (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                )}
                {dbCheck.status === 'error' && (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      id="supabase-status-badge"
                      className={`text-xs font-semibold ${
                        dbCheck.status === 'connected'
                          ? 'text-emerald-700'
                          : dbCheck.status === 'error'
                            ? 'text-rose-700'
                            : 'text-slate-700'
                      }`}
                    >
                      {dbCheck.status === 'checking' && 'Memeriksa Koneksi...'}
                      {dbCheck.status === 'connected' &&
                        'Terhubung & RLS Aman'}
                      {dbCheck.status === 'error' &&
                        'Koneksi / RLS Bermasalah'}
                    </span>
                    {formattedCheckedAt && dbCheck.status !== 'checking' && (
                      <span className="text-[11px] text-slate-400">
                        • {formattedCheckedAt}
                      </span>
                    )}
                  </div>

                  {dbCheck.status === 'error' ? (
                    <div className="mt-1.5 space-y-1 text-xs leading-relaxed text-rose-700 break-words">
                      <p>
                        <span className="font-semibold">error.message:</span>{' '}
                        <span className="font-mono">
                          {dbCheck.errorMessage || dbCheck.message}
                        </span>
                      </p>
                      <p>
                        <span className="font-semibold">error.code:</span>{' '}
                        <span className="font-mono">
                          {dbCheck.errorCode ?? '-'}
                        </span>
                      </p>
                    </div>
                  ) : (
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 break-words">
                      {dbCheck.message}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </section>
        </main>

        {/* Bottom Navigation Bar */}
        <nav
          aria-label="Navigasi Utama"
          className="fixed bottom-0 inset-x-0 z-30"
        >
          <div className="mx-auto w-full max-w-md border-t border-slate-200/80 bg-white/95 backdrop-blur-md safe-area-bottom">
            <ul className="grid grid-cols-4 px-2 pt-2">
              {NAV_TABS.map((tab) => {
                const Icon = tab.icon
                const isActive = activeTab === tab.id
                return (
                  <li key={tab.id}>
                    <button
                      id={`nav-tab-${tab.id}`}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`flex w-full flex-col items-center justify-center gap-1 rounded-xl py-1.5 transition ${
                        isActive
                          ? 'text-slate-900'
                          : 'text-slate-400 hover:text-slate-600'
                      }`}
                    >
                      <span
                        className={`flex h-7 w-12 items-center justify-center rounded-full transition ${
                          isActive ? 'bg-slate-900 text-white' : 'bg-transparent'
                        }`}
                      >
                        <Icon className="h-4 w-4" strokeWidth={isActive ? 2.25 : 2} />
                      </span>
                      <span
                        className={`text-[11px] leading-none ${
                          isActive ? 'font-semibold' : 'font-medium'
                        }`}
                      >
                        {tab.label}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        </nav>
      </div>
    </div>
  )
}
