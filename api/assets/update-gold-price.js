import { createClient } from '@supabase/supabase-js'

const TROY_OUNCE_TO_GRAMS = 31.1034768
const DINAR_GRAMS_PER_COIN = 4.25

const DINAR_MULTIPLIERS = {
  '1/16': 1 / 16,
  '1/8': 1 / 8,
  '1/4': 1 / 4,
  '1/2': 1 / 2,
  '1': 1,
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '10': 10,
  '20': 20,
}

async function fetchJsonWithTimeout(url, timeoutMs = 6000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.json()
  } finally {
    clearTimeout(timer)
  }
}

async function fetchTextWithTimeout(url, timeoutMs = 7000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8',
      },
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.text()
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchLatestGoldPrices() {
  let antamSell = null
  let antamBuyback = null
  let globalSpot = null
  let actualSource = 'antam'

  // 1. Sumber utama: harga Antam publik Indonesia
  try {
    const antamData = await fetchJsonWithTimeout(
      'https://logam-mulia-api.vercel.app/prices/antam',
      6000,
    )
    const row = Array.isArray(antamData?.data)
      ? antamData.data[0]
      : antamData?.data || antamData
    const sellVal = Number(row?.sell || row?.harga_jual || 0)
    const buybackVal = Number(row?.buyback || row?.harga_buyback || 0)
    if (sellVal > 100000) antamSell = Math.round(sellVal)
    if (buybackVal > 100000) antamBuyback = Math.round(buybackVal)
  } catch {
    // Fallback akan ditangani di bawah
  }

  // 2. Harga emas global (XAU/USD * USD/IDR / 31.1034768) — juga sebagai fallback anti-gagal
  try {
    const [xauData, fxData] = await Promise.all([
      fetchJsonWithTimeout('https://api.gold-api.com/price/XAU', 6000),
      fetchJsonWithTimeout('https://open.er-api.com/v6/latest/USD', 6000),
    ])
    const xauUsd = Number(xauData?.price || 0)
    const usdIdr = Number(fxData?.rates?.IDR || 0)
    if (xauUsd > 0 && usdIdr > 0) {
      globalSpot = Math.round((xauUsd * usdIdr) / TROY_OUNCE_TO_GRAMS)
    }
  } catch {
    // Abaikan jika sudah dapat dari Antam
  }

  if (!antamBuyback && globalSpot) {
    antamBuyback = globalSpot
    actualSource = 'global_spot_fallback'
  }
  if (!antamSell && globalSpot) {
    antamSell = Math.round(globalSpot * 1.07)
    if (actualSource === 'antam') actualSource = 'global_spot_fallback'
  }
  if (!globalSpot && antamBuyback) {
    globalSpot = antamBuyback
  }

  if (!antamBuyback && !antamSell && !globalSpot) {
    throw new Error(
      'Gagal mengambil harga emas terbaru dari sumber Antam maupun global.',
    )
  }

  return {
    antam_buyback: antamBuyback || globalSpot,
    antam_sell: antamSell || antamBuyback || globalSpot,
    global_spot: globalSpot || antamBuyback,
    actualSource,
    fetchedAt: new Date().toISOString(),
  }
}

function parseRupiahNumbersFromHtml(snippet) {
  const matches = snippet.match(/Rp\.?\s*[\d.,]+/gi) || []
  return matches
    .map((m) => Number(m.replace(/[^\d]/g, '')))
    .filter((n) => n >= 100000)
}

export async function fetchDinarKrPrices(fallbackGoldPerGram) {
  const parsedMap = {}
  let parsedCount = 0

  try {
    const html = await fetchTextWithTimeout('https://dinarkr.com/harga', 7000)
    const rowRegex = /<tr[\s\S]*?<\/tr>/gi
    const rows = html.match(rowRegex) || []

    for (const row of rows) {
      const plain = row
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim()

      // Cari pecahan koin DinarKR, misal "1/16 Dinar", "1/2 Dinar", "1 Dinar", "20 Dinar"
      const denomMatch = plain.match(
        /\b(1\/16|1\/8|1\/4|1\/2|20|10|8|7|6|5|4|3|2|1)\s*dinar\b/i,
      )
      if (!denomMatch) continue
      const denomKey = denomMatch[1]
      if (!DINAR_MULTIPLIERS[denomKey] || parsedMap[denomKey]) continue

      const nums = parseRupiahNumbersFromHtml(plain)
      if (nums.length >= 2) {
        // Umumnya kolom pertama Harga Beli (lebih tinggi), kolom kedua Buyback (lebih rendah)
        const high = Math.max(nums[0], nums[1])
        const low = Math.min(nums[0], nums[1])
        parsedMap[denomKey] = { sell: high, buyback: low }
        parsedCount += 1
      } else if (nums.length === 1) {
        parsedMap[denomKey] = {
          sell: nums[0],
          buyback: Math.round(nums[0] * 0.93),
        }
        parsedCount += 1
      }
    }
  } catch {
    // Fallback otomatis di bawah
  }

  const denominations = {}
  const baseGold = Number(fallbackGoldPerGram) || 1500000
  for (const [denomKey, mult] of Object.entries(DINAR_MULTIPLIERS)) {
    if (parsedMap[denomKey]) {
      denominations[denomKey] = parsedMap[denomKey]
    } else {
      const estBuyback = Math.round(mult * DINAR_GRAMS_PER_COIN * baseGold)
      denominations[denomKey] = {
        buyback: estBuyback,
        sell: Math.round(estBuyback * 1.07),
      }
    }
  }

  return {
    denominations,
    source: parsedCount >= 3 ? 'dinarkr_official' : 'gold_fallback',
    parsedCount,
  }
}

