import { useCallback, useEffect, useState } from 'react'
import {
  AlertCircle,
  Check,
  Copy,
  HeartHandshake,
  Loader2,
  LogOut,
  Plus,
  Users,
  X,
} from 'lucide-react'
import { useWorkspace } from '../context/WorkspaceContext'
import { supabase } from '../lib/supabase'

function generateInviteCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let result = ''
  for (let i = 0; i < 6; i += 1) {
    result += chars.charAt(Math.floor(Math.random() * chars.length))
  }
  return result
}

export default function WorkspaceModal({ isOpen, onClose, userId }) {
  const {
    workspaces,
    activeWorkspace,
    setActiveWorkspaceById,
    refreshWorkspaces,
  } = useWorkspace()

  const [modeTab, setModeTab] = useState('create') // 'create' | 'join'
  const [wsName, setWsName] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [inviteCodeInput, setInviteCodeInput] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [copiedCode, setCopiedCode] = useState(false)

  // Detail anggota ruang saat ini
  const currentShared = activeWorkspace || workspaces[0] || null
  const [members, setMembers] = useState([])
  const [isLoadingMembers, setIsLoadingMembers] = useState(false)

  const fetchMembers = useCallback(async (wsId) => {
    if (!supabase || !wsId) return
    setIsLoadingMembers(true)
    try {
      const { data, error } = await supabase
        .from('workspace_members')
        .select('id, user_id, display_name, role')
        .eq('workspace_id', wsId)
        .order('role', { ascending: true })
      if (!error) setMembers(data ?? [])
    } finally {
      setIsLoadingMembers(false)
    }
  }, [])

  useEffect(() => {
    if (!isOpen) return
    setErrorMessage('')
    setCopiedCode(false)
    if (currentShared?.id) {
      fetchMembers(currentShared.id)
    } else {
      setMembers([])
    }
  }, [isOpen, currentShared?.id, fetchMembers])

  if (!isOpen) return null

  const handleCreateWorkspace = async (e) => {
    e.preventDefault()
    if (!supabase || !userId || isSubmitting) return
    const trimmedName = wsName.trim()
    const trimmedDisplay = displayName.trim()
    if (!trimmedName || !trimmedDisplay) {
      setErrorMessage('Nama ruang dan nama panggilan wajib diisi.')
      return
    }

    setIsSubmitting(true)
    setErrorMessage('')
    try {
      const inviteCode = generateInviteCode()
      const { data: createdWs, error: wsErr } = await supabase
        .from('workspaces')
        .insert({
          name: trimmedName,
          invite_code: inviteCode,
          created_by: userId,
        })
        .select('id, name, invite_code')
        .single()

      if (wsErr) throw wsErr

      const { error: memErr } = await supabase
        .from('workspace_members')
        .insert({
          workspace_id: createdWs.id,
          user_id: userId,
          display_name: trimmedDisplay,
          role: 'owner',
        })
      if (memErr) throw memErr

      await refreshWorkspaces()
      setActiveWorkspaceById(createdWs.id)
      setWsName('')
      setDisplayName('')
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal membuat Ruang Bersama.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleJoinWorkspace = async (e) => {
    e.preventDefault()
    if (!supabase || !userId || isSubmitting) return
    const cleanCode = inviteCodeInput.trim().toUpperCase()
    const trimmedDisplay = displayName.trim()
    if (cleanCode.length < 4 || !trimmedDisplay) {
      setErrorMessage('Kode undangan dan nama panggilan wajib diisi.')
      return
    }

    setIsSubmitting(true)
    setErrorMessage('')
    try {
      const { data, error } = await supabase.rpc('join_workspace_by_code', {
        p_code: cleanCode,
        p_display_name: trimmedDisplay,
      })
      if (error) throw error

      await refreshWorkspaces()
      const joinedId =
        typeof data === 'string'
          ? data
          : data?.workspace_id || data?.id || null
      if (joinedId) {
        setActiveWorkspaceById(joinedId)
      }
      setInviteCodeInput('')
      setDisplayName('')
    } catch (err) {
      setErrorMessage(
        err?.message || 'Kode undangan tidak ditemukan atau gagal bergabung.',
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleLeaveWorkspace = async (wsId) => {
    if (!supabase || !userId || isSubmitting) return
    setIsSubmitting(true)
    setErrorMessage('')
    try {
      const { error } = await supabase
        .from('workspace_members')
        .delete()
        .eq('workspace_id', wsId)
        .eq('user_id', userId)
      if (error) throw error

      if (activeWorkspace?.id === wsId) {
        setActiveWorkspaceById(null)
      }
      await refreshWorkspaces()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal keluar dari Ruang Bersama.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleCopyCode = async (code) => {
    try {
      await navigator.clipboard.writeText(code)
      setCopiedCode(true)
      setTimeout(() => setCopiedCode(false), 2000)
    } catch {
      // ignore
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="workspace-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <HeartHandshake className="h-4 w-4 text-fuchsia-600 dark:text-fuchsia-400" />
            <h2
              id="workspace-modal-title"
              className="text-base font-bold text-slate-900"
            >
              Kelola Ruang Bersama
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal ruang bersama"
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

          {currentShared ? (
            <div className="space-y-4">
              {/* Info Ruang Bersama */}
              <div className="rounded-2xl border border-fuchsia-200/80 bg-fuchsia-50/70 p-4 dark:border-fuchsia-500/30 dark:bg-fuchsia-500/10">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-fuchsia-700 dark:text-fuchsia-300">
                  Ruang Bersama Aktif
                </p>
                <h3 className="mt-1 text-base font-bold text-slate-900">
                  {currentShared.name}
                </h3>

                <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-white px-3.5 py-2.5 dark:bg-slate-900/80">
                  <div>
                    <p className="text-[10px] text-slate-400">Kode Undangan</p>
                    <p className="font-mono text-base font-bold tracking-widest text-slate-900">
                      {currentShared.invite_code}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyCode(currentShared.invite_code)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    {copiedCode ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        <span>Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Salin</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Daftar Anggota */}
              <div>
                <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <Users className="h-3.5 w-3.5 text-slate-500" />
                  <span>Anggota ({members.length})</span>
                </div>
                {isLoadingMembers ? (
                  <div className="py-4 text-center text-xs text-slate-400">
                    Memuat anggota...
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {members.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                      >
                        <span className="font-semibold text-slate-900">
                          {m.display_name}
                          {m.user_id === userId ? ' (Anda)' : ''}
                        </span>
                        <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                          {m.role}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Tombol Switch / Keluar */}
              <div className="flex flex-col gap-2 pt-1">
                {!activeWorkspace && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveWorkspaceById(currentShared.id)
                      onClose()
                    }}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-fuchsia-600 py-2.5 text-xs font-semibold text-white hover:bg-fuchsia-500"
                  >
                    Masuk ke Ruang &quot;{currentShared.name}&quot;
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleLeaveWorkspace(currentShared.id)}
                  disabled={isSubmitting}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 py-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Keluar dari Ruang</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setModeTab('create')}
                  className={`rounded-lg py-2 text-xs font-semibold transition ${
                    modeTab === 'create'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600'
                  }`}
                >
                  Buat Ruang Bersama
                </button>
                <button
                  type="button"
                  onClick={() => setModeTab('join')}
                  className={`rounded-lg py-2 text-xs font-semibold transition ${
                    modeTab === 'join'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600'
                  }`}
                >
                  Gabung via Kode
                </button>
              </div>

              {modeTab === 'create' ? (
                <form onSubmit={handleCreateWorkspace} className="space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Nama Ruang Bersama
                    </label>
                    <input
                      type="text"
                      required
                      value={wsName}
                      onChange={(e) => setWsName(e.target.value)}
                      placeholder="Contoh: Keuangan Kita"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Nama Panggilan Anda
                    </label>
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Contoh: Akhmad"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-fuchsia-600 py-3 text-sm font-semibold text-white hover:bg-fuchsia-500 disabled:opacity-60"
                  >
                    {isSubmitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <>
                        <Plus className="h-4 w-4" />
                        <span>Buat Ruang &amp; Dapatkan Kode</span>
                      </>
                    )}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleJoinWorkspace} className="space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Kode Undangan (6 Karakter)
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={8}
                      value={inviteCodeInput}
                      onChange={(e) =>
                        setInviteCodeInput(e.target.value.toUpperCase())
                      }
                      placeholder="Contoh: A7K9P2"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm uppercase tracking-widest text-slate-900 focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Nama Panggilan Anda
                    </label>
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Contoh: Pasangan / Nama Anda"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-fuchsia-600 py-3 text-sm font-semibold text-white hover:bg-fuchsia-500 disabled:opacity-60"
                  >
                    {isSubmitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <span>Gabung ke Ruang Bersama</span>
                    )}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
