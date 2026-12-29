import { useEffect, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Download,
  Fingerprint,
  Loader2,
  Lock,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react'
import {
  downloadFullJsonBackup,
  parseBackupJsonFile,
  restoreFullJsonBackup,
} from '../lib/backup'
import { clearPinConfig, hashPin, savePinConfig } from '../lib/security'
import { supabase } from '../lib/supabase'
import {
  clearBiometricConfig,
  isBiometricEnabled,
  isBiometricSupported,
  registerBiometric,
} from '../utils/biometricAuth'

export default function SecurityDataModal({
  isOpen,
  onClose,
  userId,
  pinConfig,
  onPinConfigChange,
}) {
  const [pinLength, setPinLength] = useState(pinConfig?.length || 4)
  const [autoLockMode, setAutoLockMode] = useState(
    pinConfig?.autoLockMode || 'immediate',
  )
  const [newPin, setNewPin] = useState('')
  const [confirmPin, setConfirmPin] = useState('')
  const [pinError, setPinError] = useState('')
  const [pinSuccess, setPinSuccess] = useState('')
  const [isSavingPin, setIsSavingPin] = useState(false)

  // Biometrik (WebAuthn) state
  const [biometricSupported, setBiometricSupported] = useState(false)
  const [biometricEnabled, setBiometricEnabled] = useState(() =>
    isBiometricEnabled(),
  )
  const [isTogglingBiometric, setIsTogglingBiometric] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    let active = true
    setBiometricEnabled(isBiometricEnabled())
    isBiometricSupported().then((supported) => {
      if (active) setBiometricSupported(supported)
    })
    return () => {
      active = false
    }
  }, [isOpen])

  // Backup & Restore state
  const [isBackingUp, setIsBackingUp] = useState(false)
  const [backupResult, setBackupResult] = useState(null)
  const [backupError, setBackupError] = useState('')
  const [restorePreview, setRestorePreview] = useState(null)
  const [isRestoring, setIsRestoring] = useState(false)
  const [restoreSuccess, setRestoreSuccess] = useState('')

  if (!isOpen) return null

  const handleSavePin = async (e) => {
    e.preventDefault()
    setPinError('')
    setPinSuccess('')

    const cleanPin = newPin.trim()
    const cleanConfirm = confirmPin.trim()

    if (!/^\d+$/.test(cleanPin)) {
      setPinError('PIN hanya boleh berisi angka (0-9).')
      return
    }
    if (cleanPin.length !== pinLength) {
      setPinError(`PIN harus tepat ${pinLength} digit angka.`)
      return
    }
    if (cleanPin !== cleanConfirm) {
      setPinError('Konfirmasi PIN tidak cocok.')
      return
    }

    setIsSavingPin(true)
    try {
      const hash = await hashPin(cleanPin)
      const nextConfig = {
        enabled: true,
        hash,
        length: pinLength,
        autoLockMode,
      }
      savePinConfig(nextConfig)
      onPinConfigChange(nextConfig)
      setNewPin('')
      setConfirmPin('')
      setPinSuccess(
        pinConfig.enabled
          ? 'PIN berhasil diperbarui!'
          : 'Kunci PIN Aplikasi berhasil diaktifkan!',
      )
    } catch (err) {
      setPinError(err?.message || 'Gagal menyimpan PIN.')
    } finally {
      setIsSavingPin(false)
    }
  }

  const handleAutoLockModeChange = (mode) => {
    setAutoLockMode(mode)
    if (pinConfig.enabled) {
      const nextConfig = { ...pinConfig, autoLockMode: mode }
      savePinConfig(nextConfig)
      onPinConfigChange(nextConfig)
      setPinSuccess('Pengaturan jeda kunci otomatis disimpan.')
    }
  }

  const handleDisablePin = () => {
    clearPinConfig()
    clearBiometricConfig()
    setBiometricEnabled(false)
    const nextConfig = {
      enabled: false,
      hash: '',
      length: 4,
      autoLockMode: 'immediate',
    }
    onPinConfigChange(nextConfig)
    setNewPin('')
    setConfirmPin('')
    setPinError('')
    setPinSuccess('Kunci PIN & Biometrik telah dinonaktifkan.')
  }

  const handleToggleBiometric = async () => {
    if (isTogglingBiometric) return
    setPinError('')
    setPinSuccess('')

    if (!pinConfig.enabled) {
      setPinError('Aktifkan Kunci PIN terlebih dahulu sebagai cadangan.')
      return
    }

    if (biometricEnabled) {
      clearBiometricConfig()
      setBiometricEnabled(false)
      setPinSuccess('Kunci Biometrik pada perangkat ini dinonaktifkan.')
      return
    }

    setIsTogglingBiometric(true)
    try {
      await registerBiometric(userId || 'Pengguna')
      setBiometricEnabled(true)
      setPinSuccess(
        'Kunci Biometrik (Sidik Jari / Wajah) berhasil diaktifkan pada perangkat ini!',
      )
    } catch (err) {
      clearBiometricConfig()
      setBiometricEnabled(false)
      const isAbort =
        err?.name === 'NotAllowedError' || err?.name === 'AbortError'
      setPinError(
        isAbort
          ? 'Pendaftaran biometrik dibatalkan.'
          : err?.message || 'Gagal mengaktifkan kunci biometrik.',
      )
    } finally {
      setIsTogglingBiometric(false)
    }
  }

  const handleDownloadBackup = async () => {
    if (isBackingUp) return
    setIsBackingUp(true)
    setBackupError('')
    setBackupResult(null)
    try {
      const result = await downloadFullJsonBackup(supabase, userId)
      setBackupResult(result)
    } catch (err) {
      setBackupError(err?.message || 'Gagal mengunduh backup data.')
    } finally {
      setIsBackingUp(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="security-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <h2
              id="security-modal-title"
              className="text-base font-bold text-slate-900"
            >
              Pengaturan Keamanan &amp; Data
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan keamanan"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-5">
          {/* Bagian 1: Kunci PIN Aplikasi */}
          <section className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-slate-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  Kunci PIN Aplikasi
                </h3>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  pinConfig.enabled
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-slate-200 text-slate-600'
                }`}
              >
                {pinConfig.enabled ? `Aktif (${pinConfig.length} Digit)` : 'Nonaktif'}
              </span>
            </div>

            {pinError && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{pinError}</span>
              </div>
            )}

            {pinSuccess && (
              <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{pinSuccess}</span>
              </div>
            )}

            {/* Pilihan Jeda Kunci Otomatis */}
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                Jeda Kunci Otomatis
              </label>
              <select
                value={autoLockMode}
                onChange={(e) => handleAutoLockModeChange(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="immediate">Langsung saat buka aplikasi</option>
                <option value="5min">Setelah 5 menit tidak aktif</option>
              </select>
            </div>

            {/* Toggle Kunci Biometrik (Hanya tampil jika perangkat mendukung) */}
            {biometricSupported && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 dark:border-slate-700/80 dark:bg-slate-900/80">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
                    <Fingerprint className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                      Buka dengan Sidik Jari / Wajah
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {pinConfig.enabled
                        ? 'Alternatif cepat selain PIN (khusus perangkat ini).'
                        : 'Aktifkan PIN terlebih dahulu sebagai cadangan.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={biometricEnabled}
                  disabled={!pinConfig.enabled || isTogglingBiometric}
                  onClick={handleToggleBiometric}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                    biometricEnabled
                      ? 'bg-emerald-600'
                      : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                      biometricEnabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            )}

            <form onSubmit={handleSavePin} className="space-y-2.5 pt-1">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPinLength(4)
                    setNewPin('')
                    setConfirmPin('')
                  }}
                  className={`rounded-lg border py-1.5 text-xs font-semibold transition ${
                    pinLength === 4
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-500 dark:bg-emerald-600'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  4 Digit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPinLength(6)
                    setNewPin('')
                    setConfirmPin('')
                  }}
                  className={`rounded-lg border py-1.5 text-xs font-semibold transition ${
                    pinLength === 6
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-500 dark:bg-emerald-600'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  6 Digit
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={pinLength}
                  value={newPin}
                  onChange={(e) =>
                    setNewPin(e.target.value.replace(/\D/g, ''))
                  }
                  placeholder={`PIN baru (${pinLength} angka)`}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                />
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={pinLength}
                  value={confirmPin}
                  onChange={(e) =>
                    setConfirmPin(e.target.value.replace(/\D/g, ''))
                  }
                  placeholder="Ulangi PIN"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={isSavingPin || !newPin}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                >
                  {isSavingPin ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <span>
                      {pinConfig.enabled ? 'Ubah PIN' : 'Aktifkan PIN'}
                    </span>
                  )}
                </button>
                {pinConfig.enabled && (
                  <button
                    type="button"
                    onClick={handleDisablePin}
                    className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    Nonaktifkan
                  </button>
                )}
              </div>
            </form>
          </section>

          {/* Bagian 2: Backup Data Penuh (JSON) */}
          <section className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-slate-600" />
              <h3 className="text-sm font-bold text-slate-900">
                Backup Data Penuh
              </h3>
            </div>
            <p className="text-xs leading-relaxed text-slate-500">
              Unduh seluruh data Anda (dompet, transaksi, anggaran, tabungan,
              utang/piutang, tagihan rutin, kategori kustom, agenda, dan servis)
              ke dalam 1 file JSON.
            </p>

            {backupError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {backupError}
              </div>
            )}

            {backupResult && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800">
                <p className="font-semibold">
                  Backup berhasil! Total {backupResult.totalRecords} data
                  diunduh.
                </p>
                <p className="mt-0.5 font-mono text-[10px] opacity-80">
                  {backupResult.filename}
                </p>
              </div>
            )}

            {restoreSuccess && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-800">
                {restoreSuccess}
              </div>
            )}

            {restorePreview && (
              <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <p className="font-semibold">
                  Preview Restore: {restorePreview.totalRecords} data ditemukan
                </p>
                <p className="text-[11px] opacity-85">
                  Tabel:{' '}
                  {Object.entries(restorePreview.tableCounts)
                    .map(([t, c]) => `${t} (${c})`)
                    .join(', ')}
                </p>
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isRestoring}
                    onClick={async () => {
                      setIsRestoring(true)
                      setBackupError('')
                      setRestoreSuccess('')
                      try {
                        const res = await restoreFullJsonBackup(
                          supabase,
                          userId,
                          restorePreview,
                        )
                        setRestorePreview(null)
                        setRestoreSuccess(
                          `Berhasil me-restore ${res.restoredCount} data! Muat ulang halaman jika perlu.`,
                        )
                      } catch (err) {
                        setBackupError(
                          err?.message || 'Gagal me-restore data backup.',
                        )
                      } finally {
                        setIsRestoring(false)
                      }
                    }}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
                  >
                    {isRestoring ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <span>Konfirmasi Restore</span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRestorePreview(null)}
                    className="rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                  >
                    Batal
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                id="download-json-backup-button"
                type="button"
                onClick={handleDownloadBackup}
                disabled={isBackingUp}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 disabled:opacity-60"
              >
                {isBackingUp ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Menyiapkan...</span>
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4" />
                    <span>Download (.json)</span>
                  </>
                )}
              </button>

              <label className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50">
                <Upload className="h-4 w-4 text-sky-600" />
                <span>Restore (.json)</span>
                <input
                  id="restore-json-backup-input"
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0]
                    e.target.value = ''
                    if (!file) return
                    setBackupError('')
                    setRestoreSuccess('')
                    try {
                      const preview = await parseBackupJsonFile(file)
                      setRestorePreview(preview)
                    } catch (err) {
                      setBackupError(
                        err?.message || 'File backup tidak valid.',
                      )
                    }
                  }}
                />
              </label>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
