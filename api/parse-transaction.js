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
    const { text, categories = [], wallets = [] } = body

    if (!text || typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({ error: 'Teks transaksi tidak boleh kosong.' })
    }

    const catText =
      Array.isArray(categories) && categories.length > 0
        ? categories.join(', ')
        : 'Makan & Minum, Bensin & Transport, Servis Kendaraan, Belanja, Lainnya, Gaji/Utama, Tambahan/Bonus'
    const walletText =
      Array.isArray(wallets) && wallets.length > 0
        ? wallets.join(', ')
        : 'Cash, Rekening Bank, E-Wallet'

    const todayStr = new Date().toISOString().slice(0, 10)

    const prompt = `Kamu adalah asisten pencatat keuangan pribadi berbahasa Indonesia.
Ekstrak semua transaksi dari kalimat pengguna berikut menjadi JSON array valid.
Tanggal hari ini: ${todayStr}.

Kalimat pengguna: "${text.trim()}"
Daftar kategori tersedia: [${catText}]
Daftar dompet tersedia: [${walletText}]

Kembalikan HANYA JSON array valid dengan struktur setiap elemen:
[
  {
    "type": "expense" atau "income",
    "amount": number (angka murni dalam Rupiah, misal "18rb" -> 18000, "2.5jt" -> 2500000),
    "category": string (pilih yang paling cocok dari daftar kategori, atau "Lainnya"),
    "wallet": string atau null (pilih yang paling cocok dari daftar dompet jika disebut di kalimat, atau null jika tidak disebut),
    "notes": string (deskripsi singkat transaksi, misal "Ngopi", "Isi bensin"),
    "date": string atau null (format YYYY-MM-DD jika pengguna menyebut tanggal/kemarin/hari tertentu, atau null jika tidak disebut)
  }
]

Aturan:
- Jika kalimat berisi lebih dari 1 transaksi (misal: "Ngopi 18rb dan bensin 30rb pakai Cash"), pisahkan menjadi beberapa objek di dalam array.
- Jika dompet disebut di akhir kalimat untuk semua transaksi, terapkan ke semuanya.
- Pastikan amount selalu number > 0.`

    const geminiModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent?key=${encodeURIComponent(apiKey)}`

    const geminiResponse = await fetch(endpoint, {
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

    const geminiData = await geminiResponse.json()

    if (!geminiResponse.ok) {
      const apiMsg =
        geminiData?.error?.message ||
        `Gemini API mengembalikan status ${geminiResponse.status}`
      return res.status(502).json({
        error: `Gagal memproses teks dengan AI: ${apiMsg}`,
      })
    }

    const rawText =
      geminiData?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || '')
        .join('')
        .trim() || ''

    if (!rawText) {
      return res.status(422).json({
        error: 'AI tidak mengembalikan hasil. Coba perjelas kalimat transaksi Anda.',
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

    const rawList = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.transactions)
        ? parsed.transactions
        : []

    const transactions = rawList
      .map((item) => {
        const amount = Math.round(Number(item?.amount) || 0)
        const type = item?.type === 'income' ? 'income' : 'expense'
        const date =
          typeof item?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.date)
            ? item.date
            : null
        return {
          type,
          amount,
          category:
            typeof item?.category === 'string' && item.category.trim()
              ? item.category.trim()
              : 'Lainnya',
          wallet:
            typeof item?.wallet === 'string' && item.wallet.trim()
              ? item.wallet.trim()
              : null,
          notes:
            typeof item?.notes === 'string' ? item.notes.trim() : text.trim(),
          date,
        }
      })
      .filter((t) => t.amount > 0)

    if (transactions.length === 0) {
      return res.status(422).json({
        error:
          'Tidak ada nominal transaksi yang terdeteksi. Contoh: "Ngopi 18rb dan bensin 30rb pakai Cash".',
      })
    }

    return res.status(200).json({ transactions })
  } catch (err) {
    return res.status(500).json({
      error: err?.message || 'Terjadi kesalahan internal saat memproses AI Magic Input.',
    })
  }
}
