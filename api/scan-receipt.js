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
    const { imageBase64, mimeType = 'image/jpeg', categories = [] } = body

    if (!imageBase64 || typeof imageBase64 !== 'string') {
      return res
        .status(400)
        .json({ error: 'Data gambar (imageBase64) wajib dikirim.' })
    }

    const cleanBase64 = imageBase64.includes(',')
      ? imageBase64.split(',')[1]
      : imageBase64

    const categoryList =
      Array.isArray(categories) && categories.length > 0
        ? categories.join(', ')
        : 'Makan & Minum, Bensin & Transport, Servis Kendaraan, Belanja, Lainnya'

    const prompt = `Kamu adalah asisten pencatat keuangan Indonesia. Baca foto struk/nota belanja ini secara akurat dan kembalikan HANYA objek JSON valid dengan format persis berikut:
{
  "amount": number (total akhir yang dibayar dalam Rupiah sebagai angka murni tanpa titik/koma/simbol Rp, contoh: 45500),
  "merchant": string (nama toko/warung/SPBU/restoran/merchant, atau "" jika tidak terlihat),
  "category": string (pilih SATU yang paling cocok dari daftar berikut: [${categoryList}], atau "Lainnya" jika tidak ada yang cocok),
  "date": string atau null (tanggal transaksi format YYYY-MM-DD jika terlihat jelas di struk, atau null jika tidak terlihat),
  "notes": string (ringkasan singkat nama toko + item utama yang dibeli, contoh: "Indomaret - Air mineral, roti")
}

Aturan penting:
- Fokus pada TOTAL AKHIR / GRAND TOTAL / TOTAL BAYAR (bukan subtotal sebelum diskon/pajak dan bukan uang kembalian).
- Pastikan "amount" berupa angka (number), bukan string.
- Jika gambar bukan struk atau angka total tidak terbaca sama sekali, set "amount": 0.`

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`

    const geminiResponse = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: mimeType || 'image/jpeg',
                  data: cleanBase64,
                },
              },
            ],
          },
        ],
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
        error: `Gagal memproses struk dengan AI: ${apiMsg}`,
      })
    }

    const rawText =
      geminiData?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || '')
        .join('')
        .trim() || ''

    if (!rawText) {
      return res.status(422).json({
        error: 'AI tidak dapat membaca isi struk. Pastikan foto cukup terang dan jelas.',
      })
    }

    let parsed
    try {
      const cleanedJson = rawText
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim()
      parsed = JSON.parse(cleanedJson)
    } catch {
      return res.status(422).json({
        error: 'Format respons AI tidak valid. Silakan coba foto ulang struk.',
      })
    }

    const numericAmount = Math.round(Number(parsed.amount) || 0)
    const validDate =
      typeof parsed.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date)
        ? parsed.date
        : null

    return res.status(200).json({
      amount: numericAmount,
      merchant: typeof parsed.merchant === 'string' ? parsed.merchant.trim() : '',
      category:
        typeof parsed.category === 'string' && parsed.category.trim()
          ? parsed.category.trim()
          : 'Lainnya',
      date: validDate,
      notes: typeof parsed.notes === 'string' ? parsed.notes.trim() : '',
    })
  } catch (err) {
    return res.status(500).json({
      error: err?.message || 'Terjadi kesalahan internal saat memindai struk.',
    })
  }
}
