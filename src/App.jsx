import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import DashboardLayout from './components/DashboardLayout'
import LoginPage from './components/LoginPage'
import { WorkspaceProvider } from './context/WorkspaceContext'
import { isSupabaseConfigured, supabase } from './lib/supabase'

export default function App() {
  const [session, setSession] = useState(null)
  const [isInitializing, setIsInitializing] = useState(isSupabaseConfigured)

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      return undefined
    }

    let isMounted = true

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (isMounted) {
          setSession(data.session ?? null)
          setIsInitializing(false)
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
      if (isMounted) {
        setSession(nextSession ?? null)
        setIsInitializing(false)
      }
    })

    return () => {
      isMounted = false
      subscription.unsubscribe()
    }
  }, [])

  if (isInitializing) {
    return (
      <div className="min-h-dvh w-full bg-slate-100 flex items-center justify-center px-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 shadow-xs">
            <Loader2 className="h-5 w-5 animate-spin text-white" />
          </div>
          <p className="text-sm font-medium text-slate-600">
            Memuat My Life Manager...
          </p>
        </div>
      </div>
    )
  }

  return session ? (
    <WorkspaceProvider userId={session.user.id}>
      <DashboardLayout session={session} />
    </WorkspaceProvider>
  ) : (
    <LoginPage />
  )
}
