const DEFAULT_STRIP_WORDS =
  'beli, membeli, bayar, jajan, keluar, buat beli, membelikan, belikan, dititipi, titipan'
const DEFAULT_REIMBURSE_KEYWORDS =
  'membelikan, belikan, dititipi, titipan, talangin, nalangin, reimburse, nanti diganti, pakai uangku dulu'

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
      aiRules = null,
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

    const stripWords =
      typeof aiRules?.stripWords === 'string' && aiRules.stripWords.trim()
        ? aiRules.stripWords.trim()
        : DEFAULT_STRIP_WORDS
    const reimburseKeywords =
      typeof aiRules?.reimburseKeywords === 'string' &&
      aiRules.reimburseKeywords.trim()
        ? aiRules.reimburseKeywords.trim()
        : DEFAULT_REIMBURSE_KEYWORDS
    const extraInstructions =
      typeof aiRules?.extraInstructions === 'string'
        ? aiRules.extraInstructions.trim()
        : ''

    const mergedAliases =
      typeof aiRules?.aliases === 'string' && aiRules.aliases.trim()
        ? aiRules.aliases.trim()
        : Array.isArray(aliases)
          ? aliases.filter(Boolean).join('\n')
          : typeof aliases === 'string'
            ? aliases.trim()
            : ''

    const prompt = `Kamu adalah asisten pribadi cerdas bahasa Indonesia untuk aplikasi "My Life Manager".
Tanggal hari ini: ${today}.
Daftar dompet user: ${JSON.stringify(walletContext)}
Daftar kategori user: ${JSON.stringify(categoryContext)}
${mergedAliases ? `\nKamus Alias & Kebiasaan Pribadi User (WAJIB DIPRIORITASKAN saat mencocokkan dompet/kategori):\n${mergedAliases}\n` : ''}${extraInstructions ? `\nInstruksi Tambahan Khusus dari User (WAJIB DIIKUTI):\n${extraInstructions}\n` : ''}
Aturan Pemahaman Slang & Bahasa Daerah (Few-Shot):
- "seceng" = 1000, "goceng" = 5000, "ceban" = 10000, "noban" = 20000, "selawe" = 25000, "gocap" / "seket" = 50000, "cepek" = 100000 (dalam konteks harga belanja/bayar)
- "ewu" / "sewu" / "rb" / "k" = ribu (contoh: "25 ewu" = 25000, "15k" = 15000, "selawe ewu" = 25000)
- "setengah juta" / "stgh jt" = 500000, "1.5jt" / "sejuta setengah" = 1500000
- "kemarin" = kurangi 1 hari dari ${today}; "besok" = tambah 1 hari dari ${today}; "lusa" = tambah 2 hari dari ${today}.

Aturan Pola Kalimat Utama Voice AI:
- Pola rekomendasi user: "[Judul] [Jenis/Indikator] [Item] [Nominal] [Dompet]"
- WAJIB pisahkan [Judul] dan [Item] MESKIPUN itemnya hanya 1 jika user menyebut pola [Judul] + [kata indikator: beli/bayar/jajan] + [Item]:
  - Contoh 1 (1 item dengan judul terpisah — WAJIB): "ngopi beli es teh Rp4.000 cas"
    -> description (Judul): "Ngopi", type: "expense", sub_items: [{"name":"Es teh","qty":1,"price":4000}], amount: 4000, wallet_id: (cocokkan ke dompet Cash / Cash Dompet).
  - Contoh 2 (multi-item, total saja): "Ngopi beli es teh dan mie 10000 cash"
    -> description (Judul): "Ngopi", type: "expense", sub_items: [{"name":"Es teh","qty":1,"price":0},{"name":"Mie","qty":1,"price":0}], amount: 10000, wallet_id: (dompet Cash).
  - Contoh 3 (multi-item, harga per item): "Belanja beli mie 8rb kopi 5rb es teh 4rb QRIS"
    -> description (Judul): "Belanja", type: "expense", sub_items: [{"name":"Mie","qty":1,"price":8000},{"name":"Kopi","qty":1,"price":5000},{"name":"Es teh","qty":1,"price":4000}], amount: 17000.
  - Contoh 4 (tanpa judul eksplisit / fallback): "Beli mie, kopi, es teh 24rb cash"
    -> hapus kata indikator ("beli"), gunakan daftar item rapi sebagai description: "Mie, Kopi, Es teh", sub_items: [{"name":"Mie","qty":1,"price":0},{"name":"Kopi","qty":1,"price":0},{"name":"Es teh","qty":1,"price":0}], amount: 24000.

Aturan Keras Pembersihan Kata Indikator (WAJIB):
- Daftar Kata Indikator: ${stripWords}
- Kata indikator ("beli", "membeli", "bayar", "jajan", dan seluruh daftar di atas) TIDAK BOLEH PERNAH muncul di awal "description" maupun "sub_items[].name".
- Jika user menyebut Judul di depan sebelum kata indikator (misal "ngopi beli ...", "servis bayar ...", "belanja beli ..."), jadikan kata di depan tersebut sebagai "description" (Judul) dengan huruf awal kapital, dan masukkan barang setelah kata indikator ke "sub_items" (meskipun hanya 1 item).

Aturan Auto-Parse Rincian Item ("sub_items"):
- Kembalikan array "sub_items": [{ "name": string, "qty": number, "price": number }] kapan pun ada barang/item yang disebut setelah kata indikator (baik 1 item maupun banyak item).
  1. Jika hanya 1 item dengan judul terpisah (misal "ngopi beli es teh 4rb"), isi "sub_items": [{"name":"Es teh","qty":1,"price":4000}] dan "amount": 4000.
  2. Jika banyak item dengan harga per item, isi "price" masing-masing dan set "amount" = total penjumlahannya.
  3. Jika banyak item dan HANYA total akhir yang disebut, pecah ke masing-masing item dengan "qty": 1 dan "price": 0, sementara "amount" utama tetap nominal total yang disebutkan.

Aturan Auto-Deteksi Reimburse / Talangan (Titipan Beli):
- Daftar Kata Kunci Reimburse: ${reimburseKeywords}
- Jika kalimat mengandung salah satu kata kunci reimburse tersebut, set "intent": "reimburse" dan "is_reimburse": true, HAPUS kata kunci tersebut dari "description", dan isi "reimburse_person" dengan nama orang yang dibelikan/dititipi (kosongkan "" jika nama orang tidak disebut).
- Contoh: "Membelikan salep buat Andi 35rb pakai cash" -> intent: "reimburse", is_reimburse: true, reimburse_person: "Andi", description: "Salep", amount: 35000.

Tugas:
1. Dengarkan audio (jika ada) dan/atau baca teks input user.
2. Buat "transcript" singkat yang jelas dari apa yang dikatakan/diketik user.
3. Pecah input menjadi array "items" (bisa 1 item atau LEBIH jika user menyebut beberapa hal sekaligus).
4. Setiap item wajib memiliki "intent":
   - "transaction": pengeluaran ("expense"), pemasukan ("income"), atau pindah saldo ("transfer").
   - "reimburse": talangan / titipan beli (uang keluar dari dompet + otomatis jadi piutang ke orang terkait).
   - "debt": catatan utang ("payable" = saya berutang) atau piutang ("receivable" = orang lain berutang).
   - "agenda": pengingat jadwal, rapat, janji, atau to-do di tanggal/jam tertentu.

${hasText ? `Input teks user:\n"${text.trim()}"` : 'Input berupa rekaman suara terlampir.'}

Kembalikan HANYA objek JSON valid dengan format persis:
{
  "transcript": string,
  "items": [
    {
      "intent": "transaction" | "reimburse" | "debt" | "agenda",
      "is_reimburse": boolean,
      "reimburse_person": string | null,
      "type": "expense" | "income" | "transfer",
      "amount": number,
      "description": string,
      "sub_items": [
        { "name": string, "qty": number, "price": number }
      ],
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
}`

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

    const geminiModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent?key=${encodeURIComponent(apiKey)}`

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
    const validIntents = ['transaction', 'reimburse', 'debt', 'agenda']
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/
    const timeRegex = /^\d{2}:\d{2}$/

    const rawItems = Array.isArray(parsed?.items)
      ? parsed.items
      : parsed && typeof parsed === 'object'
        ? [parsed]
        : []

    const stripWordList = stripWords
      .split(',')
      .map((w) => w.trim().toLowerCase())
      .filter(Boolean)
      .sort((a, b) => b.length - a.length)

    const cleanIndicatorText = (rawStr) => {
      if (typeof rawStr !== 'string') return ''
      let out = rawStr.trim()
      for (let pass = 0; pass < 2; pass += 1) {
        for (const kw of stripWordList) {
          const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
          const re = new RegExp(`^${escaped}\\b[\\s:,-]*`, 'i')
          if (re.test(out)) {
            out = out.replace(re, '').trim()
          }
        }
      }
      if (!out) return rawStr.trim()
      return out.charAt(0).toUpperCase() + out.slice(1)
    }

    const normalizeSubItems = (rawSub) => {
      if (!Array.isArray(rawSub)) return []
      return rawSub
        .map((s) => {
          if (!s || typeof s !== 'object') return null
          const name = cleanIndicatorText(
            typeof s.name === 'string' ? s.name : '',
          )
          if (!name) return null
          const qty = Math.max(1, Number(s.qty) || 1)
          const price = Math.round(Number(s.price ?? s.amount) || 0)
          return { name, qty, price }
        })
        .filter(Boolean)
    }

    const normalizedItems = rawItems
      .map((item) => {
        if (!item || typeof item !== 'object') return null
        let intent = validIntents.includes(item.intent)
          ? item.intent
          : 'transaction'
        if (item.is_reimburse === true && intent === 'transaction') {
          intent = 'reimburse'
        }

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
            notes: typeof item.notes === 'string' ? item.notes.trim() : '',
          }
        }

        const subItems = normalizeSubItems(item.sub_items || item.items)
        const subItemsSum = subItems.reduce(
          (acc, s) => acc + (Number(s.price) || 0),
          0,
        )
        const rawAmount = Math.max(0, Math.round(Number(item.amount) || 0))
        const finalAmount =
          rawAmount > 0 ? rawAmount : subItemsSum > 0 ? subItemsSum : 0

        if (subItems.length === 1 && subItems[0].price === 0 && finalAmount > 0) {
          subItems[0] = { ...subItems[0], price: finalAmount }
        }

        const cleanedDesc = cleanIndicatorText(
          typeof item.description === 'string' && item.description.trim()
            ? item.description.trim()
            : hasText
              ? text.trim()
              : intent === 'reimburse'
                ? 'Talangan'
                : 'Transaksi',
        )

        if (intent === 'reimburse') {
          return {
            intent: 'reimburse',
            is_reimburse: true,
            reimburse_person:
              typeof item.reimburse_person === 'string' &&
              item.reimburse_person.trim()
                ? item.reimburse_person.trim()
                : typeof item.person_name === 'string' &&
                    item.person_name.trim()
                  ? item.person_name.trim()
                  : '',
            type: 'expense',
            amount: finalAmount,
            description: cleanedDesc || 'Talangan',
            sub_items: subItems,
            category_id: item.category_id || null,
            wallet_id: item.wallet_id || walletContext[0]?.id || null,
            target_wallet_id: null,
            date:
              typeof item.date === 'string' && dateRegex.test(item.date)
                ? item.date
                : today,
          }
        }

        const type = validTypes.includes(item.type) ? item.type : 'expense'
        return {
          intent: 'transaction',
          is_reimburse: false,
          reimburse_person: '',
          type,
          amount: finalAmount,
          description: cleanedDesc || 'Transaksi',
          sub_items: subItems,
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

    // Kompatibilitas mundur untuk pemanggil lama
    const firstTx =
      normalizedItems.find(
        (i) => i.intent === 'transaction' || i.intent === 'reimburse',
      ) || {
        type: 'expense',
        amount: 0,
        description: transcript,
        sub_items: [],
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
      sub_items: firstTx.sub_items || [],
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
