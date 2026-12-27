import {
  Banknote,
  CreditCard,
  PiggyBank,
  TrendingUp,
  Wallet,
} from 'lucide-react'

export const WALLET_ICON_CATEGORIES = [
  { id: 'all', label: 'Semua' },
  { id: 'bank', label: 'Bank' },
  { id: 'digital_bank', label: 'Bank Digital' },
  { id: 'ewallet', label: 'E-Wallet' },
  { id: 'general', label: 'Umum' },
]

export const WALLET_ICON_PRESETS = [
  // Bank
  {
    key: 'bca',
    label: 'BCA',
    badge: 'BCA',
    category: 'bank',
    bg: '#00529C',
    text: '#FFFFFF',
    keywords: ['bca', 'bank central asia'],
  },
  {
    key: 'mandiri',
    label: 'Mandiri',
    badge: 'MDR',
    category: 'bank',
    bg: '#003D79',
    text: '#FFFFFF',
    accent: '#FFB81C',
    keywords: ['mandiri', 'livin'],
  },
  {
    key: 'bri',
    label: 'BRI',
    badge: 'BRI',
    category: 'bank',
    bg: '#00529C',
    text: '#FFFFFF',
    accent: '#F37021',
    keywords: ['bri', 'brimo', 'rakyat indonesia'],
  },
  {
    key: 'bni',
    label: 'BNI',
    badge: 'BNI',
    category: 'bank',
    bg: '#F15A22',
    text: '#FFFFFF',
    keywords: ['bni', 'wondr'],
  },
  {
    key: 'bsi',
    label: 'BSI',
    badge: 'BSI',
    category: 'bank',
    bg: '#00A39D',
    text: '#FFFFFF',
    accent: '#FBBF24',
    keywords: ['bsi', 'syariah indonesia'],
  },
  {
    key: 'cimb',
    label: 'CIMB Niaga',
    badge: 'CIMB',
    category: 'bank',
    bg: '#790008',
    text: '#FFFFFF',
    keywords: ['cimb', 'niaga', 'octo'],
  },
  {
    key: 'btn',
    label: 'BTN',
    badge: 'BTN',
    category: 'bank',
    bg: '#005596',
    text: '#FFFFFF',
    accent: '#FACC15',
    keywords: ['btn'],
  },
  {
    key: 'permata',
    label: 'Permata',
    badge: 'PRM',
    category: 'bank',
    bg: '#00805E',
    text: '#FFFFFF',
    keywords: ['permata'],
  },
  {
    key: 'danamon',
    label: 'Danamon',
    badge: 'DMN',
    category: 'bank',
    bg: '#F37021',
    text: '#FFFFFF',
    keywords: ['danamon'],
  },

  // Bank Digital
  {
    key: 'seabank',
    label: 'SeaBank',
    badge: 'SEA',
    category: 'digital_bank',
    bg: '#FF6B00',
    text: '#FFFFFF',
    keywords: ['seabank', 'sea bank'],
  },
  {
    key: 'jago',
    label: 'Bank Jago',
    badge: 'Jago',
    category: 'digital_bank',
    bg: '#FBBF24',
    text: '#111827',
    keywords: ['jago'],
  },
  {
    key: 'blu',
    label: 'blu by BCA',
    badge: 'blu',
    category: 'digital_bank',
    bg: '#00C2CB',
    text: '#FFFFFF',
    keywords: ['blu'],
  },
  {
    key: 'jenius',
    label: 'Jenius',
    badge: 'JNS',
    category: 'digital_bank',
    bg: '#00AEEF',
    text: '#FFFFFF',
    keywords: ['jenius', 'btpn'],
  },
  {
    key: 'neobank',
    label: 'Neobank',
    badge: 'Neo',
    category: 'digital_bank',
    bg: '#FFD100',
    text: '#111827',
    keywords: ['neo', 'neobank', 'bnc'],
  },
  {
    key: 'allo',
    label: 'Allo Bank',
    badge: 'Allo',
    category: 'digital_bank',
    bg: '#6D28D9',
    text: '#FFFFFF',
    keywords: ['allo'],
  },

  // E-Wallet
  {
    key: 'gopay',
    label: 'GoPay',
    badge: 'GoPay',
    category: 'ewallet',
    bg: '#00AED6',
    text: '#FFFFFF',
    keywords: ['gopay', 'go-pay', 'gojek'],
  },
  {
    key: 'ovo',
    label: 'OVO',
    badge: 'OVO',
    category: 'ewallet',
    bg: '#4C3494',
    text: '#FFFFFF',
    keywords: ['ovo'],
  },
  {
    key: 'dana',
    label: 'DANA',
    badge: 'DANA',
    category: 'ewallet',
    bg: '#118EEA',
    text: '#FFFFFF',
    keywords: ['dana'],
  },
  {
    key: 'shopeepay',
    label: 'ShopeePay',
    badge: 'SPay',
    category: 'ewallet',
    bg: '#EE4D2D',
    text: '#FFFFFF',
    keywords: ['shopee', 'shopeepay', 'spay'],
  },
  {
    key: 'linkaja',
    label: 'LinkAja',
    badge: 'Link',
    category: 'ewallet',
    bg: '#E82529',
    text: '#FFFFFF',
    keywords: ['linkaja', 'link aja'],
  },

  // Umum
  {
    key: 'cash',
    label: 'Tunai',
    category: 'general',
    bg: '#10B981',
    text: '#FFFFFF',
    lucideIcon: Banknote,
    keywords: ['cash', 'tunai', 'uang', 'kas'],
  },
  {
    key: 'wallet',
    label: 'Dompet',
    category: 'general',
    bg: '#334155',
    text: '#FFFFFF',
    lucideIcon: Wallet,
    keywords: ['dompet', 'wallet'],
  },
  {
    key: 'credit_card',
    label: 'Kartu Kredit',
    category: 'general',
    bg: '#4F46E5',
    text: '#FFFFFF',
    lucideIcon: CreditCard,
    keywords: ['kredit', 'credit', 'cc', 'kartu'],
  },
  {
    key: 'savings',
    label: 'Tabungan',
    category: 'general',
    bg: '#0EA5E9',
    text: '#FFFFFF',
    lucideIcon: PiggyBank,
    keywords: ['tabungan', 'celengan', 'saving', 'darurat'],
  },
  {
    key: 'investment',
    label: 'Investasi',
    category: 'general',
    bg: '#059669',
    text: '#FFFFFF',
    lucideIcon: TrendingUp,
    keywords: ['invest', 'saham', 'reksadana', 'bibit', 'stockbit', 'emas'],
  },
]

