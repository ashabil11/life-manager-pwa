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
    const { imageBase64, mimeType = 'image/jpeg' } = body

    if (!imageBase64 || typeof imageBase64 !== 'string') {
      return res
        .status(400)
        .json({ error: 'Data gambar (imageBase64) wajib dikirim.' })
    }

    const cleanBase64 = imageBase64.includes(',')
      ? imageBase64.split(',')[1]
      : imageBase64

    const prompt = `Kamu adalah sistem OCR struk/nota belanja Indonesia yang sangat akurat. Baca gambar nota/struk ini dan kembalikan HANYA objek JSON valid dengan format persis berikut:
{
  "merchant": string (nama toko/warung/supermarket/restoran, contoh: "Indomaret", "Alfamart", "SPBU Pertamina"),
  "date": string atau null (tanggal transaksi format YYYY-MM-DD jika terlihat di struk, atau null jika tidak terbaca),
  "total": number (total akhir yang dibayar dalam Rupiah sebagai angka murni tanpa titik/koma),
  "items": [
    {
      "name": string (nama barang/item atau "Diskon" / "Voucher" / "Pajak" / "Ongkir"),
      "qty": number (jumlah unit, default 1),
      "price": number (subtotal baris item dalam Rupiah; WAJIB bernilai NEGATIF untuk diskon/voucher/potongan harga agar penjumlahan semua items cocok dengan total akhir)
    }
  ]
}

Aturan penting:
- Fokus pada TOTAL AKHIR / GRAND TOTAL (bukan uang tunai yang diberikan dan bukan kembalian).
- Jika ada diskon, voucher, atau potongan harga pada struk, masukkan sebagai item tersendiri dengan "price" bernilai NEGATIF (misal -6000).
- Jika gambar buram atau bukan struk belanja, set "total": 0 dan "items": [].`

    const geminiModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent?key=${encodeURIComponent(apiKey)}`

    const geminiRes = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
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

    const geminiData = await geminiRes.json().catch(() => ({}))
    if (!geminiRes.ok) {
      const apiMsg =
        geminiData?.error?.message ||
        `Gemini API mengembalikan status ${geminiRes.status}`
      return res.status(502).json({
        error: `Gagal membaca nota dengan AI: ${apiMsg}`,
      })
    }

    const rawText =
      geminiData?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || '')
        .join('')
        .trim() || ''

    if (!rawText) {
      return res.status(422).json({
        error:
          'Foto nota tidak terbaca oleh AI. Pastikan foto terang, fokus, dan tidak terpotong.',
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
        error: 'Format hasil AI tidak valid. Silakan coba foto ulang nota.',
      })
    }

    const total = Math.round(Number(parsed.total) || 0)
    const validDate =
      typeof parsed.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date)
        ? parsed.date
        : null
    const items = Array.isArray(parsed.items)
      ? parsed.items
          .map((it) => ({
            name: typeof it?.name === 'string' ? it.name.trim() : '',
            qty: Math.max(1, Math.round(Number(it?.qty) || 1)),
            price: Math.round(Number(it?.price ?? it?.amount) || 0),
          }))
          .filter((it) => it.name && it.price !== 0)
      : []

    return res.status(200).json({
      merchant:
        typeof parsed.merchant === 'string' ? parsed.merchant.trim() : '',
      date: validDate,
      total,
      items,
    })
  } catch (err) {
    return res.status(500).json({
      error: err?.message || 'Terjadi kesalahan internal saat memindai nota.',
    })
  }
}
