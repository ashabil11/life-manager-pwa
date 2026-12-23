import { useState } from 'react'
import {
  CalendarCheck,
  Loader2,
  LogOut,
  PieChart,
  Wallet,
  Wrench,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import AgendaTab from './AgendaTab'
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

  const currentTab =
    NAV_TABS.find((tab) => tab.id === activeTab) ?? NAV_TABS[0]
  const userId = session?.user?.id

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
          {activeTab === 'analisis' && (
            <section className="rounded-2xl border border-slate-200/80 bg-white p-6 text-center shadow-2xs">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-white">
                <PieChart className="h-5 w-5" />
              </div>
              <h2 className="mt-3.5 text-base font-bold text-slate-900">
                Analisis &amp; Ringkasan
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                Grafik arus kas bulanan, proporsi pengeluaran per kategori, dan
                ringkasan performa pribadi akan hadir di Tahap 3.
              </p>
            </section>
          )}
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
      </div>
    </div>
  )
}