const PRESET_MAP = new Map(WALLET_ICON_PRESETS.map((p) => [p.key, p]))

export function detectWalletIcon(walletName = '') {
  const lower = String(walletName || '').toLowerCase().trim()
  if (!lower) return 'wallet'
  for (const preset of WALLET_ICON_PRESETS) {
    if (preset.key === 'wallet') continue
    if (preset.keywords?.some((kw) => lower.includes(kw))) {
      return preset.key
    }
  }
  return 'wallet'
}

export function resolveWalletIconKey(icon, walletName = '') {
  if (icon && icon !== 'wallet' && PRESET_MAP.has(icon)) {
    return icon
  }
  if (walletName) {
    const detected = detectWalletIcon(walletName)
    if (detected !== 'wallet') return detected
  }
  return PRESET_MAP.has(icon) ? icon : 'wallet'
}

const SIZE_CLASSES = {
  xs: { box: 'h-5 w-5 rounded-md', icon: 'h-3 w-3', font: 'text-[7px]' },
  sm: { box: 'h-7 w-7 rounded-lg', icon: 'h-3.5 w-3.5', font: 'text-[8px]' },
  md: { box: 'h-9 w-9 rounded-xl', icon: 'h-4 w-4', font: 'text-[10px]' },
  lg: { box: 'h-11 w-11 rounded-xl', icon: 'h-5 w-5', font: 'text-[11px]' },
}

export default function WalletIcon({
  icon,
  name = '',
  size = 'md',
  className = '',
}) {
  const resolvedKey = resolveWalletIconKey(icon, name)
  const preset = PRESET_MAP.get(resolvedKey) || PRESET_MAP.get('wallet')
  const dims = SIZE_CLASSES[size] || SIZE_CLASSES.md

  const LucideComp = preset.lucideIcon

  return (
    <span
      title={preset.label}
      style={{ backgroundColor: preset.bg, color: preset.text }}
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden font-extrabold tracking-tight shadow-2xs ring-1 ring-black/10 select-none dark:ring-white/15 ${dims.box} ${className}`}
    >
      {preset.accent && (
        <span
          aria-hidden="true"
          style={{ backgroundColor: preset.accent }}
          className="absolute inset-x-0 bottom-0 h-1"
        />
      )}
      {LucideComp ? (
        <LucideComp className={dims.icon} strokeWidth={2.2} />
      ) : (
        <span className={`leading-none ${dims.font}`}>{preset.badge}</span>
      )}
    </span>
  )
}
