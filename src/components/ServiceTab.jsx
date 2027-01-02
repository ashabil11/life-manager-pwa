import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  Download,
  Gauge,
  History,
  Loader2,
  Plus,
  Trash2,
  Wrench,
  X,
} from 'lucide-react'
import {
  addDaysToDateString,
  formatRupiah,
  formatShortDate,
  getDaysRemaining,
  getTodayDateString,
} from '../lib/format'
import { buildGoogleCalendarUrl, downloadIcsFile } from '../lib/icsExport'
import { supabase } from '../lib/supabase'
import CurrencyInput from './CurrencyInput'

export default function ServiceTab({ userId }) {
  const [schedules, setSchedules] = useState([])
  const [logs, setLogs] = useState([])
  const [wallets, setWallets] = useState([])
  const [expenseCategories, setExpenseCategories] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [deletingScheduleId, setDeletingScheduleId] = useState(null)

  // Modal Tambah Jadwal Servis
  const [isAddModalOpen, setIsAddModalOpen] = useState(false)
  const [vehicleName, setVehicleName] = useState('')
  const [serviceType, setServiceType] = useState('')
  const [intervalDays, setIntervalDays] = useState('60')
  const [intervalKm, setIntervalKm] = useState('')
  const [lastServiceDate, setLastServiceDate] = useState(getTodayDateString())
  const [lastOdometer, setLastOdometer] = useState('')
  const [isSavingSchedule, setIsSavingSchedule] = useState(false)

  // Modal Catat Selesai Servis
  const [completingSchedule, setCompletingSchedule] = useState(null)
  const [logDate, setLogDate] = useState(getTodayDateString())
  const [logOdometer, setLogOdometer] = useState('')
  const [logCost, setLogCost] = useState('')
  const [logWorkshop, setLogWorkshop] = useState('')
  const [logNotes, setLogNotes] = useState('')
  const [recordToFinance, setRecordToFinance] = useState(true)
  const [selectedWalletId, setSelectedWalletId] = useState('')
  const [selectedCategoryId, setSelectedCategoryId] = useState('')
  const [isSavingLog, setIsSavingLog] = useState(false)

  const fetchServiceData = useCallback(async () => {
    if (!supabase || !userId) return
    setErrorMessage('')
    try {
      const [schedRes, logsRes, walletsRes, catRes] = await Promise.all([
        supabase
          .from('maintenance_schedules')
          .select('*')
          .order('next_service_date', { ascending: true }),
        supabase
          .from('maintenance_logs')
          .select('*')
          .order('service_date', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(20),
        supabase
          .from('wallets')
          .select('id, name')
          .order('created_at', { ascending: true }),
        supabase
          .from('categories')
          .select('id, name, type')
          .eq('type', 'expense')
          .order('created_at', { ascending: true }),
      ])

      if (schedRes.error) throw schedRes.error
      if (logsRes.error) throw logsRes.error
      if (walletsRes.error) throw walletsRes.error
      if (catRes.error) throw catRes.error

      setSchedules(schedRes.data ?? [])
      setLogs(logsRes.data ?? [])
      setWallets(walletsRes.data ?? [])
      setExpenseCategories(catRes.data ?? [])
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal memuat data servis kendaraan.')
    } finally {
      setIsLoading(false)
    }
  }, [userId])

  useEffect(() => {
    fetchServiceData()
  }, [fetchServiceData])

  const scheduleMap = useMemo(() => {
    const map = new Map()
    schedules.forEach((s) => map.set(s.id, s))
    return map
  }, [schedules])

  const previewNextServiceDate = useMemo(() => {
    const days = Number(intervalDays) || 0
    if (!lastServiceDate || days <= 0) return '-'
    return formatShortDate(addDaysToDateString(lastServiceDate, days))
  }, [lastServiceDate, intervalDays])

  const openAddScheduleModal = () => {
    setVehicleName('')
    setServiceType('')
    setIntervalDays('60')
    setIntervalKm('')
    setLastServiceDate(getTodayDateString())
    setLastOdometer('')
    setIsAddModalOpen(true)
  }

  const handleSaveSchedule = async (e) => {
    e.preventDefault()
    if (!supabase || !userId || isSavingSchedule) return

    const trimmedVehicle = vehicleName.trim()
    const trimmedType = serviceType.trim()
    const numericIntervalDays = Number(intervalDays)

    if (!trimmedVehicle || !trimmedType) {
      setErrorMessage('Nama kendaraan dan jenis servis wajib diisi.')
      return
    }
    if (!numericIntervalDays || numericIntervalDays <= 0) {
      setErrorMessage('Interval hari harus lebih dari 0.')
      return
    }

    setIsSavingSchedule(true)
    setErrorMessage('')
    try {
      const baseDate = lastServiceDate || getTodayDateString()
      const nextServiceDate = addDaysToDateString(baseDate, numericIntervalDays)

      const { error } = await supabase.from('maintenance_schedules').insert({
        user_id: userId,
        vehicle_name: trimmedVehicle,
        service_type: trimmedType,
        interval_days: numericIntervalDays,
        interval_km: intervalKm ? Number(intervalKm) : null,
        last_service_date: baseDate,
        last_odometer: lastOdometer ? Number(lastOdometer) : null,
        next_service_date: nextServiceDate,
        is_notified: false,
      })

      if (error) throw error
      setIsAddModalOpen(false)
      await fetchServiceData()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menyimpan jadwal servis.')
    } finally {
      setIsSavingSchedule(false)
    }
  }

  const handleDeleteSchedule = async (scheduleId) => {
    if (!supabase || deletingScheduleId) return
    setDeletingScheduleId(scheduleId)
    setErrorMessage('')
    try {
      const { error } = await supabase
        .from('maintenance_schedules')
        .delete()
        .eq('id', scheduleId)
      if (error) throw error
      setSchedules((prev) => prev.filter((item) => item.id !== scheduleId))
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menghapus jadwal servis.')
    } finally {
      setDeletingScheduleId(null)
    }
  }

  const openCompleteModal = (schedule) => {
    setCompletingSchedule(schedule)
    setLogDate(getTodayDateString())
    setLogOdometer(schedule.last_odometer ? String(schedule.last_odometer) : '')
    setLogCost('')
    setLogWorkshop('')
    setLogNotes('')
    setRecordToFinance(wallets.length > 0 && expenseCategories.length > 0)
    setSelectedWalletId(wallets[0]?.id ?? '')

    const serviceCat =
      expenseCategories.find((c) => {
        const lower = c.name.toLowerCase()
        return lower.includes('servis') || lower.includes('perawatan')
      }) ?? expenseCategories[0]
    setSelectedCategoryId(serviceCat?.id ?? '')
  }

  const handleSaveServiceLog = async (e) => {
    e.preventDefault()
    if (!supabase || !userId || !completingSchedule || isSavingLog) return

    const serviceDate = logDate || getTodayDateString()
    const numericCost = Number(logCost) || 0
    const numericOdometer = logOdometer ? Number(logOdometer) : null

    if (recordToFinance && numericCost > 0) {
      if (!selectedWalletId || !selectedCategoryId) {
        setErrorMessage(
          'Pilih dompet dan kategori pengeluaran untuk mencatat biaya ke Keuangan.',
        )
        return
      }
    }

    setIsSavingLog(true)
    setErrorMessage('')
    try {
      // 1. Simpan ke maintenance_logs
      const { error: logErr } = await supabase.from('maintenance_logs').insert({
        user_id: userId,
        schedule_id: completingSchedule.id,
        service_date: serviceDate,
        odometer: numericOdometer,
        cost: numericCost,
        workshop_name: logWorkshop.trim() || null,
        notes: logNotes.trim() || null,
      })
      if (logErr) throw logErr

      // 2. Update maintenance_schedules
      const nextServiceDate = addDaysToDateString(
        serviceDate,
        Number(completingSchedule.interval_days) || 30,
      )
      const { error: updateErr } = await supabase
        .from('maintenance_schedules')
        .update({
          last_service_date: serviceDate,
          last_odometer:
            numericOdometer !== null
              ? numericOdometer
              : completingSchedule.last_odometer,
          next_service_date: nextServiceDate,
          is_notified: false,
        })
        .eq('id', completingSchedule.id)
      if (updateErr) throw updateErr

      // 3. Opsional: catat ke transactions sebagai pengeluaran
      if (
        recordToFinance &&
        numericCost > 0 &&
        selectedWalletId &&
        selectedCategoryId
      ) {
        const descParts = [
          `Servis ${completingSchedule.vehicle_name}`,
          completingSchedule.service_type,
        ]
        if (logWorkshop.trim()) {
          descParts.push(`(${logWorkshop.trim()})`)
        }
        const { error: txErr } = await supabase.from('transactions').insert({
          user_id: userId,
          wallet_id: selectedWalletId,
          category_id: selectedCategoryId,
          type: 'expense',
          amount: numericCost,
          transaction_date: serviceDate,
          description: descParts.join(' - '),
        })
        if (txErr) throw txErr
      }

      setCompletingSchedule(null)
      await fetchServiceData()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal mencatat penyelesaian servis.')
    } finally {
      setIsSavingLog(false)
    }
  }

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-slate-500">
        <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
        <p className="mt-2 text-xs font-medium">Memuat data servis...</p>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Bagian Daftar Jadwal Servis */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Jadwal Servis Rutin
            </h2>
            <p className="text-[11px] text-slate-400">
              {schedules.length} jadwal aktif
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={
                schedules.filter((s) => s.next_service_date).length === 0
              }
              onClick={() => {
                const upcoming = schedules
                  .filter((s) => s.next_service_date)
                  .map((s) => ({
                    id: s.id,
                    title: `Servis ${s.vehicle_name}: ${s.service_type}`,
                    description: `Jadwal perawatan ${s.vehicle_name} — ${s.service_type}`,
                    startDate: s.next_service_date,
                    allDay: true,
                  }))
                if (upcoming.length > 0) {
                  downloadIcsFile(upcoming, 'jadwal-servis-my-life-manager.ics')
                }
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5 text-emerald-600" />
              <span className="hidden sm:inline">Ekspor Semua (.ics)</span>
              <span className="sm:hidden">.ics</span>
            </button>
            <button
              id="add-service-schedule-button"
              type="button"
              onClick={openAddScheduleModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800 active:scale-[0.98]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Jadwal</span>
            </button>
          </div>
        </div>

        {schedules.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-8 text-center text-xs text-slate-400">
            Belum ada jadwal servis kendaraan. Klik &quot;+ Jadwal&quot; untuk
            menambahkan.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {schedules.map((schedule) => {
              const daysRemaining = getDaysRemaining(schedule.next_service_date)
              const isOverdue = daysRemaining !== null && daysRemaining < 0
              const isSoon =
                daysRemaining !== null && daysRemaining >= 0 && daysRemaining <= 7

              let badgeClass = 'bg-emerald-50 text-emerald-700'
              let badgeText = `${daysRemaining} hari lagi`
              let cardBorder = 'border-slate-200/80'

              if (daysRemaining === null) {
                badgeClass = 'bg-slate-100 text-slate-600'
                badgeText = 'Jadwal belum diatur'
              } else if (isOverdue) {
                badgeClass = 'bg-rose-100 text-rose-700'
                badgeText = `Terlewat ${Math.abs(daysRemaining)} hari`
                cardBorder = 'border-rose-200 bg-rose-50/20'
              } else if (daysRemaining === 0) {
                badgeClass = 'bg-amber-100 text-amber-800'
                badgeText = 'Jatuh tempo hari ini'
                cardBorder = 'border-amber-200 bg-amber-50/20'
              } else if (isSoon) {
                badgeClass = 'bg-amber-100 text-amber-800'
                badgeText = `H-${daysRemaining} lagi`
                cardBorder = 'border-amber-200 bg-amber-50/20'
              }

              return (
                <div
                  key={schedule.id}
                  className={`rounded-2xl border bg-white p-4 shadow-2xs ${cardBorder}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                        <Wrench className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                          {schedule.vehicle_name}
                        </p>
                        <h3 className="truncate text-sm font-bold text-slate-900">
                          {schedule.service_type}
                        </h3>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badgeClass}`}
                      >
                        {badgeText}
                      </span>
                      {schedule.next_service_date && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              downloadIcsFile(
                                [
                                  {
                                    id: schedule.id,
                                    title: `Servis ${schedule.vehicle_name}: ${schedule.service_type}`,
                                    description: `Jadwal perawatan ${schedule.vehicle_name} — ${schedule.service_type}`,
                                    startDate: schedule.next_service_date,
                                    allDay: true,
                                  },
                                ],
                                `servis-${schedule.id.slice(0, 8)}.ics`,
                              )
                            }
                            title="Download .ics (Apple/Samsung/Google Calendar)"
                            className="rounded-lg p-1 text-slate-400 transition hover:bg-emerald-50 hover:text-emerald-600"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                          <a
                            href={buildGoogleCalendarUrl({
                              title: `Servis ${schedule.vehicle_name}: ${schedule.service_type}`,
                              description: `Jadwal perawatan ${schedule.vehicle_name} — ${schedule.service_type}`,
                              startDate: schedule.next_service_date,
                              allDay: true,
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
                        onClick={() => handleDeleteSchedule(schedule.id)}
                        disabled={deletingScheduleId === schedule.id}
                        aria-label={`Hapus jadwal ${schedule.service_type}`}
                        className="rounded-lg p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                      >
                        {deletingScheduleId === schedule.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-[11px] text-slate-600">
                    <div className="flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-slate-400" />
                      <div>
                        <p className="text-slate-400">Terakhir</p>
                        <p className="font-semibold text-slate-700">
                          {formatShortDate(schedule.last_service_date)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-slate-400" />
                      <div>
                        <p className="text-slate-400">Berikutnya</p>
                        <p className="font-semibold text-slate-700">
                          {formatShortDate(schedule.next_service_date)}
                        </p>
                      </div>
                    </div>
                  </div>

                  {(schedule.last_odometer || schedule.interval_km) && (
                    <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500">
                      <Gauge className="h-3.5 w-3.5 text-slate-400" />
                      <span>
                        {schedule.last_odometer
                          ? `Odometer terakhir: ${Number(schedule.last_odometer).toLocaleString('id-ID')} km`
                          : ''}
                        {schedule.last_odometer && schedule.interval_km
                          ? ' • '
                          : ''}
                        {schedule.interval_km
                          ? `Interval: ${Number(schedule.interval_km).toLocaleString('id-ID')} km`
                          : ''}
                      </span>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => openCompleteModal(schedule)}
                    className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white py-2 text-xs font-semibold text-slate-800 transition hover:border-slate-900 hover:bg-slate-900 hover:text-white active:scale-[0.99]"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Catat Selesai Servis</span>
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* Bagian Riwayat Servis */}
      <section className="space-y-2.5">
        <div className="flex items-center gap-1.5">
          <History className="h-4 w-4 text-slate-500" />
          <h2 className="text-sm font-bold text-slate-900">Riwayat Servis</h2>
        </div>

        {logs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-6 text-center text-xs text-slate-400">
            Belum ada riwayat servis yang tercatat.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {logs.map((log) => {
              const relatedSchedule = scheduleMap.get(log.schedule_id)
              return (
                <div
                  key={log.id}
                  className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {relatedSchedule
                          ? `${relatedSchedule.vehicle_name} — ${relatedSchedule.service_type}`
                          : 'Servis Kendaraan'}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {formatShortDate(log.service_date)}
                        {log.workshop_name ? ` • ${log.workshop_name}` : ''}
                        {log.odometer
                          ? ` • ${Number(log.odometer).toLocaleString('id-ID')} km`
                          : ''}
                      </p>
                      {log.notes && (
                        <p className="mt-1 text-xs text-slate-500">
                          {log.notes}
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 text-xs font-bold text-slate-900">
                      {Number(log.cost) > 0 ? formatRupiah(log.cost) : 'Gratis'}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* Modal Tambah Jadwal Servis */}
      {isAddModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-schedule-title"
        >
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3
                id="add-schedule-title"
                className="text-base font-bold text-slate-900"
              >
                Tambah Jadwal Servis
              </h3>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSchedule} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Nama Kendaraan
                </label>
                <input
                  type="text"
                  required
                  value={vehicleName}
                  onChange={(e) => setVehicleName(e.target.value)}
                  placeholder="Contoh: Motor Vario 160 / Sepeda Lipat"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Jenis Servis
                </label>
                <input
                  type="text"
                  required
                  value={serviceType}
                  onChange={(e) => setServiceType(e.target.value)}
                  placeholder="Contoh: Ganti Oli Mesin / Servis CVT"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Interval (Hari)
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={intervalDays}
                    onChange={(e) => setIntervalDays(e.target.value)}
                    placeholder="60"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Interval KM (Opsional)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={intervalKm}
                    onChange={(e) => setIntervalKm(e.target.value)}
                    placeholder="2000"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Servis Terakhir
                  </label>
                  <input
                    type="date"
                    required
                    value={lastServiceDate}
                    onChange={(e) => setLastServiceDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Odometer (Opsional)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={lastOdometer}
                    onChange={(e) => setLastOdometer(e.target.value)}
                    placeholder="12500"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                Jadwal servis berikutnya otomatis dihitung:{' '}
                <span className="font-semibold text-slate-900">
                  {previewNextServiceDate}
                </span>
              </div>

              <button
                type="submit"
                disabled={isSavingSchedule}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
              >
                {isSavingSchedule ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <span>Simpan Jadwal</span>
                )}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal Catat Selesai Servis */}
      {completingSchedule && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="complete-service-title"
        >
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="min-w-0">
                <h3
                  id="complete-service-title"
                  className="text-base font-bold text-slate-900"
                >
                  Catat Selesai Servis
                </h3>
                <p className="truncate text-xs text-slate-500">
                  {completingSchedule.vehicle_name} —{' '}
                  {completingSchedule.service_type}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCompletingSchedule(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveServiceLog} className="mt-4 space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Tanggal Servis
                  </label>
                  <input
                    type="date"
                    required
                    value={logDate}
                    onChange={(e) => setLogDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Odometer (Opsional)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={logOdometer}
                    onChange={(e) => setLogOdometer(e.target.value)}
                    placeholder="14500"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Biaya (Rp)
                  </label>
                  <CurrencyInput
                    value={logCost}
                    onChange={(val) => setLogCost(val)}
                    placeholder="Rp. 0"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Nama Bengkel
                  </label>
                  <input
                    type="text"
                    value={logWorkshop}
                    onChange={(e) => setLogWorkshop(e.target.value)}
                    placeholder="AHASS / Bengkel..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Catatan (Opsional)
                </label>
                <input
                  type="text"
                  value={logNotes}
                  onChange={(e) => setLogNotes(e.target.value)}
                  placeholder="Contoh: Ganti oli MPX2 + cek kampas rem"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                />
              </div>

              {/* Opsi integrasi Keuangan */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
                <label className="flex items-start gap-2.5 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={recordToFinance}
                    onChange={(e) => setRecordToFinance(e.target.checked)}
                    disabled={wallets.length === 0 || expenseCategories.length === 0}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                  />
                  <span>
                    Catat biaya servis ini ke Keuangan?
                    {wallets.length === 0 || expenseCategories.length === 0
                      ? ' (buat dompet & kategori di Tab Keuangan terlebih dahulu)'
                      : ''}
                  </span>
                </label>

                {recordToFinance &&
                  wallets.length > 0 &&
                  expenseCategories.length > 0 && (
                    <div className="grid grid-cols-2 gap-2.5 pt-1">
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                          Dompet
                        </label>
                        <select
                          value={selectedWalletId}
                          onChange={(e) => setSelectedWalletId(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                        >
                          {wallets.map((w) => (
                            <option key={w.id} value={w.id}>
                              {w.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                          Kategori
                        </label>
                        <select
                          value={selectedCategoryId}
                          onChange={(e) =>
                            setSelectedCategoryId(e.target.value)
                          }
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                        >
                          {expenseCategories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}
              </div>

              <button
                type="submit"
                disabled={isSavingLog}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
              >
                {isSavingLog ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <span>Simpan &amp; Perbarui Jadwal</span>
                )}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
