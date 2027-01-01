import { useCallback, useEffect, useState } from 'react'
import {
  AlertCircle,
  Bell,
  BellOff,
  CalendarCheck,
  HeartHandshake,
  Home,
  Info,
  Loader2,
  LogOut,
  Moon,
  PieChart,
  Plus,
  ShieldCheck,
  Sun,
  Target,
  User,
  Users,
  Wallet,
  Wrench,
  X,
  Zap,
} from 'lucide-react'
import { useWorkspace } from '../context/WorkspaceContext'
import {
  getWebPushDiagnostics,
  subscribeWebPush,
  unsubscribeWebPush,
} from '../lib/webPush'
import {
  clearPinConfig,
  getPinConfig,
  isPinBypassActive,
  markLastActive,
  shouldAutoLockAfterInactivity,
  shouldLockOnInitialLoad,
} from '../lib/security'
import { supabase } from '../lib/supabase'
import AdminUsersModal from './AdminUsersModal'
import AgendaTab from './AgendaTab'
import AnalysisTab from './AnalysisTab'
import FinanceTab from './FinanceTab'
import HomeTab from './HomeTab'
import PinLockScreen from './PinLockScreen'
import PlanningTab from './PlanningTab'
import QuickAddAiModal from './QuickAddAiModal'
import SecurityDataModal from './SecurityDataModal'
import ServiceTab from './ServiceTab'
import TransactionModal from './TransactionModal'
import WorkspaceModal from './WorkspaceModal'

const NAV_TABS = [
  { id: 'beranda', label: 'Beranda', icon: Home },
  { id: 'keuangan', label: 'Keuangan', icon: Wallet },
  { id: 'rencana', label: 'Rencana', icon: Target },
  { id: 'agenda', label: 'Agenda', icon: CalendarCheck },
  { id: 'servis', label: 'Servis', icon: Wrench },
  { id: 'analisis', label: 'Analisis', icon: PieChart },
]

