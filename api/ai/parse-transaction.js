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
      audioBase64 = '',
      audioMimeType = 'audio/webm',
      wallets = [],
      categories = [],
      aliases = '',
      today = new Date().toISOString().slice(0, 10),
    } = body

    const hasText = typeof text === 'string' && text.trim().length > 0
    const hasAudio =
      typeof audioBase64 === 'string' && audioBase64.trim().length > 0

    if (!hasText && !hasAudio) {
      return res.status(400).json({
        error: 'Teks atau rekaman audio tidak boleh kosong.',
      })
    }

    const walletContext = Array.isArray(wallets)
      ? wallets.map((w) => ({ id: w.id, name: w.name }))
      : []
    const categoryContext = Array.isArray(categories)
      ? categories.map((c) => ({ id: c.id, name: c.name, type: c.type }))
      : []

    const aliasText = Array.isArray(aliases)
      ? aliases.filter(Boolean).join('\n')
      : typeof aliases === 'string'
        ? aliases.trim()
        : ''

    const prompt = `Kamu adalah asisten pribadi cerdas bahasa Indonesia untuk aplikasi "My Life Manager".
Tanggal hari ini: ${today}.
Daftar dompet user: ${JSON.stringify(walletContext)}
Daftar kategori user: ${JSON.stringify(categoryContext)}
${aliasText ? `\nKamus Alias & Kebiasaan Pribadi User (WAJIB DIPRIORITASKAN saat mencocokkan dompet/kategori):\n${aliasText}\n` : ''}
Aturan Pemahaman Slang & Bahasa Daerah (Few-Shot):
- "seceng" = 1000, "goceng" = 5000, "ceban" = 10000, "noban" = 20000, "selawe" = 25000, "gocap" / "seket" = 50000, "cepek" = 100000 (dalam konteks harga belanja/bayar)
- "ewu" / "sewu" / "rb" / "k" = ribu (contoh: "25 ewu" = 25000, "15k" = 15000, "selawe ewu" = 25000)
- "setengah juta" / "stgh jt" = 500000, "1.5jt" / "sejuta setengah" = 1500000
- "kemarin" = kurangi 1 hari dari ${today}; "besok" = tambah 1 hari dari ${today}; "lusa" = tambah 2 hari dari ${today}.

Tugas:
1. Dengarkan audio (jika ada) dan/atau baca teks input user.
2. Buat "transcript" singkat yang jelas dari apa yang dikatakan/diketik user.
3. Pecah input menjadi array "items" (bisa 1 item atau LEBIH jika user menyebut beberapa hal sekaligus, misalnya beli makan + bayar parkir + catat utang + buat agenda).
4. Setiap item wajib memiliki "intent":
   - "transaction": pengeluaran ("expense"), pemasukan ("income"), atau pindah saldo ("transfer").
   - "debt": catatan utang ("payable" = saya berutang ke orang lain) atau piutang ("receivable" = orang lain berutang ke saya / saya nalangin).
   - "agenda": pengingat jadwal, rapat, janji, atau to-do di tanggal/jam tertentu.

${hasText ? `Input teks user:\n"${text.trim()}"` : 'Input berupa rekaman suara terlampir.'}

Kembalikan HANYA objek JSON valid dengan format persis:
{
  "transcript": string,
  "items": [
    {
      "intent": "transaction" | "debt" | "agenda",
      "type": "expense" | "income" | "transfer",
      "amount": number,
      "description": string,
      "category_id": string | null,
      "wallet_id": string | null,
      "target_wallet_id": string | null,
      "date": "YYYY-MM-DD",
      "person_name": string | null,
      "direction": "receivable" | "payable" | null,
      "due_date": "YYYY-MM-DD" | null,
      "title": string | null,
      "time": "HH:MM" | null,
      "notes": string | null
    }
  ]
}

Catatan field per intent:
- Jika intent "transaction": isi type, amount, description, category_id (null jika transfer), wallet_id (dompet pertama jika tidak disebut), target_wallet_id (hanya jika transfer), date.
- Jika intent "debt": isi person_name, direction ("receivable" untuk piutang/orang berutang, "payable" untuk utang/saya berutang), amount, description, due_date (YYYY-MM-DD atau null).
- Jika intent "agenda": isi title, date (YYYY-MM-DD, default "${today}"), time ("HH:MM" 24 jam atau null), notes.`

    const parts = [{ text: prompt }]
    if (hasAudio) {
      const cleanBase64 = audioBase64.includes(',')
        ? audioBase64.split(',').pop().trim()
        : audioBase64.trim()
      parts.push({
        inlineData: {
          mimeType: audioMimeType || 'audio/webm',
          data: cleanBase64,
        },
      })
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`

    const geminiRes = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts }],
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
        error: `Gagal memproses input dengan AI: ${apiMsg}`,
      })
    }

    const rawText =
      geminiData?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || '')
        .join('')
        .trim() || ''

    if (!rawText) {
      return res.status(422).json({
        error: 'AI tidak dapat memahami input tersebut.',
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
        error:
          'Format hasil AI tidak valid. Coba ulangi dengan kalimat lebih jelas.',
      })
    }

    const validTypes = ['expense', 'income', 'transfer']
    const validIntents = ['transaction', 'debt', 'agenda']
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/
    const timeRegex = /^\d{2}:\d{2}$/

    const rawItems = Array.isArray(parsed?.items)
      ? parsed.items
      : parsed && typeof parsed === 'object'
        ? [parsed]
        : []

    const normalizedItems = rawItems
      .map((item) => {
        if (!item || typeof item !== 'object') return null
        const intent = validIntents.includes(item.intent)
          ? item.intent
          : 'transaction'

        if (intent === 'debt') {
          const direction =
            item.direction === 'payable' ? 'payable' : 'receivable'
          return {
            intent: 'debt',
            person_name:
              typeof item.person_name === 'string' && item.person_name.trim()
                ? item.person_name.trim()
                : 'Tanpa Nama',
            direction,
            amount: Math.max(0, Math.round(Number(item.amount) || 0)),
            description:
              typeof item.description === 'string'
                ? item.description.trim()
                : '',
            due_date:
              typeof item.due_date === 'string' && dateRegex.test(item.due_date)
                ? item.due_date
                : null,
          }
        }

        if (intent === 'agenda') {
          return {
            intent: 'agenda',
            title:
              typeof item.title === 'string' && item.title.trim()
                ? item.title.trim()
                : typeof item.description === 'string' &&
                    item.description.trim()
                  ? item.description.trim()
                  : 'Agenda Baru',
            date:
              typeof item.date === 'string' && dateRegex.test(item.date)
                ? item.date
                : today,
            time:
              typeof item.time === 'string' && timeRegex.test(item.time)
                ? item.time
                : '09:00',
            notes:
              typeof item.notes === 'string' ? item.notes.trim() : '',
          }
        }

        const type = validTypes.includes(item.type) ? item.type : 'expense'
        return {
          intent: 'transaction',
          type,
          amount: Math.max(0, Math.round(Number(item.amount) || 0)),
          description:
            typeof item.description === 'string' && item.description.trim()
              ? item.description.trim()
              : hasText
                ? text.trim()
                : 'Transaksi',
          category_id: type === 'transfer' ? null : item.category_id || null,
          wallet_id: item.wallet_id || walletContext[0]?.id || null,
          target_wallet_id:
            type === 'transfer' ? item.target_wallet_id || null : null,
          date:
            typeof item.date === 'string' && dateRegex.test(item.date)
              ? item.date
              : today,
        }
      })
      .filter(Boolean)

    const transcript =
      typeof parsed?.transcript === 'string' && parsed.transcript.trim()
        ? parsed.transcript.trim()
        : hasText
          ? text.trim()
          : 'Rekaman suara diproses'

    // Kompatibilitas mundur untuk pemanggil lama yang mengharapkan 1 objek transaksi di root
    const firstTx =
      normalizedItems.find((i) => i.intent === 'transaction') || {
        type: 'expense',
        amount: 0,
        description: transcript,
        category_id: null,
        wallet_id: walletContext[0]?.id || null,
        target_wallet_id: null,
        date: today,
      }

    return res.status(200).json({
      transcript,
      items: normalizedItems,
      type: firstTx.type,
      amount: firstTx.amount,
      description: firstTx.description,
      category_id: firstTx.category_id,
      wallet_id: firstTx.wallet_id,
      target_wallet_id: firstTx.target_wallet_id,
      date: firstTx.date,
    })
  } catch (err) {
    return res.status(500).json({
      error:
        err?.message || 'Terjadi kesalahan internal saat parsing transaksi.',
    })
  }
}
