import { formatNumberInput, terbilangRupiah } from '../lib/format'

function sanitizeRawDigits(raw, allowNegative) {
  const str = String(raw ?? '')
  const isNeg = allowNegative && str.trim().startsWith('-')
  const digits = str.replace(/\D/g, '')
  if (!digits) return isNeg ? '-' : ''
  return isNeg ? `-${digits}` : digits
}

function formatRpDisplay(raw, allowNegative) {
  const clean = sanitizeRawDigits(raw, allowNegative)
  if (!clean) return ''
  if (clean === '-') return '-Rp. '
  const isNeg = clean.startsWith('-')
  const digits = isNeg ? clean.slice(1) : clean
  const formatted = formatNumberInput(digits)
  return isNeg ? `-Rp. ${formatted}` : `Rp. ${formatted}`
}

export default function CurrencyInput({
  value,
  onChange,
  allowNegative = false,
  showTerbilang = true,
  placeholder = 'Rp. 0',
  className = '',
  terbilangClassName = '',
  disabled = false,
  required = false,
  id,
  name,
  autoFocus = false,
  'aria-label': ariaLabel,
}) {
  const cleanStr = sanitizeRawDigits(value, allowNegative)
  const displayValue = formatRpDisplay(value, allowNegative)
  const numericVal =
    cleanStr && cleanStr !== '-' ? Number(cleanStr) : 0

  const handleChange = (e) => {
    const rawInput = e.target.value
    const nextClean = sanitizeRawDigits(rawInput, allowNegative)
    onChange?.(nextClean)
  }

  return (
    <div className="w-full">
      <input
        id={id}
        name={name}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        autoFocus={autoFocus}
        disabled={disabled}
        required={required}
        aria-label={ariaLabel}
        placeholder={placeholder}
        value={displayValue}
        onChange={handleChange}
        className={
          className ||
          'w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none disabled:opacity-70 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
        }
      />
      {showTerbilang && numericVal !== 0 && !Number.isNaN(numericVal) && (
        <p
          className={
            terbilangClassName ||
            'mt-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400'
          }
        >
          Terbaca: {numericVal < 0 ? 'Minus ' : ''}
          {terbilangRupiah(Math.abs(numericVal))}
        </p>
      )}
    </div>
  )
}