export async function runAutoUpdateGoldAssets(
  supabase,
  { userId = null } = {},
) {
  const prices = await fetchLatestGoldPrices()
  const dinarData = await fetchDinarKrPrices(prices.antam_buyback)

  let query = supabase
    .from('assets')
    .select(
      'id, category, weight_grams, dinar_denomination, coin_quantity, price_source',
    )
    .eq('auto_update_price', true)

  if (userId) {
    query = query.eq('user_id', userId)
  }

  const { data: trackedAssets, error: fetchErr } = await query
  if (fetchErr) throw fetchErr

  const nowIso = new Date().toISOString()
  let updatedCount = 0

  for (const asset of trackedAssets || []) {
    const isDinar =
      asset.category === 'DinarKR' || Boolean(asset.dinar_denomination)

    if (isDinar) {
      const denom = asset.dinar_denomination || '1'
      const entry = dinarData.denominations[denom] || dinarData.denominations['1']
      const unitPrice =
        asset.price_source === 'dinarkr_sell' ? entry.sell : entry.buyback
      const qty = Math.max(0, Number(asset.coin_quantity) || 1)
      const newValue = Math.round(unitPrice * qty)

      const { error: updErr } = await supabase
        .from('assets')
        .update({
          current_value: newValue,
          last_unit_price: unitPrice,
          last_price_per_gram: unitPrice,
          price_updated_at: nowIso,
        })
        .eq('id', asset.id)

      if (!updErr) updatedCount += 1
      continue
    }

    const grams = Number(asset.weight_grams) || 0
    if (grams <= 0) continue

    const sourceKey =
      asset.price_source === 'antam_sell'
        ? 'antam_sell'
        : asset.price_source === 'global_spot'
          ? 'global_spot'
          : 'antam_buyback'

    const pricePerGram = prices[sourceKey] || prices.antam_buyback
    const newValue = Math.round(grams * pricePerGram)

    const { error: updErr } = await supabase
      .from('assets')
      .update({
        current_value: newValue,
        last_price_per_gram: pricePerGram,
        price_updated_at: nowIso,
      })
      .eq('id', asset.id)

    if (!updErr) {
      updatedCount += 1
    }
  }

  return {
    updatedCount,
    prices: {
      antam_buyback: prices.antam_buyback,
      antam_sell: prices.antam_sell,
      global_spot: prices.global_spot,
    },
    dinarPrices: dinarData.denominations,
    dinarSource: dinarData.source,
    actualSource: prices.actualSource,
    updatedAt: nowIso,
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res
      .status(405)
      .json({ error: 'Metode tidak diizinkan. Gunakan POST.' })
  }

  const supabaseUrl =
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!supabaseUrl || !serviceRoleKey) {
    return res.status(500).json({
      error: 'SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY belum diatur.',
    })
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  })

  try {
    const body =
      typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}
    const authHeader = req.headers.authorization || ''
    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : ''
    const cronSecret = process.env.CRON_SECRET || ''

    let targetUserId = null
    if (cronSecret && token === cronSecret) {
      targetUserId = typeof body.userId === 'string' ? body.userId : null
    } else if (token) {
      const { data: userData, error: authErr } =
        await supabase.auth.getUser(token)
      if (authErr || !userData?.user?.id) {
        return res.status(401).json({ error: 'Sesi tidak valid / Unauthorized.' })
      }
      targetUserId = userData.user.id
    } else {
      return res.status(401).json({ error: 'Unauthorized.' })
    }

    if (body.previewOnly) {
      const prices = await fetchLatestGoldPrices()
      const dinarData = await fetchDinarKrPrices(prices.antam_buyback)
      return res.status(200).json({
        ok: true,
        prices: {
          antam_buyback: prices.antam_buyback,
          antam_sell: prices.antam_sell,
          global_spot: prices.global_spot,
        },
        dinarPrices: dinarData.denominations,
        dinarSource: dinarData.source,
        actualSource: prices.actualSource,
        updatedAt: prices.fetchedAt,
      })
    }

    const result = await runAutoUpdateGoldAssets(supabase, {
      userId: targetUserId,
    })

    return res.status(200).json({
      ok: true,
      ...result,
    })
  } catch (err) {
    return res.status(500).json({
      error: err?.message || 'Gagal memperbarui harga emas & DinarKR.',
    })
  }
}
