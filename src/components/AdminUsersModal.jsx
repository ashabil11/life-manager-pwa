import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Shield,
  Users,
  X,
  XCircle,
} from 'lucide-react'
import { supabase } from '../lib/supabase'

const FILTER_TABS = [
  { id: 'pending', label: 'Menunggu' },
  { id: 'approved', label: 'Disetujui' },
  { id: 'rejected', label: 'Ditolak' },
]

export default function AdminUsersModal({
  isOpen,
  onClose,
  currentUserId,
  onPendingCountChange,
}) {
  const [users, setUsers] = useState([])
  const [activeFilter, setActiveFilter] = useState('pending')
  const [isLoading, setIsLoading] = useState(true)
  const [updatingId, setUpdatingId] = useState(null)
  const [errorMessage, setErrorMessage] = useState('')

  const fetchUsers = useCallback(async () => {
    if (!supabase) return
    setIsLoading(true)
    setErrorMessage('')
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, email, full_name, role, status, created_at')
        .order('created_at', { ascending: false })

      if (error) throw error
      const list = data ?? []
      setUsers(list)
      const pendingCount = list.filter((u) => u.status === 'pending').length
      onPendingCountChange?.(pendingCount)
    } catch (err) {
      setErrorMessage(
        err?.message || 'Gagal memuat daftar pengguna dari Supabase.',
      )
    } finally {
      setIsLoading(false)
    }
  }, [onPendingCountChange])

  useEffect(() => {
    if (isOpen) {
      fetchUsers()
    }
  }, [isOpen, fetchUsers])

  const counts = useMemo(() => {
    const res = { pending: 0, approved: 0, rejected: 0 }
    users.forEach((u) => {
      if (u.status === 'approved') res.approved += 1
      else if (u.status === 'rejected') res.rejected += 1
      else res.pending += 1
    })
    return res
  }, [users])

  const filteredUsers = useMemo(
    () => users.filter((u) => (u.status || 'pending') === activeFilter),
    [users, activeFilter],
  )

  const handleUpdateStatus = async (targetUser, nextStatus) => {
    if (!supabase || updatingId || targetUser.id === currentUserId) return
    setUpdatingId(targetUser.id)
    setErrorMessage('')
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ status: nextStatus })
        .eq('id', targetUser.id)
      if (error) throw error
      await fetchUsers()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal memperbarui status pengguna.')
    } finally {
      setUpdatingId(null)
    }
  }

  if (!isOpen) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-users-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <h2
              id="admin-users-modal-title"
              className="text-base font-bold text-slate-900"
            >
              Kelola Pengguna (Admin)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel kelola pengguna"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Filter Tabs */}
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1">
            {FILTER_TABS.map((tab) => {
              const isActive = activeFilter === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveFilter(tab.id)}
                  className={`rounded-lg py-2 text-xs font-semibold transition ${
                    isActive
                      ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label} ({counts[tab.id]})
                </button>
              )
            })}
          </div>

          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-10 text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
              <p className="mt-2 text-xs">Memuat daftar pengguna...</p>
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-400">
              Tidak ada pengguna dengan status ini.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredUsers.map((user) => {
                const isSelf = user.id === currentUserId
                const isBusy = updatingId === user.id
                return (
                  <div
                    key={user.id}
                    className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-sm font-bold text-slate-900">
                            {user.full_name || 'Tanpa Nama'}
                          </p>
                          {user.role === 'admin' && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                              <Shield className="h-2.5 w-2.5" />
                              Admin
                            </span>
                          )}
                          {isSelf && (
                            <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                              Anda
                            </span>
                          )}
                        </div>
                        <p className="truncate text-xs text-slate-500">
                          {user.email}
                        </p>
                      </div>
                    </div>

                    {!isSelf && (
                      <div className="mt-3 flex items-center gap-2">
                        {user.status !== 'approved' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleUpdateStatus(user, 'approved')}
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-60"
                          >
                            {isBusy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>Setujui</span>
                              </>
                            )}
                          </button>
                        )}
                        {user.status !== 'rejected' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleUpdateStatus(user, 'rejected')}
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-60"
                          >
                            {isBusy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <>
                                <XCircle className="h-3.5 w-3.5" />
                                <span>Tolak / Cabut Akses</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
