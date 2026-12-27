import {
  Cloud,
  Gamepad2,
  Music,
  Play,
  Sparkles,
  Tv,
  Wifi,
  Zap,
} from 'lucide-react'

export const SUBSCRIPTION_ICON_CATEGORIES = [
  { id: 'all', label: 'Semua' },
  { id: 'video', label: 'Video' },
  { id: 'music', label: 'Musik' },
  { id: 'cloud_ai', label: 'Cloud & AI' },
  { id: 'internet_general', label: 'Internet & Umum' },
]

export const SUBSCRIPTION_ICON_PRESETS = [
  // Video
  {
    key: 'youtube',
    label: 'YouTube',
    category: 'video',
    bg: '#FF0000',
    text: '#FFFFFF',
    renderSymbol: (iconClass) => (
      <Play className={`${iconClass} fill-current`} strokeWidth={2} />
    ),
    keywords: ['youtube', 'yt', 'yt premium'],
  },
  {
    key: 'netflix',
    label: 'Netflix',
    category: 'video',
    bg: '#141414',
    text: '#E50914',
    badge: 'N',
    badgeWeight: 'font-black text-base',
    keywords: ['netflix'],
  },
  {
    key: 'disney',
    label: 'Disney+',
    category: 'video',
    bg: '#113CCF',
    text: '#FFFFFF',
    badge: 'D+',
    keywords: ['disney', 'hotstar'],
  },
  {
    key: 'vidio',
    label: 'Vidio',
    category: 'video',
    bg: '#ED213A',
    text: '#FFFFFF',
    badge: 'Vidio',
    keywords: ['vidio'],
  },
  {
    key: 'prime',
    label: 'Prime Video',
    category: 'video',
    bg: '#00A8E1',
    text: '#FFFFFF',
    badge: 'Prime',
    keywords: ['prime', 'amazon'],
  },

  // Musik
  {
    key: 'spotify',
    label: 'Spotify',
    category: 'music',
    bg: '#1DB954',
    text: '#FFFFFF',
    renderSymbol: (iconClass) => (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        className={iconClass}
        aria-hidden="true"
      >
        <path d="M5 9.5c4.5-1.5 9.8-1.2 14 1" />
        <path d="M6.5 13.5c3.7-1.1 8-0.9 11.5 0.9" />
        <path d="M8 17.2c2.8-0.8 6.2-0.6 9 0.7" />
      </svg>
    ),
    keywords: ['spotify'],
  },
  {
    key: 'apple_music',
    label: 'Apple Music',
    category: 'music',
    bg: '#FA243C',
    text: '#FFFFFF',
    renderSymbol: (iconClass) => <Music className={iconClass} strokeWidth={2.2} />,
    keywords: ['apple music', 'musik', 'music', 'joox', 'resso'],
  },

  // Cloud & AI
  {
    key: 'icloud',
    label: 'iCloud',
    category: 'cloud_ai',
    bg: '#3B82F6',
    text: '#FFFFFF',
    renderSymbol: (iconClass) => <Cloud className={iconClass} strokeWidth={2.2} />,
    keywords: ['icloud', 'cloud', 'onedrive', 'dropbox'],
  },
  {
    key: 'google_one',
    label: 'Google One',
    category: 'cloud_ai',
    bg: '#FFFFFF',
    text: '#1E293B',
    renderSymbol: (iconClass) => (
      <svg viewBox="0 0 24 24" className={iconClass} aria-hidden="true">
        <path
          d="M12 4.5v15"
          stroke="#4285F4"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <path
          d="M8.5 8.5L12 5"
          stroke="#EA4335"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <circle cx="12" cy="19.5" r="2" fill="#34A853" />
        <circle cx="8" cy="9" r="1.8" fill="#FBBC05" />
      </svg>
    ),
    keywords: ['google one', 'google drive', 'gdrive', 'google'],
  },
  {
    key: 'canva',
    label: 'Canva',
    category: 'cloud_ai',
    bg: '#00C4CC',
    text: '#FFFFFF',
    badge: 'Canva',
    keywords: ['canva', 'figma', 'adobe'],
  },
  {
    key: 'ai',
    label: 'AI / ChatGPT',
    category: 'cloud_ai',
    bgGradient: 'linear-gradient(135deg, #6366F1 0%, #06B6D4 100%)',
    text: '#FFFFFF',
    renderSymbol: (iconClass) => (
      <Sparkles className={iconClass} strokeWidth={2.2} />
    ),
    keywords: ['chatgpt', 'openai', 'gemini', 'claude', 'perplexity', 'ai'],
  },

  // Internet & Umum
  {
    key: 'wifi',
    label: 'Wi-Fi / Internet',
    category: 'internet_general',
    bg: '#0EA5E9',
    text: '#FFFFFF',
    renderSymbol: (iconClass) => <Wifi className={iconClass} strokeWidth={2.3} />,
    keywords: [
      'wifi',
      'wi-fi',
      'indihome',
      'biznet',
      'firstmedia',
      'myrepublic',
      'iconnet',
      'internet',
      'orbit',
      'starlink',
    ],
  },
  {
    key: 'gaming',
    label: 'Gaming',
    category: 'internet_general',
    bg: '#8B5CF6',
    text: '#FFFFFF',
    renderSymbol: (iconClass) => (
      <Gamepad2 className={iconClass} strokeWidth={2.2} />
    ),
    keywords: ['game', 'gaming', 'xbox', 'ps plus', 'playstation', 'nintendo', 'steam'],
  },
  {
    key: 'utility',
    label: 'Listrik / Air',
    category: 'internet_general',
    bg: '#F59E0B',
    text: '#FFFFFF',
    renderSymbol: (iconClass) => <Zap className={iconClass} strokeWidth={2.2} />,
    keywords: ['listrik', 'pln', 'air', 'pdam', 'ipl', 'sampah', 'keamanan'],
  },
  {
    key: 'subscription',
    label: 'Umum',
    category: 'internet_general',
    bg: '#10B981',
    text: '#FFFFFF',
    renderSymbol: (iconClass) => <Tv className={iconClass} strokeWidth={2.2} />,
    keywords: ['langganan', 'subscription', 'patungan'],
  },
]

