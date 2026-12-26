import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  Check,
  Flame,
  Loader2,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import { addDaysToDateString, getTodayDateString } from '../lib/format'
import { supabase } from '../lib/supabase'

const HABIT_COLORS = [
  '#10b981', // emerald
  '#0284c7', // sky
  '#f59e0b', // amber
  '#e11d48', // rose
  '#8b5cf6', // violet
  '#14b8a6', // teal
]

function computeStreak(dateSet, todayStr) {
  let streak = 0
  let cursor = dateSet.has(todayStr)
    ? todayStr
    : addDaysToDateString(todayStr, -1)

  while (dateSet.has(cursor)) {
    streak += 1
    cursor = addDaysToDateString(cursor, -1)
    if (streak > 3650) break
  }
  return streak
}

export default function HabitTrackerSection({ userId }) {
  const [habits, setHabits] = useState([])
  const [logs, setLogs] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [busyHabitId, setBusyHabitId] = useState(null)

  // Modal Tambah Habit
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [habitName, setHabitName] = useState('')
  const [habitColor, setHabitColor] = useState(HABIT_COLORS[0])
  const [isSaving, setIsSaving] = useState(false)

  const todayStr = useMemo(() => getTodayDateString(), [])

  const last7Days = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const dateStr = addDaysToDateString(todayStr, i - 6)
      const d = new Date(`${dateStr}T00:00:00`)
      const dayLabel = d
        .toLocaleDateString('id-ID', { weekday: 'short' })
        .slice(0, 1)
      return { dateStr, dayLabel }
    })
  }, [todayStr])

  const fetchHabitsData = useCallback(async () => {
    if (!supabase || !userId) return
    setErrorMessage('')
    try {
      const [habitsRes, logsRes] = await Promise.all([
        supabase
          .from('habits')
          .select('*')
          .order('created_at', { ascending: true }),
        supabase
          .from('habit_logs')
          .select('*')
          .order('completed_date', { ascending: false }),
      ])
      if (habitsRes.error) throw habitsRes.error
      if (logsRes.error) throw logsRes.error

      setHabits(habitsRes.data ?? [])
      setLogs(logsRes.data ?? [])
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal memuat data kebiasaan (habits).')
    } finally {
      setIsLoading(false)
    }
  }, [userId])

  useEffect(() => {
    fetchHabitsData()
  }, [fetchHabitsData])

  const logsByHabit = useMemo(() => {
    const map = new Map()
    logs.forEach((log) => {
      if (!map.has(log.habit_id)) map.set(log.habit_id, new Map())
      map.get(log.habit_id).set(log.completed_date, log.id)
    })
    return map
  }, [logs])

  const handleToggleToday = async (habit) => {
    if (!supabase || !userId || busyHabitId) return
    setBusyHabitId(habit.id)
    setErrorMessage('')
    try {
      const habitMap = logsByHabit.get(habit.id)
      const existingLogId = habitMap?.get(todayStr)

      if (existingLogId) {
        const { error } = await supabase
          .from('habit_logs')
          .delete()
          .eq('id', existingLogId)
        if (error) throw error
      } else {
        const { error } = await supabase.from('habit_logs').insert({
          user_id: userId,
          habit_id: habit.id,
          completed_date: todayStr,
        })
        if (error) throw error
      }
      await fetchHabitsData()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal memperbarui status kebiasaan.')
    } finally {
      setBusyHabitId(null)
    }
  }

  const handleSaveHabit = async (e) => {
    e.preventDefault()
    if (!supabase || !userId || isSaving) return
    const trimmed = habitName.trim()
    if (!trimmed) return

    setIsSaving(true)
    setErrorMessage('')
    try {
      const { error } = await supabase.from('habits').insert({
        user_id: userId,
        name: trimmed,
        color: habitColor,
      })
      if (error) throw error
      setHabitName('')
      setIsModalOpen(false)
      await fetchHabitsData()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menambah kebiasaan.')
    } finally {
      setIsSaving(false)
    }
  }

  const handleDeleteHabit = async (id) => {
    if (!supabase) return
    try {
      const { error } = await supabase.from('habits').delete().eq('id', id)
      if (error) throw error
      setHabits((prev) => prev.filter((h) => h.id !== id))
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menghapus kebiasaan.')
    }
  }

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
        <p className="mt-2 text-xs">Memuat Habit Tracker...</p>
      </div>
    )
  }

  const completedTodayCount = habits.filter((h) =>
    logsByHabit.get(h.id)?.has(todayStr),
  ).length

  return (
    <section className="space-y-4">
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{errorMessage}</span>
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Kebiasaan Harian ({completedTodayCount}/{habits.length} Selesai)
          </h2>
          <p className="text-[11px] text-slate-400">
            Centang kebiasaan hari ini untuk menjaga streak Anda
          </p>
        </div>
        <button
          id="add-habit-button"
          type="button"
          onClick={() => setIsModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Habit</span>
        </button>
      </div>

      {habits.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-10 text-center text-xs text-slate-400">
          Belum ada kebiasaan. Klik &quot;+ Habit&quot; untuk mulai melacak
          kebiasaan positif harian (misal: Olahraga, Baca Buku, Minum Air 2L).
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {habits.map((habit) => {
            const habitMap = logsByHabit.get(habit.id) || new Map()
            const dateSet = new Set(habitMap.keys())
            const isDoneToday = dateSet.has(todayStr)
            const streak = computeStreak(dateSet, todayStr)
            const color = habit.color || '#10b981'

            return (
              <div
                key={habit.id}
                className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleToggleToday(habit)}
                      disabled={busyHabitId === habit.id}
                      aria-label={`Centang ${habit.name} hari ini`}
                      style={{
                        backgroundColor: isDoneToday ? color : 'transparent',
                        borderColor: isDoneToday ? color : undefined,
                      }}
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border-2 transition ${
                        isDoneToday
                          ? 'text-white'
                          : 'border-slate-300 text-transparent hover:border-slate-500'
                      } disabled:opacity-50`}
                    >
                      {busyHabitId === habit.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />
                      ) : (
                        <Check className="h-4 w-4" strokeWidth={3} />
                      )}
                    </button>

                    <div className="min-w-0">
                      <h3
                        className={`truncate text-sm font-bold ${
                          isDoneToday
                            ? 'text-slate-400 line-through'
                            : 'text-slate-900'
                        }`}
                      >
                        {habit.name}
                      </h3>
                      <div className="mt-0.5 flex items-center gap-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                        <Flame className="h-3.5 w-3.5" />
                        <span>Streak: {streak} hari</span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDeleteHabit(habit.id)}
                    aria-label={`Hapus habit ${habit.name}`}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Riwayat 7 Hari Terakhir */}
                <div className="mt-3.5 grid grid-cols-7 gap-1.5 border-t border-slate-100 pt-3">
                  {last7Days.map((day) => {
                    const checked = dateSet.has(day.dateStr)
                    const isToday = day.dateStr === todayStr
                    return (
                      <div
                        key={day.dateStr}
                        className="flex flex-col items-center gap-1"
                      >
                        <span
                          className={`text-[10px] ${
                            isToday
                              ? 'font-bold text-slate-900'
                              : 'text-slate-400'
                          }`}
                        >
                          {day.dayLabel}
                        </span>
                        <span
                          title={day.dateStr}
                          style={{
                            backgroundColor: checked ? color : undefined,
                          }}
                          className={`h-4 w-4 rounded-md transition ${
                            checked ? '' : 'bg-slate-100 dark:bg-slate-800'
                          }`}
                        />
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Modal Tambah Habit */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                Tambah Kebiasaan Baru
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveHabit} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Nama Kebiasaan
                </label>
                <input
                  type="text"
                  required
                  value={habitName}
                  onChange={(e) => setHabitName(e.target.value)}
                  placeholder="Contoh: Olahraga 20 menit, Baca 10 halaman"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                  Pilih Warna
                </label>
                <div className="flex items-center gap-2.5">
                  {HABIT_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setHabitColor(c)}
                      style={{ backgroundColor: c }}
                      className={`h-8 w-8 rounded-full transition ${
                        habitColor === c
                          ? 'ring-2 ring-slate-900 ring-offset-2 dark:ring-white'
                          : 'opacity-70 hover:opacity-100'
                      }`}
                      aria-label={`Pilih warna ${c}`}
                    />
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={isSaving}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {isSaving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <span>Simpan Kebiasaan</span>
                )}
              </button>
            </form>
          </div>
        </div>
      )}
    </section>
  )
}
