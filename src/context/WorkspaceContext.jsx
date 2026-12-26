import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import { supabase } from '../lib/supabase'

const ACTIVE_WORKSPACE_KEY = 'lm_active_workspace_id'

const WorkspaceContext = createContext({
  workspaces: [],
  activeWorkspace: null,
  isLoadingWorkspaces: false,
  setActiveWorkspaceById: () => {},
  refreshWorkspaces: async () => {},
})

export function applyWorkspaceScope(query, userId, activeWorkspace) {
  if (activeWorkspace?.id) {
    return query.eq('workspace_id', activeWorkspace.id)
  }
  return query.is('workspace_id', null).eq('user_id', userId)
}

export function getWorkspaceFields(activeWorkspace, includeCreatedBy = false) {
  if (!activeWorkspace?.id) {
    return { workspace_id: null }
  }
  if (includeCreatedBy) {
    return {
      workspace_id: activeWorkspace.id,
      created_by_name: activeWorkspace.display_name || null,
    }
  }
  return { workspace_id: activeWorkspace.id }
}

export function WorkspaceProvider({ userId, children }) {
  const [workspaces, setWorkspaces] = useState([])
  const [activeWorkspaceId, setActiveWorkspaceId] = useState(() => {
    try {
      return localStorage.getItem(ACTIVE_WORKSPACE_KEY) || null
    } catch {
      return null
    }
  })
  const [isLoadingWorkspaces, setIsLoadingWorkspaces] = useState(false)

  const refreshWorkspaces = useCallback(async () => {
    if (!supabase || !userId) {
      setWorkspaces([])
      return
    }
    setIsLoadingWorkspaces(true)
    try {
      const { data: memberships, error: memErr } = await supabase
        .from('workspace_members')
        .select('workspace_id, display_name, role')
        .eq('user_id', userId)

      if (memErr) throw memErr
      if (!memberships || memberships.length === 0) {
        setWorkspaces([])
        setActiveWorkspaceId(null)
        try {
          localStorage.removeItem(ACTIVE_WORKSPACE_KEY)
        } catch {
          // ignore
        }
        return
      }

      const ids = memberships.map((m) => m.workspace_id)
      const { data: wsList, error: wsErr } = await supabase
        .from('workspaces')
        .select('id, name, invite_code')
        .in('id', ids)

      if (wsErr) throw wsErr

      const memberMap = new Map()
      memberships.forEach((m) => memberMap.set(m.workspace_id, m))

      const merged = (wsList ?? []).map((ws) => {
        const mem = memberMap.get(ws.id)
        return {
          id: ws.id,
          name: ws.name,
          invite_code: ws.invite_code,
          display_name: mem?.display_name || '',
          role: mem?.role || 'member',
        }
      })

      setWorkspaces(merged)

      // Pastikan activeWorkspaceId masih valid
      setActiveWorkspaceId((prev) => {
        if (prev && !merged.some((w) => w.id === prev)) {
          try {
            localStorage.removeItem(ACTIVE_WORKSPACE_KEY)
          } catch {
            // ignore
          }
          return null
        }
        return prev
      })
    } catch {
      // Biarkan fallback ke Mode Pribadi bila gagal
    } finally {
      setIsLoadingWorkspaces(false)
    }
  }, [userId])

  useEffect(() => {
    refreshWorkspaces()
  }, [refreshWorkspaces])

  const setActiveWorkspaceById = useCallback((idOrNull) => {
    setActiveWorkspaceId(idOrNull || null)
    try {
      if (idOrNull) {
        localStorage.setItem(ACTIVE_WORKSPACE_KEY, idOrNull)
      } else {
        localStorage.removeItem(ACTIVE_WORKSPACE_KEY)
      }
    } catch {
      // ignore
    }
  }, [])

  const activeWorkspace = useMemo(
    () => workspaces.find((w) => w.id === activeWorkspaceId) ?? null,
    [workspaces, activeWorkspaceId],
  )

  const value = useMemo(
    () => ({
      workspaces,
      activeWorkspace,
      isLoadingWorkspaces,
      setActiveWorkspaceById,
      refreshWorkspaces,
    }),
    [
      workspaces,
      activeWorkspace,
      isLoadingWorkspaces,
      setActiveWorkspaceById,
      refreshWorkspaces,
    ],
  )

  return (
    <WorkspaceContext.Provider value={value}>
      {children}
    </WorkspaceContext.Provider>
  )
}

export function useWorkspace() {
  return useContext(WorkspaceContext)
}
