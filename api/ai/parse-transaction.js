export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res
      .status(405)
      .json({ error: 'Metode tidak diizinkan. Gunakan POST.' })
  }

  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) {
    return res.status(500).json({
      error:
        'GEMINI_API_KEY belum dikonfigurasi di Environment Variables Vercel.',
    })
  }

  try {
    const body =
      typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {}
    const {
      text = '',
      wallets = [],
      categories = [],
      today = new Date().toISOString().slice(0, 10),
    } = body

    if (!text || typeof text !== 'string' || !text.trim()) {
      return res
        .status(400)
        .json({ error: 'Teks transaksi tidak boleh kosong.' })
    }

    const walletContext = Array.isArray(wallets)
      ? wallets.map((w) => ({ id: w.id, name: w.name }))
      : []
    const categoryContext = Array.isArray(categories)
      ? categories.map((c) => ({ id: c.id, name: c.name, type: c.type }))
      : []

    const prompt = `Kamu adalah asisten pencatat keuangan bahasa Indonesia.
Tanggal hari ini: ${today}.
Daftar dompet user: ${JSON.stringify(walletContext)}
Daftar kategori user: ${JSON.stringify(categoryContext)}

Analisis kalimat transaksi berikut:
"${text.trim()}"

Kembalikan HANYA objek JSON valid dengan format persis:
{
  "type": "expense" | "income" | "transfer",
  "amount": number (angka murni dalam Rupiah, misal "25rb" -> 25000, "3jt" -> 3000000, "1.5jt" -> 1500000),
  "description": string (keterangan singkat dan rapi),
  "category_id": string atau null (pilih ID kategori yang paling cocok dari daftar kategori user sesuai tipe; null jika transfer),
  "wallet_id": string atau null (pilih ID dompet asal/utama yang paling cocok dari daftar dompet user, atau dompet pertama jika tidak disebut),
  "target_wallet_id": string atau null (khusus type "transfer": ID dompet tujuan yang paling cocok; null jika bukan transfer),
  "date": string (format YYYY-MM-DD, default "${today}" jika tidak disebut; jika "kemarin" kurangi 1 hari dari ${today})
}`

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`

    const geminiRes = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.1,
        },
      }),
    })

    const geminiData = await geminiRes.json().catch(() => ({}))
    if (!geminiRes.ok) {
      const apiMsg =
        geminiData?.error?.message ||
        `Gemini API mengembalikan status ${geminiRes.status}`
      return res.status(502).json({
        error: `Gagal memproses kalimat dengan AI: ${apiMsg}`,
      })
    }

    const rawText =
      geminiData?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || '')
        .join('')
        .trim() || ''

    if (!rawText) {
      return res.status(422).json({
        error: 'AI tidak dapat memahami kalimat transaksi tersebut.',
      })
    }

    let parsed
    try {
      const cleaned = rawText
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim()
      parsed = JSON.parse(cleaned)
    } catch {
      return res.status(422).json({
        error: 'Format hasil AI tidak valid. Coba ulangi dengan kalimat lebih jelas.',
      })
    }

    const validTypes = ['expense', 'income', 'transfer']
    const type = validTypes.includes(parsed.type) ? parsed.type : 'expense'
    const amount = Math.max(0, Math.round(Number(parsed.amount) || 0))
    const validDate =
      typeof parsed.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date)
        ? parsed.date
        : today

    return res.status(200).json({
      type,
      amount,
      description:
        typeof parsed.description === 'string' && parsed.description.trim()
          ? parsed.description.trim()
          : text.trim(),
      category_id: type === 'transfer' ? null : parsed.category_id || null,
      wallet_id: parsed.wallet_id || walletContext[0]?.id || null,
      target_wallet_id:
        type === 'transfer' ? parsed.target_wallet_id || null : null,
      date: validDate,
    })
  } catch (err) {
    return res.status(500).json({
      error: err?.message || 'Terjadi kesalahan internal saat parsing transaksi.',
    })
  }
}
