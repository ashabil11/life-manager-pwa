import { createClient } from '@supabase/supabase-js'

const TROY_OUNCE_TO_GRAMS = 31.1034768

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

export async function runAutoUpdateGoldAssets(supabase, { userId = null } = {}) {
  const prices = await fetchLatestGoldPrices()

  let query = supabase
    .from('assets')
    .select('id, weight_grams, price_source')
    .eq('auto_update_price', true)
    .gt('weight_grams', 0)

  if (userId) {
    query = query.eq('user_id', userId)
  }

  const { data: goldAssets, error: fetchErr } = await query
  if (fetchErr) throw fetchErr

  const nowIso = new Date().toISOString()
  let updatedCount = 0

  for (const asset of goldAssets || []) {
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
      return res.status(200).json({
        ok: true,
        prices: {
          antam_buyback: prices.antam_buyback,
          antam_sell: prices.antam_sell,
          global_spot: prices.global_spot,
        },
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
      error: err?.message || 'Gagal memperbarui harga emas.',
    })
  }
}
