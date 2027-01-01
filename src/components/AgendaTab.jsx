import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  CalendarClock,
  CalendarPlus,
  Check,
  Download,
  Loader2,
  Plus,
  Repeat,
  Trash2,
  X,
} from 'lucide-react'
import {
  computeNextRecurrenceIso,
  formatDateTime,
  getCurrentDateTimeLocalString,
} from '../lib/format'
import { buildGoogleCalendarUrl, downloadIcsFile } from '../lib/icsExport'
import { supabase } from '../lib/supabase'
import HabitTrackerSection from './HabitTrackerSection'

const PRIORITY_STYLES = {
  low: {
    label: 'Rendah',
    className: 'bg-slate-100 text-slate-600',
  },
  medium: {
    label: 'Sedang',
    className: 'bg-amber-50 text-amber-700',
  },
  high: {
    label: 'Tinggi',
    className: 'bg-rose-50 text-rose-700',
  },
}

const RECURRENCE_LABELS = {
  none: 'Tidak Berulang',
  daily: 'Harian',
  weekly: 'Mingguan',
  monthly: 'Bulanan',
}

export default function AgendaTab({ userId }) {
  const [activeView, setActiveView] = useState('agenda')
  const [agendas, setAgendas] = useState([])
  const [filterStatus, setFilterStatus] = useState('pending')
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [busyId, setBusyId] = useState(null)

  // Modal tambah agenda
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [notes, setNotes] = useState('')
  const [dueAtLocal, setDueAtLocal] = useState(getCurrentDateTimeLocalString())
  const [priority, setPriority] = useState('medium')
  const [recurrence, setRecurrence] = useState('none')
  const [isSaving, setIsSaving] = useState(false)

  const fetchAgendas = useCallback(async () => {
    if (!supabase || !userId) return
    setErrorMessage('')
    try {
      const { data, error } = await supabase
        .from('agendas')
        .select('*')
        .order('due_at', { ascending: true, nullsFirst: false })

      if (error) throw error
      setAgendas(data ?? [])
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal memuat daftar agenda.')
    } finally {
      setIsLoading(false)
    }
  }, [userId])

  useEffect(() => {
    fetchAgendas()
  }, [fetchAgendas])

  const counts = useMemo(() => {
    let pending = 0
    let completed = 0
    agendas.forEach((item) => {
      if (item.status === 'completed') completed += 1
      else pending += 1
    })
    return { pending, completed }
  }, [agendas])

  const filteredAgendas = useMemo(() => {
    const list = agendas.filter((item) =>
      filterStatus === 'completed'
        ? item.status === 'completed'
        : item.status !== 'completed',
    )
    if (filterStatus === 'completed') {
      return [...list].sort((a, b) => {
        const tA = new Date(a.completed_at || a.due_at || 0).getTime()
        const tB = new Date(b.completed_at || b.due_at || 0).getTime()
        return tB - tA
      })
    }
    return list
  }, [agendas, filterStatus])

  const openAddModal = () => {
    setTitle('')
    setNotes('')
    setDueAtLocal(getCurrentDateTimeLocalString())
    setPriority('medium')
    setRecurrence('none')
    setIsModalOpen(true)
  }

  const handleSaveAgenda = async (e) => {
    e.preventDefault()
    if (!supabase || !userId || isSaving) return
    const trimmedTitle = title.trim()
    if (!trimmedTitle) {
      setErrorMessage('Judul agenda tidak boleh kosong.')
      return
    }

    setIsSaving(true)
    setErrorMessage('')
    try {
      const dueAtIso = dueAtLocal ? new Date(dueAtLocal).toISOString() : null
      const { error } = await supabase.from('agendas').insert({
        user_id: userId,
        title: trimmedTitle,
        notes: notes.trim() || null,
        due_at: dueAtIso,
        priority,
        recurrence,
        status: 'pending',
      })

      if (error) throw error
      setIsModalOpen(false)
      await fetchAgendas()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menambahkan agenda.')
    } finally {
      setIsSaving(false)
    }
  }

  const handleToggleComplete = async (agenda) => {
    if (!supabase || !userId || busyId) return
    setBusyId(agenda.id)
    setErrorMessage('')
    try {
      const isCurrentlyCompleted = agenda.status === 'completed'
      if (!isCurrentlyCompleted) {
        const completedAt = new Date().toISOString()
        const { error: updateErr } = await supabase
          .from('agendas')
          .update({
            status: 'completed',
            completed_at: completedAt,
          })
          .eq('id', agenda.id)

        if (updateErr) throw updateErr

        if (
          agenda.recurrence &&
          agenda.recurrence !== 'none' &&
          ['daily', 'weekly', 'monthly'].includes(agenda.recurrence)
        ) {
          const nextDueAt = computeNextRecurrenceIso(
            agenda.due_at,
            agenda.recurrence,
          )
          const { error: insertErr } = await supabase.from('agendas').insert({
            user_id: userId,
            title: agenda.title,
            notes: agenda.notes || null,
            due_at: nextDueAt,
            priority: agenda.priority || 'medium',
            recurrence: agenda.recurrence,
            status: 'pending',
          })
          if (insertErr) throw insertErr
        }
      } else {
        const { error: reopenErr } = await supabase
          .from('agendas')
          .update({
            status: 'pending',
            completed_at: null,
          })
          .eq('id', agenda.id)
        if (reopenErr) throw reopenErr
      }

      await fetchAgendas()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal memperbarui status agenda.')
    } finally {
      setBusyId(null)
    }
  }

  const handleDeleteAgenda = async (agendaId) => {
    if (!supabase || busyId) return
    setBusyId(agendaId)
    setErrorMessage('')
    try {
      const { error } = await supabase
        .from('agendas')
        .delete()
        .eq('id', agendaId)
      if (error) throw error
      setAgendas((prev) => prev.filter((item) => item.id !== agendaId))
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menghapus agenda.')
    } finally {
      setBusyId(null)
    }
  }

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-slate-500">
        <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
        <p className="mt-2 text-xs font-medium">Memuat daftar agenda...</p>
      </div>
    )
  }

  const nowMs = Date.now()

  return (
    <div className="space-y-4">
      {/* Sub-tab Agenda vs Habit Tracker */}
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-200/70 p-1.5">
        <button
          id="agenda-subtab-agenda"
          type="button"
          onClick={() => setActiveView('agenda')}
          className={`rounded-xl py-2 text-xs font-semibold transition ${
            activeView === 'agenda'
              ? 'bg-white text-slate-900 shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Daftar Agenda
        </button>
        <button
          id="agenda-subtab-habit"
          type="button"
          onClick={() => setActiveView('habit')}
          className={`rounded-xl py-2 text-xs font-semibold transition ${
            activeView === 'habit'
              ? 'bg-white text-slate-900 shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Habit Tracker
        </button>
      </div>

      {activeView === 'habit' ? (
        <HabitTrackerSection userId={userId} />
      ) : (
        <>
          {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Filter & Tombol Tambah */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex rounded-xl bg-slate-200/70 p-1">
          <button
            id="agenda-filter-pending"
            type="button"
            onClick={() => setFilterStatus('pending')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              filterStatus === 'pending'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Belum Selesai ({counts.pending})
          </button>
          <button
            id="agenda-filter-completed"
            type="button"
            onClick={() => setFilterStatus('completed')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              filterStatus === 'completed'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Selesai ({counts.completed})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={
              agendas.filter((a) => a.status !== 'completed' && a.due_at)
                .length === 0
            }
            onClick={() => {
              const upcoming = agendas
                .filter((a) => a.status !== 'completed' && a.due_at)
                .map((a) => ({
                  id: a.id,
                  title: a.title,
                  description: a.notes || 'Agenda My Life Manager',
                  startDate: a.due_at,
                  allDay: false,
                  alarmMinutes: 60,
                }))
              if (upcoming.length > 0) {
                downloadIcsFile(upcoming, 'agenda-my-life-manager.ics')
              }
            }}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5 text-emerald-600" />
            <span className="hidden sm:inline">Ekspor Semua (.ics)</span>
            <span className="sm:hidden">.ics</span>
          </button>
          <button
            id="add-agenda-button"
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800 active:scale-[0.98]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Agenda</span>
          </button>
        </div>
      </div>

      {/* Daftar Agenda */}
      {filteredAgendas.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-10 text-center text-xs text-slate-400">
          {filterStatus === 'pending'
            ? 'Semua agenda sudah beres! Klik "+ Agenda" untuk menambah jadwal baru.'
            : 'Belum ada agenda yang diselesaikan.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {filteredAgendas.map((agenda) => {
            const isCompleted = agenda.status === 'completed'
            const isOverdue =
              !isCompleted &&
              agenda.due_at &&
              new Date(agenda.due_at).getTime() < nowMs
            const priorityMeta =
              PRIORITY_STYLES[agenda.priority] || PRIORITY_STYLES.medium
            const hasRecurrence =
              agenda.recurrence && agenda.recurrence !== 'none'

            return (
              <div
                key={agenda.id}
                className={`rounded-2xl border bg-white p-4 shadow-2xs transition ${
                  isOverdue ? 'border-rose-200 bg-rose-50/30' : 'border-slate-200/80'
                }`}
              >
                <div className="flex items-start gap-3">
                  {/* Checkbox */}
                  <button
                    type="button"
                    onClick={() => handleToggleComplete(agenda)}
                    disabled={busyId === agenda.id}
                    aria-label={
                      isCompleted
                        ? `Tandai ${agenda.title} belum selesai`
                        : `Tandai ${agenda.title} selesai`
                    }
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                      isCompleted
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-slate-300 bg-white hover:border-slate-900'
                    } disabled:opacity-50`}
                  >
                    {busyId === agenda.id ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : isCompleted ? (
                      <Check className="h-3.5 w-3.5" strokeWidth={3} />
                    ) : null}
                  </button>

                  {/* Konten Agenda */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3
                        className={`text-sm font-semibold leading-snug ${
                          isCompleted
                            ? 'text-slate-400 line-through'
                            : 'text-slate-900'
                        }`}
                      >
                        {agenda.title}
                      </h3>

                      <div className="flex shrink-0 items-center gap-1">
                        {agenda.due_at && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                downloadIcsFile(
                                  [
                                    {
                                      id: agenda.id,
                                      title: agenda.title,
                                      description:
                                        agenda.notes || 'Agenda My Life Manager',
                                      startDate: agenda.due_at,
                                      allDay: false,
                                      alarmMinutes: 60,
                                    },
                                  ],
                                  `agenda-${agenda.id.slice(0, 8)}.ics`,
                                )
                              }
                              title="Download .ics (Apple/Samsung/Google Calendar)"
                              className="rounded-lg p-1 text-slate-400 transition hover:bg-emerald-50 hover:text-emerald-600"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </button>
                            <a
                              href={buildGoogleCalendarUrl({
                                title: agenda.title,
                                description:
                                  agenda.notes || 'Agenda My Life Manager',
                                startDate: agenda.due_at,
                                allDay: false,
                              })}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Buka di Google Calendar"
                              className="rounded-lg p-1 text-slate-400 transition hover:bg-sky-50 hover:text-sky-600"
                            >
                              <CalendarPlus className="h-3.5 w-3.5" />
                            </a>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteAgenda(agenda.id)}
                          disabled={busyId === agenda.id}
                          aria-label={`Hapus agenda ${agenda.title}`}
                          className="rounded-lg p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {agenda.notes && (
                      <p className="mt-1 text-xs leading-relaxed text-slate-500">
                        {agenda.notes}
                      </p>
                    )}

                    {/* Badges & Jatuh Tempo */}
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${priorityMeta.className}`}
                      >
                        {priorityMeta.label}
                      </span>

                      {hasRecurrence && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">
                          <Repeat className="h-3 w-3" />
                          <span>
                            {RECURRENCE_LABELS[agenda.recurrence] ||
                              agenda.recurrence}
                          </span>
                        </span>
                      )}

                      {isOverdue && (
                        <span className="inline-flex items-center rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                          Terlewat
                        </span>
                      )}
                    </div>

                    {agenda.due_at && (
                      <div
                        className={`mt-2 flex items-center gap-1.5 text-[11px] font-medium ${
                          isOverdue ? 'text-rose-600' : 'text-slate-400'
                        }`}
                      >
                        <CalendarClock className="h-3.5 w-3.5" />
                        <span>{formatDateTime(agenda.due_at)}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Modal Tambah Agenda */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="agenda-modal-title"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3
                id="agenda-modal-title"
                className="text-base font-bold text-slate-900"
              >
                Tambah Agenda Baru
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAgenda} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Judul Agenda
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Bayar tagihan listrik"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Catatan (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Detail tambahan..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Tanggal &amp; Jam Jatuh Tempo
                </label>
                <input
                  type="datetime-local"
                  required
                  value={dueAtLocal}
                  onChange={(e) => setDueAtLocal(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Prioritas
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                  >
                    <option value="low">Rendah</option>
                    <option value="medium">Sedang</option>
                    <option value="high">Tinggi</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Pengulangan
                  </label>
                  <select
                    value={recurrence}
                    onChange={(e) => setRecurrence(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                  >
                    <option value="none">Tidak Berulang</option>
                    <option value="daily">Harian</option>
                    <option value="weekly">Mingguan</option>
                    <option value="monthly">Bulanan</option>
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSaving}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <span>Simpan Agenda</span>
                )}
              </button>
            </form>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  )
}
