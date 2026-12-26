import { useState } from 'react'
import { Calculator, PiggyBank, ShieldAlert } from 'lucide-react'
import { formatRupiah } from '../lib/format'

const EMERGENCY_MULTIPLIERS = [
  { id: 'single', label: 'Lajang (6x)', multiplier: 6 },
  { id: 'married', label: 'Menikah (9x)', multiplier: 9 },
  { id: 'family', label: 'Menikah + Anak (12x)', multiplier: 12 },
]

export default function CalculatorSection() {
  // 1. Kalkulator Dana Darurat
  const [monthlyExpense, setMonthlyExpense] = useState('4000000')
  const [statusMultiplier, setStatusMultiplier] = useState(6)

  // 2. Simulasi Target Tabungan
  const [targetAmount, setTargetAmount] = useState('12000000')
  const [durationMonths, setDurationMonths] = useState('12')

  const numericExpense = Math.max(0, Number(monthlyExpense) || 0)
  const emergencyTarget = numericExpense * statusMultiplier

  const numericTarget = Math.max(0, Number(targetAmount) || 0)
  const numericMonths = Math.max(1, Number(durationMonths) || 1)
  const perMonth = Math.ceil(numericTarget / numericMonths)
  const perDay = Math.ceil(numericTarget / (numericMonths * 30))

  return (
    <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {/* A. Kalkulator Dana Darurat */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
            <ShieldAlert className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Kalkulator Dana Darurat
            </h3>
            <p className="text-[11px] text-slate-400">
              Hitung cadangan dana ideal sesuai status tanggungan
            </p>
          </div>
        </div>

        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Pengeluaran Rutin per Bulan (Rp)
            </label>
            <input
              type="number"
              min="0"
              value={monthlyExpense}
              onChange={(e) => setMonthlyExpense(e.target.value)}
              placeholder="4000000"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600">
              Status Tanggungan
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {EMERGENCY_MULTIPLIERS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStatusMultiplier(opt.multiplier)}
                  className={`rounded-xl border px-2 py-2 text-[11px] font-semibold transition ${
                    statusMultiplier === opt.multiplier
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-500 dark:bg-emerald-600'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-slate-900 p-4 text-white">
          <p className="text-[11px] text-slate-400">
            Target Dana Darurat Ideal ({statusMultiplier}x pengeluaran)
          </p>
          <p className="mt-1 text-xl font-bold text-emerald-300">
            {formatRupiah(emergencyTarget)}
          </p>
        </div>
      </div>

      {/* B. Simulasi Target Tabungan */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400">
            <PiggyBank className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Simulasi Target Tabungan
            </h3>
            <p className="text-[11px] text-slate-400">
              Hitung setoran bulanan &amp; harian untuk capai target
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Target Nominal (Rp)
            </label>
            <input
              type="number"
              min="0"
              value={targetAmount}
              onChange={(e) => setTargetAmount(e.target.value)}
              placeholder="12000000"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Lama Waktu (Bulan)
            </label>
            <input
              type="number"
              min="1"
              value={durationMonths}
              onChange={(e) => setDurationMonths(e.target.value)}
              placeholder="12"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl bg-slate-900 p-3.5 text-white">
            <div className="flex items-center gap-1 text-[11px] text-slate-400">
              <Calculator className="h-3 w-3" />
              <span>Per Bulan</span>
            </div>
            <p className="mt-1 truncate text-base font-bold text-sky-300">
              {formatRupiah(perMonth)}
            </p>
          </div>
          <div className="rounded-2xl bg-slate-900 p-3.5 text-white">
            <div className="flex items-center gap-1 text-[11px] text-slate-400">
              <Calculator className="h-3 w-3" />
              <span>Per Hari</span>
            </div>
            <p className="mt-1 truncate text-base font-bold text-emerald-300">
              {formatRupiah(perDay)}
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}
