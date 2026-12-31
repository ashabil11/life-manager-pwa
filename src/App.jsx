import { useCallback, useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import ApprovalGateScreen from './components/ApprovalGateScreen'
import DashboardLayout from './components/DashboardLayout'
import LoginPage from './components/LoginPage'
import PublicSharedEventPage from './components/PublicSharedEventPage'
import { WorkspaceProvider } from './context/WorkspaceContext'
import { isSupabaseConfigured, supabase } from './lib/supabase'

function getPublicShareToken() {
  if (typeof window === 'undefined') return ''
  const pathname = window.location.pathname || ''
  const match = pathname.match(/^\/patungan\/([^/?#]+)/i)
  if (match && match[1]) {
    try {
      return decodeURIComponent(match[1]).trim()
    } catch {
      return match[1].trim()
    }
  }
  const params = new URLSearchParams(window.location.search)
  return (params.get('share') || '').trim()
}

export default function App() {
  const publicShareToken = getPublicShareToken()
  const [session, setSession] = useState(null)
  const [isInitializing, setIsInitializing] = useState(
    isSupabaseConfigured && !publicShareToken,
  )
  const [profile, setProfile] = useState(null)
  const [isCheckingProfile, setIsCheckingProfile] = useState(false)

  // Sinkronkan Dark Mode dari localStorage sejak awal (termasuk di halaman Login & Approval Gate)
  useEffect(() => {
    try {
      const isDark = localStorage.getItem('lm_theme') === 'dark'
      document.documentElement.classList.toggle('dark', isDark)
    } catch {
      // ignore
    }
  }, [])

  const fetchUserProfile = useCallback(async (user) => {
    if (!supabase || !user?.id) {
      setProfile(null)
      return
    }
    setIsCheckingProfile(true)
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, email, full_name, role, status, notification_prefs')
        .eq('id', user.id)
        .maybeSingle()

      if (error || !data) {
        // Fallback aman: anggap pending jika baris belum muncul
        setProfile({
          id: user.id,
          email: user.email || '',
          full_name:
            user.user_metadata?.full_name || user.user_metadata?.name || '',
          role: 'user',
          status: 'pending',
        })
      } else {
        setProfile(data)
      }
    } catch {
      setProfile({
        id: user.id,
        email: user.email || '',
        full_name:
          user.user_metadata?.full_name || user.user_metadata?.name || '',
        role: 'user',
        status: 'pending',
      })
    } finally {
      setIsCheckingProfile(false)
    }
  }, [])

  useEffect(() => {
    if (publicShareToken || !isSupabaseConfigured || !supabase) {
      return undefined
    }

    let isMounted = true

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!isMounted) return
        const nextSession = data.session ?? null
        setSession(nextSession)
        setIsInitializing(false)
        if (nextSession?.user) {
          fetchUserProfile(nextSession.user)
        }
      })
      .catch(() => {
        if (isMounted) {
          setSession(null)
          setIsInitializing(false)
        }
      })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!isMounted) return
      setSession(nextSession ?? null)
      setIsInitializing(false)
      if (nextSession?.user) {
        fetchUserProfile(nextSession.user)
      } else {
        setProfile(null)
      }
    })

    return () => {
      isMounted = false
      subscription.unsubscribe()
    }
  }, [fetchUserProfile, publicShareToken])

  if (publicShareToken) {
    return <PublicSharedEventPage token={publicShareToken} />
  }

  const handleLogout = async () => {
    if (!supabase) return
    await supabase.auth.signOut()
    setSession(null)
    setProfile(null)
  }

  if (isInitializing || (session && !profile && isCheckingProfile)) {
    return (
      <div className="min-h-dvh w-full bg-slate-100 flex items-center justify-center px-6 dark:bg-slate-950">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 shadow-xs">
            <Loader2 className="h-5 w-5 animate-spin text-white" />
          </div>
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
            Memuat My Life Manager...
          </p>
        </div>
      </div>
    )
  }

  if (!session) {
    return <LoginPage />
  }

  const isAllowed =
    profile?.role === 'admin' || profile?.status === 'approved'

  if (!isAllowed) {
    return (
      <ApprovalGateScreen
        status={profile?.status || 'pending'}
        fullName={
          profile?.full_name ||
          session.user?.user_metadata?.full_name ||
          session.user?.user_metadata?.name ||
          ''
        }
        email={profile?.email || session.user?.email || ''}
        isChecking={isCheckingProfile}
        onRecheck={() => fetchUserProfile(session.user)}
        onLogout={handleLogout}
      />
    )
  }

  return (
    <WorkspaceProvider userId={session.user.id}>
      <DashboardLayout
        session={session}
        profile={profile}
        onProfileUpdate={setProfile}
      />
    </WorkspaceProvider>
  )
}