export default function DashboardLayout({
  session,
  profile,
  onProfileUpdate,
}) {
  const { workspaces, activeWorkspace, setActiveWorkspaceById } = useWorkspace()
  const isAdmin = profile?.role === 'admin'
  const [activeTab, setActiveTab] = useState('beranda')
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false)
  const [isWorkspaceModalOpen, setIsWorkspaceModalOpen] = useState(false)
  const [isAdminUsersModalOpen, setIsAdminUsersModalOpen] = useState(false)
  const [pendingUsersCount, setPendingUsersCount] = useState(0)
  const [financeRefreshKey, setFinanceRefreshKey] = useState(0)
  const [planningSubTab, setPlanningSubTab] = useState(null)
  const [budgetAlertMessage, setBudgetAlertMessage] = useState('')
  const [undoToast, setUndoToast] = useState(null) // { id, amount, type }
  const [isUndoingTx, setIsUndoingTx] = useState(false)
  const [hideFab, setHideFab] = useState(false)
  const [isQuickAddAiOpen, setIsQuickAddAiOpen] = useState(false)

  // Tangani PWA App Shortcuts (?action=quick-add | ?action=scan-receipt)
  useEffect(() => {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const action = params.get('action')
    if (action === 'quick-add') {
      setIsQuickAddAiOpen(true)
      window.history.replaceState({}, '', window.location.pathname)
    } else if (action === 'scan-receipt') {
      setIsQuickAddOpen(true)
      window.history.replaceState({}, '', window.location.pathname)
    }
  }, [])

  useEffect(() => {
    if (!undoToast) return undefined
    const timer = setTimeout(() => setUndoToast(null), 5000)
    return () => clearTimeout(timer)
  }, [undoToast])

  const handleTransactionCreated = (txInfo) => {
    if (txInfo?.id) {
      setUndoToast(txInfo)
    }
  }

  const handleUndoTransaction = async () => {
    if (!supabase || !undoToast?.id || isUndoingTx) return
    setIsUndoingTx(true)
    try {
      const { error } = await supabase
        .from('transactions')
        .delete()
        .eq('id', undoToast.id)
      if (!error) {
        setUndoToast(null)
        setFinanceRefreshKey((k) => k + 1)
      }
    } finally {
      setIsUndoingTx(false)
    }
  }

  // Preferensi Notifikasi dari profiles.notification_prefs
  const [notifPrefs, setNotifPrefs] = useState(() => ({
    enabled: profile?.notification_prefs?.enabled ?? true,
    bills: profile?.notification_prefs?.bills ?? true,
    agendas: profile?.notification_prefs?.agendas ?? true,
    services: profile?.notification_prefs?.services ?? true,
    habits: profile?.notification_prefs?.habits ?? true,
    reminder_time: profile?.notification_prefs?.reminder_time || '08:00',
  }))
  const [isSavingPrefs, setIsSavingPrefs] = useState(false)
  const [prefsNotice, setPrefsNotice] = useState('')

  useEffect(() => {
    if (profile?.notification_prefs) {
      setNotifPrefs({
        enabled: profile.notification_prefs.enabled ?? true,
        bills: profile.notification_prefs.bills ?? true,
        agendas: profile.notification_prefs.agendas ?? true,
        services: profile.notification_prefs.services ?? true,
        habits: profile.notification_prefs.habits ?? true,
        reminder_time: profile.notification_prefs.reminder_time || '08:00',
      })
    }
  }, [profile?.notification_prefs])

  useEffect(() => {
    if (!isAdmin || !supabase) return undefined
    let active = true
    supabase
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'pending')
      .then(({ count }) => {
        if (active) setPendingUsersCount(count || 0)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [isAdmin])

  // Kunci PIN Aplikasi & Pengaturan Keamanan/Data
  const [pinConfig, setPinConfig] = useState(() => getPinConfig())
  const [isLocked, setIsLocked] = useState(() =>
    shouldLockOnInitialLoad(getPinConfig()),
  )
  const [isSecurityModalOpen, setIsSecurityModalOpen] = useState(false)

  useEffect(() => {
    if (!pinConfig.enabled || pinConfig.autoLockMode !== '5min') {
      return undefined
    }

    if (!isLocked) markLastActive()
    const handleActivity = () => {
      if (!isLocked) markLastActive()
    }
    const handleVisibility = () => {
      if (isPinBypassActive()) {
        markLastActive()
        return
      }
      if (
        document.visibilityState === 'visible' &&
        shouldAutoLockAfterInactivity(pinConfig.autoLockMode)
      ) {
        setIsLocked(true)
      }
    }

    window.addEventListener('pointerdown', handleActivity)
    window.addEventListener('keydown', handleActivity)
    document.addEventListener('visibilitychange', handleVisibility)

    const interval = setInterval(() => {
      if (isPinBypassActive()) {
        markLastActive()
        return
      }
      if (!isLocked && shouldAutoLockAfterInactivity(pinConfig.autoLockMode)) {
        setIsLocked(true)
      }
    }, 30000)

    return () => {
      window.removeEventListener('pointerdown', handleActivity)
      window.removeEventListener('keydown', handleActivity)
      document.removeEventListener('visibilitychange', handleVisibility)
      clearInterval(interval)
    }
  }, [pinConfig.enabled, pinConfig.autoLockMode, isLocked])

  // Privasi saldo (sinkron antara Keuangan & Rencana)
  const [hideBalances, setHideBalances] = useState(() => {
    try {
      return localStorage.getItem('lm_hide_balance') === 'true'
    } catch {
      return false
    }
  })

  const toggleHideBalances = () => {
    setHideBalances((prev) => {
      const next = !prev
      try {
        localStorage.setItem('lm_hide_balance', String(next))
      } catch {
        // ignore storage errors
      }
      return next
    })
  }

  const handleBudgetAlert = (msg) => {
    setBudgetAlertMessage(msg)
  }

  // Dark Mode (persisted in localStorage)
  const [isDarkMode, setIsDarkMode] = useState(() => {
    try {
      return localStorage.getItem('lm_theme') === 'dark'
    } catch {
      return false
    }
  })

  useEffect(() => {
    const root = document.documentElement
    if (isDarkMode) {
      root.classList.add('dark')
    } else {
      root.classList.remove('dark')
    }
    try {
      localStorage.setItem('lm_theme', isDarkMode ? 'dark' : 'light')
    } catch {
      // ignore storage errors
    }
  }, [isDarkMode])

  // State Notifikasi Web Push (VAPID)
  const [isNotifModalOpen, setIsNotifModalOpen] = useState(false)
  const [notifState, setNotifState] = useState({
    supported: true,
    optedIn: false,
    permission: 'default',
  })
  const [pushDiag, setPushDiag] = useState({
    permission: 'default',
    swActive: false,
    subscribedInBrowser: false,
    savedInDb: false,
    vapidConfigured: false,
  })
  const [isNotifLoading, setIsNotifLoading] = useState(false)
  const [isSendingServerTest, setIsSendingServerTest] = useState(false)
  const [isTestingCron, setIsTestingCron] = useState(false)
  const [notifError, setNotifError] = useState('')

  const currentTab =
    NAV_TABS.find((tab) => tab.id === activeTab) ?? NAV_TABS[0]
  const userId = session?.user?.id
  const userEmail = session?.user?.email ?? ''

  const refreshNotificationStatus = useCallback(async () => {
    setNotifError('')
    try {
      const diag = await getWebPushDiagnostics(userId)
      setPushDiag(diag)
      setNotifState((prev) => ({
        ...prev,
        supported: diag.supported,
        permission: diag.permission,
        optedIn: Boolean(diag.savedInDb && diag.permission === 'granted'),
      }))
    } catch (err) {
      setNotifError(
        err?.message || 'Gagal memeriksa status notifikasi perangkat.',
      )
    }
  }, [userId])

  useEffect(() => {
    if (!userId) return undefined
    let isMounted = true
    getWebPushDiagnostics(userId)
      .then((diag) => {
        if (!isMounted) return
        setPushDiag(diag)
        setNotifState((prev) => ({
          ...prev,
          supported: diag.supported,
          permission: diag.permission,
          optedIn: Boolean(diag.savedInDb && diag.permission === 'granted'),
        }))
      })
      .catch(() => {})
    return () => {
      isMounted = false
    }
  }, [userId])

  const handleOpenNotifModal = () => {
    setIsNotifModalOpen(true)
    refreshNotificationStatus()
  }

  const handleToggleNotification = async () => {
    if (isNotifLoading) return
    setIsNotifLoading(true)
    setNotifError('')
    setPrefsNotice('')
    try {
      if (notifState.optedIn || pushDiag.savedInDb) {
        await unsubscribeWebPush(userId)
        setPrefsNotice('Notifikasi background dinonaktifkan untuk perangkat ini.')
      } else {
        await subscribeWebPush(userId)
        setPrefsNotice(
          'Notifikasi background (Web Push) aktif & perangkat tersimpan di database!',
        )
      }
      await refreshNotificationStatus()
    } catch (err) {
      setNotifError(
        err?.message || 'Gagal mengubah pengaturan notifikasi. Coba lagi.',
      )
    } finally {
      setIsNotifLoading(false)
    }
  }

  const handleSaveNotificationPrefs = async () => {
    if (!supabase || !userId || isSavingPrefs) return
    setIsSavingPrefs(true)
    setNotifError('')
    setPrefsNotice('')
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ notification_prefs: notifPrefs })
        .eq('id', userId)
      if (error) throw error

      if (onProfileUpdate && profile) {
        onProfileUpdate({ ...profile, notification_prefs: notifPrefs })
      }
      setPrefsNotice('Pengaturan notifikasi berhasil disimpan!')
      setTimeout(() => setPrefsNotice(''), 3000)
    } catch (err) {
      setNotifError(err?.message || 'Gagal menyimpan pengaturan notifikasi.')
    } finally {
      setIsSavingPrefs(false)
    }
  }

  const handleSendTestNotification = async () => {
    if (isSendingServerTest) return
    setNotifError('')
    setPrefsNotice('')
    if (!userId) {
      setNotifError('Sesi pengguna tidak ditemukan.')
      return
    }
    setIsSendingServerTest(true)
    setPrefsNotice(
      'Mengirim tes push dari server dalam 5 detik... Silakan minimize/tutup aplikasi untuk mengetes notif background!',
    )
    try {
      const response = await fetch('/api/push/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, delaySeconds: 5 }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(
          data?.error || `Server mengembalikan error (${response.status}).`,
        )
      }
      setPrefsNotice(
        data?.message || 'Tes notifikasi berhasil dikirim dari server!',
      )
      await refreshNotificationStatus()
    } catch (err) {
      setPrefsNotice('')
      setNotifError(
        err?.message || 'Gagal mengirim tes notifikasi dari server.',
      )
    } finally {
      setIsSendingServerTest(false)
    }
  }

  const handleTestCronReminders = async () => {
    if (isTestingCron || !userId) return
    setIsTestingCron(true)
    setNotifError('')
    setPrefsNotice('')
    try {
      const response = await fetch('/api/cron-reminders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ testUserId: userId }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(
          data?.error || `Cron mengembalikan error (${response.status}).`,
        )
      }
      setPrefsNotice(
        data?.message ||
          `Cron sukses! (${data?.notificationsSent || 0} notifikasi terkirim).`,
      )
    } catch (err) {
      setNotifError(err?.message || 'Gagal menjalankan tes cron pengingat.')
    } finally {
      setIsTestingCron(false)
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
    <div className="min-h-dvh w-full bg-slate-50 transition-colors duration-200 dark:bg-slate-950">
      {/* Sidebar Tetap untuk Tablet & Laptop (>= md / 768px) */}
      <aside
        aria-label="Navigasi Sidebar"
        className="hidden transition-colors duration-200 md:fixed md:inset-y-0 md:left-0 md:z-30 md:flex md:w-60 md:flex-col md:border-r md:border-slate-200/80 md:bg-white dark:md:border-slate-800 dark:md:bg-slate-900"
      >
        {/* Brand */}
        <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-5 dark:border-slate-800">
          <img
            src="/logo.png"
            alt="My Life Manager"
            className="h-10 w-10 shrink-0 rounded-xl object-cover shadow-xs ring-1 ring-slate-200/80 dark:ring-slate-700/80"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold tracking-tight text-slate-900 dark:text-white">
              My Life Manager
            </p>
            {userEmail && (
              <p className="truncate text-[11px] text-slate-400 dark:text-slate-400">
                {userEmail}
              </p>
            )}
          </div>
        </div>

        {/* Switcher Ruang Kerja (Pribadi vs Ruang Bersama) */}
        <div className="border-b border-slate-100 px-3 py-3 dark:border-slate-800">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80">
            <button
              id="sidebar-ws-personal"
              type="button"
              onClick={() => setActiveWorkspaceById(null)}
              className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold transition ${
                !activeWorkspace
                  ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
              }`}
            >
              <User className="h-3 w-3" />
              <span>Pribadi</span>
            </button>
            <button
              id="sidebar-ws-shared"
              type="button"
              onClick={() => {
                if (workspaces.length > 0) {
                  setActiveWorkspaceById(workspaces[0].id)
                } else {
                  setIsWorkspaceModalOpen(true)
                }
              }}
              className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold transition ${
                activeWorkspace
                  ? 'bg-fuchsia-600 text-white shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
              }`}
            >
              <HeartHandshake className="h-3 w-3" />
              <span className="truncate">
                {workspaces[0]?.name ? 'Bersama' : 'Gabung'}
              </span>
            </button>
          </div>
          <button
            id="sidebar-manage-workspace"
            type="button"
            onClick={() => setIsWorkspaceModalOpen(true)}
            className="mt-1.5 w-full rounded-lg py-1 text-center text-[11px] font-medium text-fuchsia-600 transition hover:bg-fuchsia-50 dark:text-fuchsia-400 dark:hover:bg-fuchsia-500/10"
          >
            {activeWorkspace
              ? `Ruang: ${activeWorkspace.name} • Kelola`
              : 'Kelola Ruang Bersama'}
          </button>
        </div>

        {/* Menu Navigasi */}
        <nav className="flex-1 space-y-1 px-3 py-4">
          {NAV_TABS.map((tab) => {
            const Icon = tab.icon
            const isActive = activeTab === tab.id
            return (
              <button
                key={tab.id}
                id={`sidebar-tab-${tab.id}`}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm transition-colors duration-200 ${
                  isActive
                    ? 'bg-slate-900 font-semibold text-white shadow-2xs dark:bg-emerald-500/15 dark:text-emerald-400'
                    : 'font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-200'
                }`}
              >
                <Icon
                  className="h-4 w-4 shrink-0"
                  strokeWidth={isActive ? 2.25 : 2}
                />
                <span>{tab.label}</span>
              </button>
            )
          })}
        </nav>

        {/* Footer Sidebar: Dark Mode, Notifikasi & Logout */}
        <div className="space-y-2 border-t border-slate-100 p-3 dark:border-slate-800">
          <button
            id="sidebar-theme-button"
            type="button"
            onClick={() => setIsDarkMode((prev) => !prev)}
            className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition-colors duration-200 hover:bg-slate-50 dark:border-slate-700/60 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <span className="flex items-center gap-2.5">
              {isDarkMode ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4 text-slate-500" />
              )}
              <span>{isDarkMode ? 'Mode Terang' : 'Mode Gelap'}</span>
            </span>
          </button>

          {isAdmin && (
            <button
              id="sidebar-admin-users-button"
              type="button"
              onClick={() => setIsAdminUsersModalOpen(true)}
              className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition-colors duration-200 hover:bg-slate-50 dark:border-slate-700/60 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <span className="flex items-center gap-2.5">
                <Users className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                <span>Kelola Pengguna</span>
              </span>
              {pendingUsersCount > 0 && (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1.5 text-[10px] font-bold text-white">
                  {pendingUsersCount}
                </span>
              )}
            </button>
          )}

          <button
            id="sidebar-security-button"
            type="button"
            onClick={() => setIsSecurityModalOpen(true)}
            className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition-colors duration-200 hover:bg-slate-50 dark:border-slate-700/60 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <span className="flex items-center gap-2.5">
              <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>Keamanan &amp; Data</span>
            </span>
          </button>

          <button
            id="sidebar-notification-button"
            type="button"
            onClick={handleOpenNotifModal}
            className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-colors duration-200 ${
              notifState.optedIn
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100/70 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/20'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700/60 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <span className="flex items-center gap-2.5">
              {notifState.optedIn ? (
                <Bell className="h-4 w-4" />
              ) : (
                <BellOff className="h-4 w-4 text-slate-500 dark:text-slate-400" />
              )}
              <span>Notifikasi</span>
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                notifState.optedIn
                  ? 'bg-emerald-200/70 text-emerald-800 dark:bg-emerald-500/25 dark:text-emerald-200'
                  : 'bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-300'
              }`}
            >
              {notifState.optedIn ? 'Aktif' : 'Off'}
            </span>
          </button>

          <button
            id="sidebar-logout-button"
            type="button"
            onClick={handleLogout}
            disabled={isLoggingOut}
            className="flex w-full items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition-colors duration-200 hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700/60 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {isLoggingOut ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <LogOut className="h-4 w-4 text-slate-500 dark:text-slate-400" />
            )}
            <span>{isLoggingOut ? 'Keluar...' : 'Logout'}</span>
          </button>
        </div>
      </aside>

      {/* Wrapper Area Konten Utama */}
      <div className="flex min-h-dvh flex-col md:pl-60">
        {/* Top Sticky Header (khusus Mobile < md) */}
        <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 backdrop-blur-md safe-area-top md:hidden">
          <div className="flex items-center justify-between gap-2 px-4 py-3.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <img
                src="/logo.png"
                alt="My Life Manager"
                className="h-9 w-9 shrink-0 rounded-xl object-cover shadow-xs ring-1 ring-slate-200/80 dark:ring-slate-700/80"
              />
              <div className="min-w-0">
                <p className="text-[11px] font-medium tracking-wide text-slate-400 uppercase">
                  My Life Manager
                </p>
                <h1 className="truncate text-lg font-bold tracking-tight text-slate-900">
                  {currentTab.label}
                </h1>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                id="mobile-theme-button"
                type="button"
                onClick={() => setIsDarkMode((prev) => !prev)}
                aria-label={isDarkMode ? 'Aktifkan Mode Terang' : 'Aktifkan Mode Gelap'}
                title={isDarkMode ? 'Mode Terang' : 'Mode Gelap'}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 active:scale-[0.98]"
              >
                {isDarkMode ? (
                  <Sun className="h-4 w-4 text-amber-500" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </button>

              {isAdmin && (
                <button
                  id="mobile-admin-users-button"
                  type="button"
                  onClick={() => setIsAdminUsersModalOpen(true)}
                  aria-label="Kelola Pengguna"
                  title="Kelola Pengguna"
                  className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 active:scale-[0.98]"
                >
                  <Users className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                  {pendingUsersCount > 0 && (
                    <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-bold text-white">
                      {pendingUsersCount}
                    </span>
                  )}
                </button>
              )}

              <button
                id="mobile-security-button"
                type="button"
                onClick={() => setIsSecurityModalOpen(true)}
                aria-label="Pengaturan Keamanan & Data"
                title="Keamanan & Data"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 active:scale-[0.98]"
              >
                <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              </button>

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
          {/* Switcher Ruang Kerja (khusus Mobile < md) */}
          <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-4 py-2 dark:border-slate-800">
            <div className="inline-flex rounded-xl bg-slate-100 p-0.5 dark:bg-slate-800/80">
              <button
                type="button"
                onClick={() => setActiveWorkspaceById(null)}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  !activeWorkspace
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <User className="h-3 w-3" />
                <span>Pribadi</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (workspaces.length > 0) {
                    setActiveWorkspaceById(workspaces[0].id)
                  } else {
                    setIsWorkspaceModalOpen(true)
                  }
                }}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  activeWorkspace
                    ? 'bg-fuchsia-600 text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <HeartHandshake className="h-3 w-3" />
                <span>
                  {activeWorkspace ? activeWorkspace.name : 'Ruang Bersama'}
                </span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => setIsWorkspaceModalOpen(true)}
              className="text-[11px] font-semibold text-fuchsia-600 hover:underline dark:text-fuchsia-400"
            >
              Kelola
            </button>
          </div>
        </header>

        {/* Main Scrollable Content */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-5 pb-24 md:px-8 md:py-8">
          {/* Banner Indikator Ruang Bersama */}
          {activeWorkspace && (
            <div className="mb-4 flex items-center justify-between gap-2 rounded-2xl border border-fuchsia-200/80 bg-fuchsia-50/70 px-4 py-2.5 text-xs dark:border-fuchsia-500/30 dark:bg-fuchsia-500/10">
              <div className="flex items-center gap-2 text-fuchsia-800 dark:text-fuchsia-300">
                <HeartHandshake className="h-4 w-4 shrink-0" />
                <span>
                  Mode Ruang Bersama:{' '}
                  <strong className="font-bold">{activeWorkspace.name}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsWorkspaceModalOpen(true)}
                className="shrink-0 text-[11px] font-semibold text-fuchsia-700 hover:underline dark:text-fuchsia-300"
              >
                Info &amp; Kode
              </button>
            </div>
          )}
          {/* Desktop / Tablet Page Title */}
          <div className="mb-6 hidden md:flex md:items-center md:justify-between">
            <div>
              <p className="text-xs font-medium tracking-wide text-slate-400 uppercase">
                My Life Manager
              </p>
              <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
                {currentTab.label}
              </h1>
            </div>
          </div>

          {logoutError && (
            <div
              role="alert"
              className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"
            >
              {logoutError}
            </div>
          )}

          {budgetAlertMessage && (
            <div
              role="alert"
              className="mb-4 flex items-start justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>{budgetAlertMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setBudgetAlertMessage('')}
                aria-label="Tutup peringatan anggaran"
                className="rounded-lg p-1 text-amber-700 hover:bg-amber-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {activeTab === 'beranda' && (
            <HomeTab
              userId={userId}
              refreshKey={financeRefreshKey}
              hideBalances={hideBalances}
              onToggleHideBalances={toggleHideBalances}
              onNavigateTab={(tab, sub) => {
                if (tab === 'rencana' && sub) {
                  setPlanningSubTab(sub)
                }
                setActiveTab(tab)
              }}
              onFinanceChanged={() => setFinanceRefreshKey((k) => k + 1)}
              notificationPrefs={notifPrefs}
            />
          )}
          {activeTab === 'keuangan' && (
            <FinanceTab
              userId={userId}
              refreshKey={financeRefreshKey}
              hideBalances={hideBalances}
              onToggleHideBalances={toggleHideBalances}
              onBudgetAlert={handleBudgetAlert}
              onTransactionCreated={handleTransactionCreated}
              onMultiSelectChange={setHideFab}
            />
          )}
          {activeTab === 'rencana' && (
            <PlanningTab
              userId={userId}
              refreshKey={financeRefreshKey}
              hideBalances={hideBalances}
              onFinanceChanged={() => setFinanceRefreshKey((k) => k + 1)}
              initialSubTab={planningSubTab}
            />
          )}
          {activeTab === 'agenda' && <AgendaTab userId={userId} />}
          {activeTab === 'servis' && <ServiceTab userId={userId} />}
          {activeTab === 'analisis' && (
            <AnalysisTab userId={userId} refreshKey={financeRefreshKey} />
          )}
        </main>

        {/* Floating Undo Toast (5 detik setelah transaksi tercatat) */}
        {undoToast && (
          <div className="fixed right-4 bottom-24 left-4 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-slate-900 px-4 py-3 text-xs text-white shadow-2xl md:right-8 md:bottom-24 md:left-auto dark:border-emerald-500/40 dark:bg-slate-800">
            <span className="font-semibold">Transaksi berhasil dicatat</span>
            <button
              type="button"
              disabled={isUndoingTx}
              onClick={handleUndoTransaction}
              className="shrink-0 rounded-lg bg-emerald-500 px-3 py-1.5 text-[11px] font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
            >
              {isUndoingTx ? 'Membatalkan...' : 'Batalkan (Undo)'}
            </button>
          </div>
        )}

        {/* Floating Action Buttons: Quick-Add AI & Catat Transaksi (+) */}
        {!(activeTab === 'keuangan' && hideFab) && (
          <div className="fixed right-4 bottom-20 z-30 flex flex-col items-end gap-2.5 md:right-8 md:bottom-8">
            <button
              id="fab-quick-add-ai"
              type="button"
              onClick={() => setIsQuickAddAiOpen(true)}
              aria-label="Catat Cepat dengan AI (Teks / Suara)"
              title="Catat Cepat dengan AI (Teks / Suara)"
              className="flex h-11 w-11 items-center justify-center rounded-full bg-indigo-600 text-white shadow-lg transition hover:bg-indigo-500 active:scale-95"
            >
              <Zap className="h-5 w-5" />
            </button>
            <button
              id="fab-quick-add"
              type="button"
              onClick={() => setIsQuickAddOpen(true)}
              aria-label="Catat Transaksi Cepat"
              title="Catat Transaksi Cepat"
              className="flex h-13 w-13 items-center justify-center rounded-full bg-slate-900 text-white shadow-lg transition hover:bg-slate-800 active:scale-95 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              <Plus className="h-6 w-6" strokeWidth={2.5} />
            </button>
          </div>
        )}

        {/* Global Quick-Add AI Modal (Teks / Suara) */}
        <QuickAddAiModal
          isOpen={isQuickAddAiOpen}
          onClose={() => setIsQuickAddAiOpen(false)}
          userId={userId}
          onSaved={() => setFinanceRefreshKey((k) => k + 1)}
          onTransactionCreated={handleTransactionCreated}
        />

        {/* Global Quick Add Transaction Modal */}
        <TransactionModal
          isOpen={isQuickAddOpen}
          onClose={() => setIsQuickAddOpen(false)}
          userId={userId}
          onSaved={() => setFinanceRefreshKey((k) => k + 1)}
          onBudgetAlert={handleBudgetAlert}
          onTransactionCreated={handleTransactionCreated}
        />

        {/* Modal Pengaturan Keamanan & Data (PIN + Backup JSON) */}
        <SecurityDataModal
          isOpen={isSecurityModalOpen}
          onClose={() => setIsSecurityModalOpen(false)}
          userId={userId}
          pinConfig={pinConfig}
          onPinConfigChange={(next) => {
            setPinConfig(next)
            if (!next.enabled) setIsLocked(false)
          }}
        />

        {/* Modal Kelola Ruang Bersama */}
        <WorkspaceModal
          isOpen={isWorkspaceModalOpen}
          onClose={() => setIsWorkspaceModalOpen(false)}
          userId={userId}
        />

        {/* Modal Kelola Pengguna (Khusus Admin) */}
        {isAdmin && (
          <AdminUsersModal
            isOpen={isAdminUsersModalOpen}
            onClose={() => setIsAdminUsersModalOpen(false)}
            currentUserId={userId}
            onPendingCountChange={setPendingUsersCount}
          />
        )}

        {/* Layar Kunci PIN Full-Screen */}
        {isLocked && pinConfig.enabled && (
          <PinLockScreen
            expectedHash={pinConfig.hash}
            pinLength={pinConfig.length}
            onUnlock={() => {
              markLastActive()
              setIsLocked(false)
            }}
            onForgotPinLogout={async () => {
              clearPinConfig()
              setPinConfig(getPinConfig())
              setIsLocked(false)
              await handleLogout()
            }}
          />
        )}

        {/* Bottom Navigation Bar (khusus Mobile < md) */}
        <nav
          aria-label="Navigasi Utama"
          className="fixed bottom-0 inset-x-0 z-30 md:hidden"
        >
          <div className="w-full border-t border-slate-200/80 bg-white/95 backdrop-blur-md transition-colors duration-200 safe-area-bottom dark:border-slate-800 dark:bg-slate-900/95">
            <ul className="grid grid-cols-6 px-1 pt-2">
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
                      className={`flex w-full flex-col items-center justify-center gap-1 rounded-xl py-1.5 transition-colors duration-200 ${
                        isActive
                          ? 'text-slate-900 dark:text-emerald-400'
                          : 'text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300'
                      }`}
                    >
                      <span
                        className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-200 ${
                          isActive
                            ? 'bg-slate-900 text-white dark:bg-emerald-500/15 dark:text-emerald-400'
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
      </div>

      {/* Modal Pengaturan Notifikasi */}
      {isNotifModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="notif-modal-title"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom">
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
              {/* Panel Diagnostik Status Notifikasi Background */}
              <div className="space-y-2 rounded-2xl border border-slate-200/80 bg-slate-50 px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-800/60">
                <p className="text-[11px] font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                  Status &amp; Diagnostik Push
                </p>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-300">
                    Izin Browser
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      pushDiag.permission === 'granted'
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                        : pushDiag.permission === 'denied'
                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                    }`}
                  >
                    {pushDiag.permission === 'granted'
                      ? 'Granted'
                      : pushDiag.permission === 'denied'
                        ? 'Denied'
                        : 'Default'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-300">
                    Service Worker
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      pushDiag.swActive
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                        : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {pushDiag.swActive ? 'Aktif' : 'Tidak Aktif'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-300">
                    Subscription di Database
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      pushDiag.savedInDb
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                    }`}
                  >
                    {pushDiag.savedInDb ? 'Tersimpan' : 'Belum Tersimpan'}
                  </span>
                </div>
              </div>

              {notifError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                  <span>{notifError}</span>
                </div>
              )}

              {prefsNotice && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                  {prefsNotice}
                </div>
              )}

              {/* Tombol Aktifkan / Nonaktifkan & Tes Notif Server */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  id="toggle-notification-button"
                  type="button"
                  onClick={handleToggleNotification}
                  disabled={isNotifLoading}
                  className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold transition disabled:opacity-60 ${
                    notifState.optedIn
                      ? 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                      : 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500'
                  }`}
                >
                  {isNotifLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : notifState.optedIn ? (
                    <>
                      <BellOff className="h-3.5 w-3.5" />
                      <span>Nonaktifkan</span>
                    </>
                  ) : (
                    <>
                      <Bell className="h-3.5 w-3.5" />
                      <span>Aktifkan Notifikasi</span>
                    </>
                  )}
                </button>

                <button
                  id="test-notification-button"
                  type="button"
                  disabled={isSendingServerTest}
                  onClick={handleSendTestNotification}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {isSendingServerTest ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
                  ) : (
                    <Bell className="h-3.5 w-3.5 text-emerald-600" />
                  )}
                  <span>
                    {isSendingServerTest
                      ? 'Mengirim (5 dtk)...'
                      : 'Tes Notif Server'}
                  </span>
                </button>
              </div>

              <button
                type="button"
                disabled={isTestingCron}
                onClick={handleTestCronReminders}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-indigo-200/80 bg-indigo-50/70 py-2 text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-60 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300"
              >
                {isTestingCron ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Bell className="h-3.5 w-3.5" />
                )}
                <span>
                  {isTestingCron
                    ? 'Menjalankan Cron Pengingat...'
                    : 'Tes Jalankan Cron Pengingat Hari Ini'}
                </span>
              </button>

              {/* Preferensi Kategori Pengingat */}
              <div className="space-y-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                <div className="flex items-center justify-between border-b border-slate-200/70 pb-2">
                  <span className="text-xs font-bold text-slate-900">
                    Aktifkan Pengingat Aplikasi
                  </span>
                  <input
                    type="checkbox"
                    checked={notifPrefs.enabled}
                    onChange={(e) =>
                      setNotifPrefs((p) => ({
                        ...p,
                        enabled: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300"
                  />
                </div>

                {[
                  {
                    key: 'bills',
                    label: 'Tagihan Rutin (H-3 Jatuh Tempo)',
                  },
                  { key: 'agendas', label: 'Agenda Harian' },
                  { key: 'services', label: 'Jadwal Servis' },
                  { key: 'habits', label: 'Pengingat Habit Harian' },
                ].map((item) => (
                  <label
                    key={item.key}
                    className="flex cursor-pointer items-center justify-between text-xs text-slate-700"
                  >
                    <span>{item.label}</span>
                    <input
                      type="checkbox"
                      disabled={!notifPrefs.enabled}
                      checked={Boolean(notifPrefs[item.key])}
                      onChange={(e) =>
                        setNotifPrefs((p) => ({
                          ...p,
                          [item.key]: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 rounded border-slate-300 disabled:opacity-40"
                    />
                  </label>
                ))}

                <div className="flex items-center justify-between border-t border-slate-200/70 pt-2.5">
                  <label
                    htmlFor="reminder-time-input"
                    className="text-xs font-semibold text-slate-700"
                  >
                    Jam Pengingat Harian
                  </label>
                  <input
                    id="reminder-time-input"
                    type="time"
                    disabled={!notifPrefs.enabled}
                    value={notifPrefs.reminder_time}
                    onChange={(e) =>
                      setNotifPrefs((p) => ({
                        ...p,
                        reminder_time: e.target.value,
                      }))
                    }
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900 disabled:opacity-40"
                  />
                </div>
              </div>

              <button
                id="save-notification-prefs-button"
                type="button"
                onClick={handleSaveNotificationPrefs}
                disabled={isSavingPrefs}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                {isSavingPrefs ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <span>Simpan Pengaturan</span>
                )}
              </button>

              {/* Catatan khusus iOS / iPadOS */}
              <div className="flex items-start gap-2.5 rounded-2xl border border-slate-200/80 bg-slate-50 px-3.5 py-3 text-xs leading-relaxed text-slate-600">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                <p>
                  <span className="font-semibold text-slate-700">
                    Khusus pengguna iOS/iPadOS:
                  </span>{' '}
                  Pastikan aplikasi ini sudah ditambahkan ke layar utama melalui
                  menu Share &rarr;{' '}
                  <span className="font-semibold">Add to Home Screen</span>{' '}
                  terlebih dahulu agar push notification dapat berfungsi.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
