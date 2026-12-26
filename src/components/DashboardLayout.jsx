import { useCallback, useEffect, useState } from 'react'
import {
  AlertCircle,
  Bell,
  BellOff,
  CalendarCheck,
  Info,
  Loader2,
  LogOut,
  PieChart,
  Wallet,
  Wrench,
  X,
} from 'lucide-react'
import {
  disableNotifications,
  enableNotifications,
  getNotificationDiagnostics,
  getNotificationStatus,
  isOneSignalConfigured,
} from '../lib/onesignal'
import { supabase } from '../lib/supabase'
import AgendaTab from './AgendaTab'
import AnalysisTab from './AnalysisTab'
import FinanceTab from './FinanceTab'
import ServiceTab from './ServiceTab'

const NAV_TABS = [
  { id: 'keuangan', label: 'Keuangan', icon: Wallet },
  { id: 'agenda', label: 'Agenda', icon: CalendarCheck },
  { id: 'servis', label: 'Servis', icon: Wrench },
  { id: 'analisis', label: 'Analisis', icon: PieChart },
]

export default function DashboardLayout({ session }) {
  const [activeTab, setActiveTab] = useState('keuangan')
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')

  // State Notifikasi OneSignal
  const [isNotifModalOpen, setIsNotifModalOpen] = useState(false)
  const [notifState, setNotifState] = useState({
    configured: isOneSignalConfigured,
    supported: true,
    optedIn: false,
    permission: 'default',
  })
  const [isNotifLoading, setIsNotifLoading] = useState(false)
  const [notifError, setNotifError] = useState('')

  const currentTab =
    NAV_TABS.find((tab) => tab.id === activeTab) ?? NAV_TABS[0]
  const userId = session?.user?.id

  const refreshNotificationStatus = useCallback(async () => {
    if (!isOneSignalConfigured) return
    setNotifError('')
    try {
      const status = await getNotificationStatus()
      setNotifState(status)
    } catch (err) {
      setNotifError(
        err?.message || 'Gagal memeriksa status notifikasi OneSignal.',
      )
    }
  }, [])

  useEffect(() => {
    if (!isOneSignalConfigured) return undefined
    let isMounted = true
    getNotificationStatus()
      .then((status) => {
        if (isMounted) setNotifState(status)
      })
      .catch(() => {
        // Biarkan silent saat startup; error akan ditampilkan jika user membuka modal
      })
    return () => {
      isMounted = false
    }
  }, [])

  const handleOpenNotifModal = () => {
    setIsNotifModalOpen(true)
    refreshNotificationStatus()
  }

  const handleToggleNotification = async () => {
    if (!isOneSignalConfigured || isNotifLoading) return
    setIsNotifLoading(true)
    setNotifError('')
    try {
      const nextStatus = notifState.optedIn
        ? await disableNotifications()
        : await enableNotifications()
      setNotifState(nextStatus)
    } catch (err) {
      setNotifError(
        err?.message || 'Gagal mengubah pengaturan notifikasi. Coba lagi.',
      )
    } finally {
      setIsNotifLoading(false)
    }
  }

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

  return (
    <div className="min-h-dvh w-full bg-slate-100">
      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-slate-50 sm:border-x sm:border-slate-200/80 sm:shadow-sm">
        {/* Top Sticky Header */}
        <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 backdrop-blur-md safe-area-top">
          <div className="flex items-center justify-between gap-2 px-4 py-3.5">
            <div className="min-w-0">
              <p className="text-[11px] font-medium tracking-wide text-slate-400 uppercase">
                My Life Manager
              </p>
              <h1 className="truncate text-lg font-bold tracking-tight text-slate-900">
                {currentTab.label}
              </h1>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                id="notification-settings-button"
                type="button"
                onClick={handleOpenNotifModal}
                aria-label="Pengaturan Notifikasi"
                title="Pengaturan Notifikasi"
                className={`relative inline-flex h-9 w-9 items-center justify-center rounded-xl border transition active:scale-[0.98] ${
                  notifState.optedIn
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100/70'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                {notifState.optedIn ? (
                  <Bell className="h-4 w-4" />
                ) : (
                  <BellOff className="h-4 w-4" />
                )}
                {notifState.optedIn && (
                  <span
                    className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-emerald-500"
                    aria-hidden="true"
                  />
                )}
              </button>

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
          </div>
        </header>

        {/* Main Scrollable Content */}
        <main className="flex-1 px-4 pt-5 pb-24">
          {logoutError && (
            <div
              role="alert"
              className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"
            >
              {logoutError}
            </div>
          )}

          {activeTab === 'keuangan' && <FinanceTab userId={userId} />}
          {activeTab === 'agenda' && <AgendaTab userId={userId} />}
          {activeTab === 'servis' && <ServiceTab userId={userId} />}
          {activeTab === 'analisis' && <AnalysisTab userId={userId} />}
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
                          isActive
                            ? 'bg-slate-900 text-white'
                            : 'bg-transparent'
                        }`}
                      >
                        <Icon
                          className="h-4 w-4"
                          strokeWidth={isActive ? 2.25 : 2}
                        />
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

        {/* Modal Pengaturan Notifikasi */}
        {isNotifModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="notif-modal-title"
          >
            <div className="w-full max-w-md rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Bell className="h-4 w-4 text-slate-700" />
                  <h2
                    id="notif-modal-title"
                    className="text-base font-bold text-slate-900"
                  >
                    Pengaturan Notifikasi
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setIsNotifModalOpen(false)}
                  aria-label="Tutup pengaturan notifikasi"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 space-y-3.5">
                {!isOneSignalConfigured ? (
                  <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs leading-relaxed text-amber-800">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <div>
                      <p className="font-semibold text-amber-900">
                        OneSignal App ID belum diatur
                      </p>
                      <p className="mt-0.5">
                        Tambahkan{' '}
                        <code className="font-mono">VITE_ONESIGNAL_APP_ID</code>{' '}
                        di environment variables (lokal maupun Vercel) untuk
                        mengaktifkan push notification.
                      </p>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Status Saat Ini */}
                    <div className="flex items-center justify-between rounded-2xl bg-slate-50 px-4 py-3.5">
                      <div>
                        <p className="text-[11px] font-medium text-slate-400">
                          Status Notifikasi
                        </p>
                        <p className="mt-0.5 text-sm font-bold text-slate-900">
                          {notifState.optedIn ? 'Aktif' : 'Belum Aktif'}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                          notifState.optedIn
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            notifState.optedIn
                              ? 'bg-emerald-500'
                              : 'bg-slate-400'
                          }`}
                        />
                        {notifState.optedIn ? 'Aktif' : 'Belum Aktif'}
                      </span>
                    </div>

                    {!notifState.supported && (
                      <div className="rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-800">
                        Browser atau perangkat ini belum mendukung Push
                        Notification secara langsung.
                      </div>
                    )}

                    {notifError && (
                      <div
                        role="alert"
                        className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-700"
                      >
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                        <span>{notifError}</span>
                      </div>
                    )}

                    {/* Tombol Aktifkan / Nonaktifkan */}
                    <button
                      id="toggle-notification-button"
                      type="button"
                      onClick={handleToggleNotification}
                      disabled={isNotifLoading || !notifState.supported}
                      className={`flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 ${
                        notifState.optedIn
                          ? 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          : 'bg-slate-900 text-white hover:bg-slate-800'
                      }`}
                    >
                      {isNotifLoading ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Memproses...</span>
                        </>
                      ) : notifState.optedIn ? (
                        <>
                          <BellOff className="h-4 w-4" />
                          <span>Nonaktifkan Notifikasi</span>
                        </>
                      ) : (
                        <>
                          <Bell className="h-4 w-4" />
                          <span>Aktifkan Notifikasi</span>
                        </>
                      )}
                    </button>
                  </>
                )}

                {/* Catatan khusus iOS / iPadOS */}
                <div className="flex items-start gap-2.5 rounded-2xl border border-slate-200/80 bg-slate-50 px-3.5 py-3 text-xs leading-relaxed text-slate-600">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                  <p>
                    <span className="font-semibold text-slate-700">
                      Khusus pengguna iOS/iPadOS:
                    </span>{' '}
                    Pastikan aplikasi ini sudah ditambahkan ke layar utama
                    melalui menu Share &rarr;{' '}
                    <span className="font-semibold">Add to Home Screen</span>{' '}
                    terlebih dahulu agar push notification dapat berfungsi.
                  </p>
                </div>

                {/* Info Diagnosa */}
                {(() => {
                  const diag = getNotificationDiagnostics()
                  const rawErr =
                    notifError || (diag.rawError !== '-' ? diag.rawError : '-')
                  return (
                    <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-3 text-[11px] text-slate-600">
                      <p className="mb-1.5 font-semibold uppercase tracking-wider text-slate-400">
                        Info Diagnosa
                      </p>
                      <dl className="space-y-1 font-mono">
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-400">App ID:</dt>
                          <dd className="text-right font-semibold text-slate-700">
                            {diag.appIdStatus}
                          </dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-400">SDK CDN:</dt>
                          <dd className="text-right font-semibold text-slate-700">
                            {diag.sdkCdnStatus}
                          </dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="shrink-0 text-slate-400">
                            Service Worker:
                          </dt>
                          <dd className="break-all text-right text-slate-700">
                            {diag.serviceWorkerUrl}
                          </dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-400">Izin Browser:</dt>
                          <dd className="text-right font-semibold text-slate-700">
                            {diag.browserPermission}
                          </dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="shrink-0 text-slate-400">
                            Error Asli:
                          </dt>
                          <dd
                            className={`break-words text-right ${
                              rawErr !== '-'
                                ? 'font-semibold text-rose-600'
                                : 'text-slate-500'
                            }`}
                          >
                            {rawErr}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  )
                })()}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
