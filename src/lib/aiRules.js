export const AI_RULES_STORAGE_KEY = 'mlm_ai_rules_v1'
const LEGACY_ALIAS_KEY = 'mlm_ai_aliases_v1'

export const DEFAULT_AI_RULES = {
  stripWords:
    'beli, membeli, bayar, jajan, keluar, buat beli, membelikan, belikan, dititipi, titipan',
  reimburseKeywords:
    'membelikan, belikan, dititipi, titipan, talangin, nalangin, reimburse, nanti diganti, pakai uangku dulu',
  aliases: '',
  extraInstructions: '',
}

export function loadAiRules() {
  if (typeof window === 'undefined') return { ...DEFAULT_AI_RULES }
  try {
    const raw = window.localStorage.getItem(AI_RULES_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      return {
        stripWords:
          typeof parsed.stripWords === 'string'
            ? parsed.stripWords
            : DEFAULT_AI_RULES.stripWords,
        reimburseKeywords:
          typeof parsed.reimburseKeywords === 'string'
            ? parsed.reimburseKeywords
            : DEFAULT_AI_RULES.reimburseKeywords,
        aliases:
          typeof parsed.aliases === 'string' ? parsed.aliases : '',
        extraInstructions:
          typeof parsed.extraInstructions === 'string'
            ? parsed.extraInstructions
            : '',
      }
    }
    const legacyAliases = window.localStorage.getItem(LEGACY_ALIAS_KEY) || ''
    return {
      ...DEFAULT_AI_RULES,
      aliases: legacyAliases,
    }
  } catch {
    return { ...DEFAULT_AI_RULES }
  }
}

export function saveAiRules(rules) {
  if (typeof window === 'undefined') return
  const normalized = {
    stripWords: String(rules?.stripWords ?? DEFAULT_AI_RULES.stripWords),
    reimburseKeywords: String(
      rules?.reimburseKeywords ?? DEFAULT_AI_RULES.reimburseKeywords,
    ),
    aliases: String(rules?.aliases ?? ''),
    extraInstructions: String(rules?.extraInstructions ?? ''),
  }
  try {
    window.localStorage.setItem(
      AI_RULES_STORAGE_KEY,
      JSON.stringify(normalized),
    )
    window.localStorage.setItem(LEGACY_ALIAS_KEY, normalized.aliases)
  } catch {
    // ignore quota errors
  }
}

export function resetAiRules() {
  const defaults = { ...DEFAULT_AI_RULES }
  saveAiRules(defaults)
  return defaults
}

export function parseCommaList(str) {
  return String(str || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}