const PRESET_MAP = new Map(SUBSCRIPTION_ICON_PRESETS.map((p) => [p.key, p]))

export function detectSubscriptionIcon(serviceName = '') {
  const lower = String(serviceName || '').toLowerCase().trim()
  if (!lower) return 'subscription'
  for (const preset of SUBSCRIPTION_ICON_PRESETS) {
    if (preset.key === 'subscription') continue
    if (preset.keywords?.some((kw) => lower.includes(kw))) {
      return preset.key
    }
  }
  return 'subscription'
}

export function resolveSubscriptionIconKey(icon, serviceName = '') {
  if (icon && icon !== 'subscription' && PRESET_MAP.has(icon)) {
    return icon
  }
  if (serviceName) {
    const detected = detectSubscriptionIcon(serviceName)
    if (detected !== 'subscription') return detected
  }
  return PRESET_MAP.has(icon) ? icon : 'subscription'
}

const SIZE_CLASSES = {
  sm: { box: 'h-7 w-7 rounded-lg', icon: 'h-3.5 w-3.5', font: 'text-[8px]' },
  md: { box: 'h-9 w-9 rounded-xl', icon: 'h-4 w-4', font: 'text-[10px]' },
  lg: { box: 'h-11 w-11 rounded-xl', icon: 'h-5 w-5', font: 'text-[11px]' },
}

export default function SubscriptionIcon({
  icon,
  name = '',
  size = 'md',
  className = '',
}) {
  const resolvedKey = resolveSubscriptionIconKey(icon, name)
  const preset = PRESET_MAP.get(resolvedKey) || PRESET_MAP.get('subscription')
  const dims = SIZE_CLASSES[size] || SIZE_CLASSES.md

  const style = preset.bgGradient
    ? { backgroundImage: preset.bgGradient, color: preset.text }
    : { backgroundColor: preset.bg, color: preset.text }

  return (
    <span
      title={preset.label}
      style={style}
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden font-extrabold tracking-tight shadow-2xs ring-1 ring-black/10 select-none dark:ring-white/15 ${dims.box} ${className}`}
    >
      {preset.renderSymbol ? (
        preset.renderSymbol(dims.icon)
      ) : (
        <span className={`leading-none ${preset.badgeWeight || dims.font}`}>
          {preset.badge}
        </span>
      )}
    </span>
  )
}
