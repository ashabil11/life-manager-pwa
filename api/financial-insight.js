export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Metode tidak diizinkan. Gunakan POST.' })
  }

  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) {
    return res.status(500).json({
      error:
        'GEMINI_API_KEY belum dikonfigurasi di Environment Variables server.',
    })
  }

  try {
    const body =
      typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {}
    const {
      monthLabel = 'Bulan Ini',
      prevMonthLabel = 'Bulan Lalu',
      currentSummary = {},
      prevSummary = {},
    } = body

    const prompt = `Kamu adalah konsultan keuangan pribadi yang ramah, santai, dan praktis (berbahasa Indonesia).
Analisis data ringkasan keuangan bulanan berikut (angka dalam Rupiah):

Periode Aktif (${monthLabel}):
- Total Pemasukan: ${currentSummary.totalIncome || 0}
- Total Pengeluaran: ${currentSummary.totalExpense || 0}
- Pengeluaran per Kategori: ${JSON.stringify(currentSummary.byCategory || {})}

Periode Sebelumnya (${prevMonthLabel}):
- Total Pemasukan: ${prevSummary.totalIncome || 0}
- Total Pengeluaran: ${prevSummary.totalExpense || 0}
- Pengeluaran per Kategori: ${JSON.stringify(prevSummary.byCategory || {})}

Kembalikan HANYA objek JSON valid dengan format persis:
{
  "highlights": [
    "poin sorotan 1 (kategori pengeluaran terbesar atau pola mencolok)",
    "poin sorotan 2 (perbandingan total pengeluaran atau kategori yang naik/turun vs bulan lalu)",
    "poin sorotan 3 (kondisi arus kas / rasio tabungan bulan ini)"
  ],
  "tips": [
    "saran penghematan praktis 1 yang spesifik berdasarkan data di atas",
    "saran penghematan praktis 2 yang bisa langsung diterapkan bulan depan"
  ]
}

Aturan:
- Gunakan bahasa Indonesia santai, jelas, dan langsung ke inti (maksimal 1-2 kalimat per poin).
- Sebutkan angka Rupiah secara ringkas (misal Rp450.000) bila relevan.
- Jika data bulan lalu kosong/0, tetap berikan evaluasi yang membantu untuk bulan aktif.`

    const geminiModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent?key=${encodeURIComponent(apiKey)}`

    const geminiResponse = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.4,
        },
      }),
    })

    const geminiData = await geminiResponse.json()

    if (!geminiResponse.ok) {
      const apiMsg =
        geminiData?.error?.message ||
        `Gemini API mengembalikan status ${geminiResponse.status}`
      return res.status(502).json({
        error: `Gagal membuat analisis AI: ${apiMsg}`,
      })
    }

    const rawText =
      geminiData?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || '')
        .join('')
        .trim() || ''

    if (!rawText) {
      return res.status(422).json({
        error: 'AI tidak mengembalikan hasil analisis. Silakan coba lagi.',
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
        error: 'Format respons AI tidak valid. Silakan coba lagi.',
      })
    }

    const highlights = Array.isArray(parsed?.highlights)
      ? parsed.highlights.filter((s) => typeof s === 'string' && s.trim()).slice(0, 3)
      : []
    const tips = Array.isArray(parsed?.tips)
      ? parsed.tips.filter((s) => typeof s === 'string' && s.trim()).slice(0, 2)
      : []

    return res.status(200).json({ highlights, tips })
  } catch (err) {
    return res.status(500).json({
      error: err?.message || 'Terjadi kesalahan internal saat membuat analisis AI.',
    })
  }
}
