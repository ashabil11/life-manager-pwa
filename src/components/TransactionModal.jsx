import { useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  ArrowLeftRight,
  Camera,
  Image as ImageIcon,
  Loader2,
  Mic,
  MicOff,
  Plus,
  Sparkles,
  Trash2,
  Users,
  Wand2,
  X,
} from 'lucide-react'
import {
  compressReceiptImage,
  encodeTransferDescription,
  formatNumberInput,
  formatRupiah,
  getCurrentMonthRange,
  getTodayDateString,
  parseTransferDescription,
  terbilangRupiah,
} from '../lib/format'
import {
  applyWorkspaceScope,
  getWorkspaceFields,
  useWorkspace,
} from '../context/WorkspaceContext'
import { loadAiRules } from '../lib/aiRules'
import { ensureDefaultCategories } from '../lib/defaultCategories'
import { markPickerActive } from '../lib/security'
import { supabase } from '../lib/supabase'
import CurrencyInput from './CurrencyInput'
import TransactionReceiptModal from './TransactionReceiptModal'
import WalletIcon from './WalletIcon'

export default function TransactionModal({
  isOpen,
  onClose,
  userId,
  wallets: externalWallets,
  categories: externalCategories,
  editingTransaction = null,
  onSaved,
  onBudgetAlert,
  onTransactionCreated,
}) {
  const isEditMode = Boolean(editingTransaction?.id)
  const { activeWorkspace, workspaces } = useWorkspace()
  const [wallets, setWallets] = useState(externalWallets || [])
  const [categories, setCategories] = useState(externalCategories || [])
  const [walletBalances, setWalletBalances] = useState(() => new Map())
  const [otherSpaceWalletGroups, setOtherSpaceWalletGroups] = useState([])
  const [activeUnpaidDebts, setActiveUnpaidDebts] = useState([])
  const [transferPayDebt, setTransferPayDebt] = useState(false)
  const [transferDebtId, setTransferDebtId] = useState('')
  const [transferDebtAmount, setTransferDebtAmount] = useState('')
  const [receiptData, setReceiptData] = useState(null)
  const [showLargeTxConfirm, setShowLargeTxConfirm] = useState(false)
  const [isLoadingMeta, setIsLoadingMeta] = useState(false)

  useEffect(() => {
    if (!isOpen || !supabase || !userId) return
    setTransferPayDebt(false)
    setTransferDebtId('')
    setTransferDebtAmount('')
    setReceiptData(null)

    // Fetch utang aktif belum lunas di ruang saat ini
    applyWorkspaceScope(
      supabase
        .from('debts')
        .select(
          'id, person_name, amount, paid_amount, description, status, workspace_id, linked_debt_id',
        )
        .eq('type', 'hutang')
        .neq('status', 'paid')
        .order('created_at', { ascending: false }),
      userId,
      activeWorkspace,
    ).then(({ data }) => {
      setActiveUnpaidDebts(data || [])
    })

    // Fetch dompet dari ruang lain yang bisa diakses user (patuh RLS)
    const tasks = []
    if (activeWorkspace?.id) {
      tasks.push(
        supabase
          .from('wallets')
          .select('id, name, icon, workspace_id, is_archived')
          .is('workspace_id', null)
          .eq('user_id', userId)
          .order('created_at', { ascending: true })
          .then(({ data }) => ({
            spaceId: null,
            spaceName: 'Ruang Pribadi',
            wallets: (data || []).filter((w) => !w.is_archived),
          })),
      )
    }
    ;(workspaces || []).forEach((ws) => {
      if (ws.id === activeWorkspace?.id) return
      tasks.push(
        supabase
          .from('wallets')
          .select('id, name, icon, workspace_id, is_archived')
          .eq('workspace_id', ws.id)
          .order('created_at', { ascending: true })
          .then(({ data }) => ({
            spaceId: ws.id,
            spaceName: ws.name,
            displayName: ws.display_name || null,
            wallets: (data || []).filter((w) => !w.is_archived),
          })),
      )
    })

    if (tasks.length === 0) {
      setOtherSpaceWalletGroups([])
    } else {
      Promise.all(tasks).then((groups) => {
        setOtherSpaceWalletGroups(groups.filter((g) => g.wallets.length > 0))
      })
    }
  }, [isOpen, userId, activeWorkspace, workspaces])

  const [txType, setTxType] = useState('expense')
  const [txAmount, setTxAmount] = useState('')
  const [txWalletId, setTxWalletId] = useState('')
  const [txDestWalletId, setTxDestWalletId] = useState('')
  const [txCategoryId, setTxCategoryId] = useState('')
  const [txSubCategoryId, setTxSubCategoryId] = useState('')
  const [isAddingSubCat, setIsAddingSubCat] = useState(false)
  const [newSubCatName, setNewSubCatName] = useState('')
  const [isSavingSubCat, setIsSavingSubCat] = useState(false)
  const [subCatError, setSubCatError] = useState('')
  const [txDate, setTxDate] = useState(getTodayDateString())
  const [txDescription, setTxDescription] = useState('')
  const [isReimburse, setIsReimburse] = useState(false)
  const [reimbursePerson, setReimbursePerson] = useState('')
  const [txEventTag, setTxEventTag] = useState('')
  const [existingEventTags, setExistingEventTags] = useState([])
  const [txItems, setTxItems] = useState([])
  const [syncTotalFromItems, setSyncTotalFromItems] = useState(true)
  const [receiptFile, setReceiptFile] = useState(null)
  const [receiptPreview, setReceiptPreview] = useState('')
  const [isScanning, setIsScanning] = useState(false)
  const [scanNotice, setScanNotice] = useState('')
  const [magicText, setMagicText] = useState('')
  const [isParsingMagic, setIsParsingMagic] = useState(false)
  const [isListening, setIsListening] = useState(false)
  const [multiParsedItems, setMultiParsedItems] = useState([])
  const [isSavingBulk, setIsSavingBulk] = useState(false)
  const [isSplitBill, setIsSplitBill] = useState(false)
  const [myShareAmount, setMyShareAmount] = useState('')
  const [splitFriends, setSplitFriends] = useState([
    { id: '1', name: '', amount: '' },
  ])
  const [isSaving, setIsSaving] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  const isSpeechSupported =
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition)

  useEffect(() => {
    if (!isOpen) return
    setErrorMessage('')
    setScanNotice('')
    setIsScanning(false)
    setMagicText('')
    setIsParsingMagic(false)
    setIsListening(false)
    setMultiParsedItems([])
    setIsSavingBulk(false)
    setIsSplitBill(false)
    setMyShareAmount('')
    setSplitFriends([{ id: '1', name: '', amount: '' }])
    setReceiptFile(null)
    setShowLargeTxConfirm(false)
    setIsAddingSubCat(false)
    setNewSubCatName('')
    setSubCatError('')

    if (editingTransaction?.id) {
      const editType = editingTransaction.type || 'expense'
      setTxType(editType)
      setTxAmount(String(Math.round(Number(editingTransaction.amount) || 0)))
      setTxDate(editingTransaction.transaction_date || getTodayDateString())
      if (editType === 'transfer') {
        const meta = parseTransferDescription(editingTransaction.description)
        setTxDescription(meta?.note || '')
        setTxEventTag('')
        setTxItems([])
        setSyncTotalFromItems(true)
      } else {
        setTxDescription(editingTransaction.description || '')
        setTxEventTag(editingTransaction.event_tag || '')
        const existingItems = Array.isArray(editingTransaction.items_json)
          ? editingTransaction.items_json.map((it, idx) => ({
              id: `edit-${idx}-${Date.now()}`,
              name: it?.name || '',
              qty: Math.max(1, Number(it?.qty) || 1),
              amount: String(Math.round(Number(it?.amount) || 0)),
            }))
          : []
        setTxItems(existingItems)
        setSyncTotalFromItems(existingItems.length === 0)
      }
      setReceiptPreview(editingTransaction.receipt_url || '')
    } else {
      setTxType('expense')
      setTxAmount('')
      setTxDate(getTodayDateString())
      setTxDescription('')
      setTxEventTag('')
      setTxItems([])
      setSyncTotalFromItems(true)
      setReceiptPreview('')
      setTxSubCategoryId('')
    }

    const initializeChoices = (wList, cList) => {
      const activeWallets = (wList || []).filter((w) => !w.is_archived)
      setWallets(activeWallets)
      setCategories(cList)
      if (editingTransaction?.id) {
        setTxWalletId(editingTransaction.wallet_id || activeWallets[0]?.id || '')
        if (editingTransaction.type === 'transfer') {
          const meta = parseTransferDescription(editingTransaction.description)
          setTxDestWalletId(
            meta?.destWalletId ||
              activeWallets[1]?.id ||
              activeWallets[0]?.id ||
              '',
          )
          setTxCategoryId('')
          setTxSubCategoryId('')
        } else {
          setTxDestWalletId(activeWallets[1]?.id ?? activeWallets[0]?.id ?? '')
          const fallbackCat = cList.find(
            (c) =>
              c.type === (editingTransaction.type || 'expense') && !c.parent_id,
          )
          setTxCategoryId(
            editingTransaction.category_id || fallbackCat?.id || '',
          )
          setTxSubCategoryId(editingTransaction.subcategory_id || '')
        }
      } else {
        setTxWalletId(activeWallets[0]?.id ?? '')
        setTxDestWalletId(activeWallets[1]?.id ?? activeWallets[0]?.id ?? '')
        const firstExpense = cList.find(
          (c) => c.type === 'expense' && !c.parent_id,
        )
        setTxCategoryId(firstExpense?.id ?? '')
        setTxSubCategoryId('')
      }
    }

    const computeBalances = async (wList) => {
      if (!supabase || !userId || !wList || wList.length === 0) return
      const { data: txData } = await applyWorkspaceScope(
        supabase
          .from('transactions')
          .select('id, wallet_id, type, amount, description, event_tag'),
        userId,
        activeWorkspace,
      )
      const map = new Map()
      const tagSet = new Set()
      for (const w of wList) {
        map.set(w.id, Number(w.initial_balance) || 0)
      }
      for (const tx of txData || []) {
        if (tx.event_tag && tx.event_tag.trim()) {
          tagSet.add(tx.event_tag.trim())
        }
        // Saat mode Edit, abaikan transaksi yang sedang diedit agar Pratinjau Saldo akurat
        if (editingTransaction?.id && tx.id === editingTransaction.id) {
          continue
        }
        const amt = Number(tx.amount) || 0
        if (tx.type === 'income') {
          map.set(tx.wallet_id, (map.get(tx.wallet_id) || 0) + amt)
        } else if (tx.type === 'expense') {
          map.set(tx.wallet_id, (map.get(tx.wallet_id) || 0) - amt)
        } else if (tx.type === 'transfer') {
          const { destWalletId } = parseTransferDescription(tx.description)
          const targetId = destWalletId || tx.to_wallet_id || null
          map.set(tx.wallet_id, (map.get(tx.wallet_id) ?? 0) - amt)
          if (targetId) {
            map.set(targetId, (map.get(targetId) ?? 0) + amt)
          }
        }
      }
      setWalletBalances(map)
      setExistingEventTags(Array.from(tagSet).sort())
    }

    if (externalWallets && externalCategories && externalWallets.length > 0) {
      initializeChoices(externalWallets, externalCategories)
      computeBalances(externalWallets)
      return
    }

    if (!supabase || !userId) return
    let active = true
    setIsLoadingMeta(true)
    Promise.all([
      applyWorkspaceScope(
        supabase
          .from('wallets')
          .select('id, name, initial_balance, is_archived, icon'),
        userId,
        activeWorkspace,
      ).order('created_at', { ascending: true }),
      supabase
        .from('categories')
        .select('id, name, type, parent_id')
        .order('created_at', { ascending: true }),
    ])
      .then(async ([wRes, cRes]) => {
        if (!active) return
        if (wRes.error) throw wRes.error
        if (cRes.error) throw cRes.error

        let loadedWallets = wRes.data ?? []
        const activeLoaded = loadedWallets.filter((w) => !w.is_archived)

        // Auto-buat dompet bawaan "Tunai" untuk akun baru di Mode Pribadi jika masih kosong
        if (activeLoaded.length === 0 && !activeWorkspace) {
          const { data: created, error: createErr } = await supabase
            .from('wallets')
            .insert({
              user_id: userId,
              name: 'Tunai',
              initial_balance: 0,
              icon: 'cash',
              workspace_id: null,
            })
            .select('id, name, initial_balance, is_archived, icon')
            .single()
          if (!createErr && created) {
            loadedWallets = [created]
          }
        }

        let loadedCategories = cRes.data ?? []
        if (loadedCategories.length === 0) {
          loadedCategories = await ensureDefaultCategories(supabase, userId)
        }

        if (!active) return
        initializeChoices(loadedWallets, loadedCategories)
        await computeBalances(loadedWallets)
      })
      .catch((err) => {
        if (active) {
          setErrorMessage(
            err?.message || 'Gagal memuat daftar dompet & kategori.',
          )
        }
      })
      .finally(() => {
        if (active) setIsLoadingMeta(false)
      })

    return () => {
      active = false
    }
  }, [isOpen, userId, activeWorkspace, externalWallets, externalCategories])

  const [isCreatingQuickWallet, setIsCreatingQuickWallet] = useState(false)

  const handleQuickCreateWallet = async () => {
    if (!supabase || !userId || isCreatingQuickWallet) return
    setIsCreatingQuickWallet(true)
    setErrorMessage('')
    try {
      const { data: created, error } = await supabase
        .from('wallets')
        .insert({
          user_id: userId,
          name: 'Tunai',
          initial_balance: 0,
          icon: 'cash',
          ...getWorkspaceFields(activeWorkspace),
        })
        .select('id, name, is_archived, icon')
        .single()
      if (error) throw error
      const nextWallets = [...wallets, created]
      setWallets(nextWallets)
      setTxWalletId(created.id)
      onSaved?.()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal membuat dompet baru.')
    } finally {
      setIsCreatingQuickWallet(false)
    }
  }

  useEffect(() => {
    return () => {
      if (receiptPreview) {
        URL.revokeObjectURL(receiptPreview)
      }
    }
  }, [receiptPreview])

  const filteredCategories = useMemo(
    () => categories.filter((c) => c.type === txType && !c.parent_id),
    [categories, txType],
  )

  const subCategories = useMemo(
    () =>
      txCategoryId
        ? categories.filter(
            (c) => c.type === txType && c.parent_id === txCategoryId,
          )
        : [],
    [categories, txType, txCategoryId],
  )

  const handleTypeChange = (nextType) => {
    setTxType(nextType)
    setErrorMessage('')
    setTxSubCategoryId('')
    setIsAddingSubCat(false)
    setNewSubCatName('')
    setSubCatError('')
    if (nextType === 'expense' || nextType === 'income') {
      const firstCat = categories.find(
        (c) => c.type === nextType && !c.parent_id,
      )
      setTxCategoryId(firstCat?.id ?? '')
    } else if (nextType === 'transfer') {
      if (!txDestWalletId || txDestWalletId === txWalletId) {
        const other = wallets.find((w) => w.id !== txWalletId)
        setTxDestWalletId(other?.id ?? '')
      }
    }
  }

  const handleAddInlineSubCategory = async () => {
    if (!supabase || !userId || !txCategoryId || isSavingSubCat) return
    const trimmed = newSubCatName.trim()
    if (!trimmed) {
      setSubCatError('Nama sub-kategori tidak boleh kosong.')
      return
    }
    const isDuplicate = subCategories.some(
      (sc) => sc.name.toLowerCase() === trimmed.toLowerCase(),
    )
    if (isDuplicate) {
      setSubCatError('Sub-kategori dengan nama tersebut sudah ada.')
      return
    }

    setIsSavingSubCat(true)
    setSubCatError('')
    try {
      const { data: created, error } = await supabase
        .from('categories')
        .insert({
          user_id: userId,
          name: trimmed,
          type: txType,
          parent_id: txCategoryId,
        })
        .select('id, name, type, parent_id')
        .single()
      if (error) throw error

      setCategories((prev) => [...prev, created])
      setTxSubCategoryId(created.id)
      setNewSubCatName('')
      setIsAddingSubCat(false)
    } catch (err) {
      setSubCatError(err?.message || 'Gagal menambahkan sub-kategori.')
    } finally {
      setIsSavingSubCat(false)
    }
  }

  const handleFileChange = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (receiptPreview) URL.revokeObjectURL(receiptPreview)
    setReceiptFile(file)
    setReceiptPreview(URL.createObjectURL(file))
  }

  const clearReceipt = () => {
    if (receiptPreview) URL.revokeObjectURL(receiptPreview)
    setReceiptFile(null)
    setReceiptPreview('')
  }

  const handleScanReceipt = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || isScanning) return

    setErrorMessage('')
    setScanNotice('')
    setIsScanning(true)

    // Langsung pasang foto ke lampiran struk agar otomatis ikut terupload saat Simpan
    if (receiptPreview) URL.revokeObjectURL(receiptPreview)
    setReceiptFile(file)
    setReceiptPreview(URL.createObjectURL(file))

    try {
      const compressedBlob = await compressReceiptImage(file, 1280, 0.75)
      const imageBase64 = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onerror = () => reject(new Error('Gagal mengonversi gambar.'))
        reader.onload = () => resolve(String(reader.result || ''))
        reader.readAsDataURL(compressedBlob)
      })

      const categoryNames = filteredCategories.map((c) => c.name)
      const response = await fetch('/api/scan-receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64,
          mimeType: 'image/jpeg',
          categories: categoryNames,
        }),
      })

      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(
          data?.error ||
            (response.status === 413
              ? 'Ukuran foto terlalu besar untuk diproses server. Coba ambil ulang dengan resolusi lebih kecil.'
              : `Struk gagal dibaca oleh AI (HTTP ${response.status}). Silakan isi manual.`),
        )
      }

      if (data.amount && Number(data.amount) > 0) {
        setTxAmount(String(data.amount))
      }

      if (data.category && filteredCategories.length > 0) {
        const target = data.category.toLowerCase()
        const matched =
          filteredCategories.find((c) => c.name.toLowerCase() === target) ||
          filteredCategories.find(
            (c) =>
              c.name.toLowerCase().includes(target) ||
              target.includes(c.name.toLowerCase()),
          )
        if (matched) {
          setTxCategoryId(matched.id)
        }
      }

      if (data.date) {
        setTxDate(data.date)
      }

      if (data.notes || data.merchant) {
        setTxDescription(data.notes || data.merchant)
      }

      if (Array.isArray(data.items) && data.items.length > 0) {
        setTxItems(
          data.items.map((it, idx) => ({
            id: `${Date.now()}-${idx}`,
            name: it.name || '',
            qty: Math.max(1, Number(it.qty) || 1),
            amount: String(Math.round(Number(it.amount) || 0)),
          })),
        )
        if (data.amount > 0) {
          setSyncTotalFromItems(false)
        }
      }

      setScanNotice(
        data.amount > 0
          ? 'Struk berhasil dibaca AI! Periksa kembali nominal & kategori sebelum menyimpan.'
          : 'Foto struk terpasang, namun nominal tidak terbaca jelas. Silakan lengkapi manual.',
      )
    } catch (err) {
      setErrorMessage(
        err?.message ||
          'Gagal membaca struk dengan AI. Foto tetap terlampir, silakan isi data secara manual.',
      )
    } finally {
      setIsScanning(false)
    }
  }

  const resolveCategoryId = (categoryName, type) => {
    const pool = categories.filter((c) => c.type === type)
    if (pool.length === 0) return null
    if (!categoryName) return pool[0].id
    const target = categoryName.toLowerCase()
    const matched =
      pool.find((c) => c.name.toLowerCase() === target) ||
      pool.find(
        (c) =>
          c.name.toLowerCase().includes(target) ||
          target.includes(c.name.toLowerCase()),
      )
    return matched ? matched.id : pool[0].id
  }

  const resolveWalletId = (walletName) => {
    if (wallets.length === 0) return null
    if (!walletName) return txWalletId || wallets[0].id
    const target = walletName.toLowerCase()
    const matched =
      wallets.find((w) => w.name.toLowerCase() === target) ||
      wallets.find(
        (w) =>
          w.name.toLowerCase().includes(target) ||
          target.includes(w.name.toLowerCase()),
      )
    return matched ? matched.id : txWalletId || wallets[0].id
  }

  const handleVoiceDictation = () => {
    if (!isSpeechSupported || isListening) return
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition
    const recognition = new SpeechRec()
    recognition.lang = 'id-ID'
    recognition.interimResults = false
    recognition.maxAlternatives = 1

    setIsListening(true)
    setErrorMessage('')

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || ''
      if (transcript) {
        setMagicText((prev) => (prev ? `${prev} ${transcript}` : transcript))
      }
    }
    recognition.onerror = () => {
      setErrorMessage(
        'Gagal menangkap suara. Pastikan izin mikrofon di browser aktif.',
      )
      setIsListening(false)
    }
    recognition.onend = () => {
      setIsListening(false)
    }
    recognition.start()
  }

  const handleMagicParse = async () => {
    if (!magicText.trim() || isParsingMagic) return
    setErrorMessage('')
    setScanNotice('')
    setMultiParsedItems([])
    setIsParsingMagic(true)

    try {
      const activeRules = loadAiRules()
      const response = await fetch('/api/ai/parse-transaction', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: magicText.trim(),
          aiRules: activeRules,
          aliases: activeRules.aliases || '',
          categories: categories.map((c) => ({
            id: c.id,
            name: c.name,
            type: c.type,
          })),
          wallets: wallets.map((w) => ({ id: w.id, name: w.name })),
          today: getTodayDateString(),
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(data?.error || 'Gagal memproses kalimat dengan AI.')
      }

      const list = Array.isArray(data.items)
        ? data.items.filter(
            (i) => i.intent === 'transaction' || i.intent === 'reimburse',
          )
        : Array.isArray(data.transactions)
          ? data.transactions
          : []
      if (list.length === 0) {
        throw new Error('Tidak ada transaksi yang terdeteksi dari teks.')
      }

      if (list.length === 1) {
        const item = list[0]
        const detectedReimburse =
          item.intent === 'reimburse' || item.is_reimburse === true
        const nextType = detectedReimburse
          ? 'expense'
          : item.type === 'income'
            ? 'income'
            : item.type === 'transfer'
              ? 'transfer'
              : 'expense'
        setTxType(nextType)
        setIsReimburse(detectedReimburse)
        setReimbursePerson(
          detectedReimburse
            ? item.reimburse_person || item.person_name || ''
            : '',
        )
        setTxAmount(String(Math.round(Number(item.amount) || 0)))
        const catId =
          item.category_id || resolveCategoryId(item.category, nextType)
        if (catId) setTxCategoryId(catId)
        const walId = item.wallet_id || resolveWalletId(item.wallet)
        if (walId) setTxWalletId(walId)
        if (item.date) setTxDate(item.date)
        setTxDescription(item.description || item.notes || '')

        // Auto-open & isi Rincian Item jika AI mengembalikan >= 1 item
        const aiSubItems = Array.isArray(item.sub_items) ? item.sub_items : []
        if (aiSubItems.length >= 1) {
          setTxItems(
            aiSubItems.map((sub, idx) => ({
              id: `${Date.now()}-${idx}`,
              name: sub.name || '',
              qty: Number(sub.qty) || 1,
              amount:
                Number(sub.price) > 0
                  ? String(Math.round(Number(sub.price)))
                  : '',
            })),
          )
        } else {
          setTxItems([])
        }

        setScanNotice(
          'Form berhasil diisi otomatis oleh AI! Periksa kembali sebelum menyimpan.',
        )
      } else {
        setMultiParsedItems(
          list.map((item, idx) => {
            const nextType = item.type === 'income' ? 'income' : 'expense'
            const catId =
              item.category_id || resolveCategoryId(item.category, nextType)
            const walId = item.wallet_id || resolveWalletId(item.wallet)
            const catName =
              categories.find((c) => c.id === catId)?.name ||
              item.category ||
              'Lainnya'
            const walName =
              wallets.find((w) => w.id === walId)?.name ||
              wallets[0]?.name ||
              'Dompet'
            return {
              ...item,
              _key: `${Date.now()}-${idx}`,
              type: nextType,
              notes: item.description || item.notes || '',
              category_id: catId,
              wallet_id: walId,
              category_label: catName,
              wallet_label: walName,
              transaction_date: item.date || getTodayDateString(),
            }
          }),
        )
      }
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal memproses teks dengan AI.')
    } finally {
      setIsParsingMagic(false)
    }
  }

  const handleSaveAllMulti = async () => {
    if (!supabase || !userId || multiParsedItems.length === 0 || isSavingBulk) {
      return
    }
    setIsSavingBulk(true)
    setErrorMessage('')
    try {
      const payloads = multiParsedItems.map((item) => ({
        user_id: userId,
        wallet_id: item.wallet_id,
        category_id: item.category_id,
        type: item.type,
        amount: Number(item.amount),
        transaction_date: item.transaction_date,
        description: item.notes || null,
        ...getWorkspaceFields(activeWorkspace, true),
      }))

      const { error } = await supabase.from('transactions').insert(payloads)
      if (error) throw error

      const uniqueExpenseCatIds = [
        ...new Set(
          payloads
            .filter((p) => p.type === 'expense' && p.category_id)
            .map((p) => p.category_id),
        ),
      ]
      for (const catId of uniqueExpenseCatIds) {
        await checkBudgetThreshold(catId)
      }

      onSaved?.()
      onClose()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menyimpan semua transaksi.')
    } finally {
      setIsSavingBulk(false)
    }
  }

  const checkBudgetThreshold = async (categoryId) => {
    try {
      const categoryObj = categories.find((c) => c.id === categoryId)
      if (!categoryObj?.name) return

      const { data: budgetRow, error: budgetErr } = await supabase
        .from('budgets')
        .select('monthly_limit')
        .eq('category', categoryObj.name)
        .maybeSingle()

      if (budgetErr || !budgetRow) return
      const limit = Number(budgetRow.monthly_limit) || 0
      if (limit <= 0) return

      const { start, end } = getCurrentMonthRange()
      const { data: monthTxs, error: txErr } = await supabase
        .from('transactions')
        .select('amount')
        .eq('type', 'expense')
        .eq('category_id', categoryId)
        .gte('transaction_date', start)
        .lte('transaction_date', end)

      if (txErr) return

      const spent = (monthTxs ?? []).reduce(
        (sum, t) => sum + (Number(t.amount) || 0),
        0,
      )
      const pct = Math.round((spent / limit) * 100)

      if (pct >= 80) {
        const warningText =
          pct >= 100
            ? `Peringatan Anggaran: Pengeluaran "${categoryObj.name}" telah mencapai ${pct}% (${formatRupiah(spent)} / ${formatRupiah(limit)}).`
            : `Peringatan Anggaran: Pengeluaran "${categoryObj.name}" sudah mencapai ${pct}% dari batas bulanan (${formatRupiah(spent)} / ${formatRupiah(limit)}).`

        onBudgetAlert?.(warningText)

        if (
          typeof window !== 'undefined' &&
          'Notification' in window &&
          window.Notification.permission === 'granted'
        ) {
          try {
            new window.Notification('Peringatan Anggaran — My Life Manager', {
              body: warningText,
              icon: '/pwa-192x192.png',
            })
          } catch {
            // Abaikan jika browser memblokir Notification constructor (misal di beberapa mobile browser)
          }
        }
      }
    } catch {
      // Jangan gagalkan simpan transaksi bila pengecekan budget gagal
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!supabase || !userId || isSaving) return
    setErrorMessage('')

    const numericAmount = Number(txAmount)
    if (!numericAmount || numericAmount <= 0) {
      setErrorMessage('Nominal transaksi harus lebih dari 0.')
      return
    }
    if (!txWalletId) {
      setErrorMessage('Pilih dompet terlebih dahulu.')
      return
    }

    if (txType === 'transfer') {
      if (wallets.length < 2) {
        setErrorMessage(
          'Minimal dibutuhkan 2 dompet untuk melakukan transfer antar dompet.',
        )
        return
      }
      if (!txDestWalletId || txDestWalletId === txWalletId) {
        setErrorMessage('Dompet tujuan harus berbeda dari dompet asal.')
        return
      }
    }

    // Konfirmasi Transaksi Besar (>= Rp 1.000.000)
    if (numericAmount >= 1000000 && !showLargeTxConfirm) {
      setShowLargeTxConfirm(true)
      return
    }

    await executeSubmit(numericAmount)
  }

  const executeSubmit = async (numericAmount) => {
    if (!supabase || !userId || isSaving) return
    setShowLargeTxConfirm(false)
    setIsSaving(true)
    try {
      let resolvedCategoryId = txCategoryId
      if (txType !== 'transfer' && !resolvedCategoryId) {
        const fallbackName = txType === 'income' ? 'Pemasukan' : 'Lainnya'
        const { data: newCat, error: catErr } = await supabase
          .from('categories')
          .insert({
            user_id: userId,
            name: fallbackName,
            type: txType,
          })
          .select('id, name, type')
          .single()
        if (catErr) {
          throw new Error(`Gagal membuat kategori awal: ${catErr.message}`)
        }
        resolvedCategoryId = newCat.id
        setCategories((prev) => [...prev, newCat])
        setTxCategoryId(newCat.id)
      }

      let receiptUrl = isEditMode
        ? editingTransaction?.receipt_url || null
        : null

      if (receiptFile) {
        const compressedBlob = await compressReceiptImage(receiptFile, 1280, 0.75)
        const filePath = `${userId}/${Date.now()}.jpg`
        const { error: uploadErr } = await supabase.storage
          .from('receipts')
          .upload(filePath, compressedBlob, {
            contentType: 'image/jpeg',
            upsert: false,
          })

        if (uploadErr) {
          throw new Error(`Gagal mengunggah struk: ${uploadErr.message}`)
        }

        const { data: publicUrlData } = supabase.storage
          .from('receipts')
          .getPublicUrl(filePath)
        receiptUrl = publicUrlData?.publicUrl || null
      }

      if (isReimburse && !isEditMode && !reimbursePerson.trim()) {
        throw new Error(
          'Isi nama orang ("Ditagihkan ke") untuk mode Talangan / Reimburse.',
        )
      }

      const finalDescription =
        isReimburse && !isEditMode
          ? `Talangan (${reimbursePerson.trim()}): ${txDescription.trim() || 'Talangan'}`
          : txDescription.trim() || null

      const payload =
        txType === 'transfer'
          ? {
              user_id: userId,
              wallet_id: txWalletId,
              category_id: null,
              type: 'transfer',
              amount: numericAmount,
              transaction_date: txDate || getTodayDateString(),
              description: encodeTransferDescription(
                txDestWalletId,
                txDescription,
              ),
              receipt_url: receiptUrl,
              ...getWorkspaceFields(activeWorkspace, true),
            }
          : {
              user_id: userId,
              wallet_id: txWalletId,
              category_id: resolvedCategoryId,
              subcategory_id: txSubCategoryId || null,
              type: txType,
              amount: numericAmount,
              transaction_date: txDate || getTodayDateString(),
              description: finalDescription,
              event_tag: txEventTag.trim() || null,
              items_json: (() => {
                const cleaned = txItems
                  .map((it) => {
                    const cleanAmt = String(it.amount || '').replace(
                      /[^\d-]/g,
                      '',
                    )
                    const numAmt = parseInt(cleanAmt, 10)
                    return {
                      name: (it.name || '').trim(),
                      qty: Math.max(1, Number(it.qty) || 1),
                      amount: Number.isNaN(numAmt) ? 0 : numAmt,
                    }
                  })
                  .filter((it) => it.name)
                return cleaned.length > 0 ? cleaned : null
              })(),
              receipt_url: receiptUrl,
              ...getWorkspaceFields(activeWorkspace, true),
            }

      if (isEditMode) {
        const { error: updateErr } = await supabase
          .from('transactions')
          .update(payload)
          .eq('id', editingTransaction.id)
        if (updateErr) throw updateErr

        onSaved?.('Transaksi berhasil diperbarui!')
        onClose()
        return
      }

      // ==================== TRANSFER (SAMA RUANG / LINTAS RUANG + CICIL UTANG) ====================
      if (txType === 'transfer' && !isEditMode) {
        const destGroup = otherSpaceWalletGroups.find((g) =>
          g.wallets.some((w) => w.id === txDestWalletId),
        )
        const destWallet = destGroup
          ? destGroup.wallets.find((w) => w.id === txDestWalletId)
          : wallets.find((w) => w.id === txDestWalletId)
        const srcWallet = wallets.find((w) => w.id === txWalletId)

        if (!destWallet) {
          throw new Error('Dompet tujuan tidak ditemukan.')
        }

        let selectedDebt = null
        let debtPayAmt = 0
        if (transferPayDebt) {
          selectedDebt = activeUnpaidDebts.find((d) => d.id === transferDebtId)
          if (!selectedDebt) {
            throw new Error('Pilih catatan utang yang ingin dicicil.')
          }
          const remainingDebt = Math.max(
            0,
            (Number(selectedDebt.amount) || 0) -
              (Number(selectedDebt.paid_amount) || 0),
          )
          debtPayAmt = Number(transferDebtAmount) || 0
          if (debtPayAmt <= 0) {
            throw new Error('Nominal cicilan utang harus lebih dari 0.')
          }
          if (debtPayAmt > numericAmount) {
            throw new Error(
              'Nominal cicilan utang tidak boleh melebihi Nominal Total Transfer.',
            )
          }
          if (debtPayAmt > remainingDebt) {
            throw new Error(
              `Nominal cicilan tidak boleh melebihi sisa utang (${formatRupiah(remainingDebt)}).`,
            )
          }
        }

        const regularTransferAmt = Math.max(0, numericAmount - debtPayAmt)
        const debtDetailText =
          transferPayDebt && selectedDebt
            ? regularTransferAmt > 0
              ? `Setor ${formatRupiah(regularTransferAmt)} + Cicil Utang (${selectedDebt.person_name}) ${formatRupiah(debtPayAmt)}`
              : `Cicil Utang (${selectedDebt.person_name}) ${formatRupiah(debtPayAmt)}`
            : ''
        const userNote = txDescription.trim()
        const extraSuffix = [userNote, debtDetailText]
          .filter(Boolean)
          .join(' • ')

        let insertedTxId = null

        if (destGroup) {
          // 1. Transfer Lintas Ruang: 1 keluar di ruang asal + 1 masuk di ruang tujuan
          const sourceSpaceLabel = activeWorkspace?.id
            ? `Ruang Bersama (${activeWorkspace.name})`
            : 'Ruang Pribadi'
          const destSpaceLabel = destGroup.spaceId
            ? `Ruang Bersama (${destGroup.spaceName})`
            : 'Ruang Pribadi'

          const outDesc = `Transfer ke ${destSpaceLabel} - ${destWallet.name}${extraSuffix ? ` • ${extraSuffix}` : ''}`
          const inDesc = `Transfer dari ${sourceSpaceLabel} - ${srcWallet?.name || 'Dompet'}${extraSuffix ? ` • ${extraSuffix}` : ''}`

          const crossMeta = {
            is_cross_workspace: true,
            title: userNote || `Transfer ke ${destWallet.name}`,
            from_wallet_name: srcWallet?.name || 'Dompet Asal',
            to_wallet_id: destWallet.id,
            to_wallet_name: destWallet.name,
            to_workspace_name: destGroup.spaceId
              ? `Ruang Bersama: ${destGroup.spaceName}`
              : 'Ruang Pribadi',
            transfer_regular_amount: regularTransferAmt,
            debt_payment_amount:
              transferPayDebt && selectedDebt ? debtPayAmt : 0,
            debt_name:
              transferPayDebt && selectedDebt
                ? selectedDebt.person_name
                : null,
            debt_is_paid_off:
              transferPayDebt && selectedDebt && debtPayAmt > 0
                ? (Number(selectedDebt.paid_amount) || 0) + debtPayAmt >=
                  (Number(selectedDebt.amount) || 0)
                : false,
          }

          const { data: outTx, error: outErr } = await supabase
            .from('transactions')
            .insert({
              user_id: userId,
              wallet_id: txWalletId,
              category_id: null,
              type: 'expense',
              amount: numericAmount,
              transaction_date: txDate || getTodayDateString(),
              description: outDesc,
              metadata: crossMeta,
              receipt_url: receiptUrl,
              ...getWorkspaceFields(activeWorkspace, true),
            })
            .select('id')
            .single()
          if (outErr) throw outErr
          insertedTxId = outTx?.id || null

          const { error: inErr } = await supabase.from('transactions').insert({
            user_id: userId,
            wallet_id: destWallet.id,
            category_id: null,
            type: 'income',
            amount: numericAmount,
            transaction_date: txDate || getTodayDateString(),
            description: inDesc,
            metadata: crossMeta,
            receipt_url: receiptUrl,
            workspace_id: destGroup.spaceId || null,
            created_by_name: destGroup.spaceId
              ? destGroup.displayName || null
              : null,
          })
          if (inErr) throw inErr
        } else {
          // 2. Transfer dalam Ruang yang Sama (normal)
          const { data: sameTx, error: sameErr } = await supabase
            .from('transactions')
            .insert({
              user_id: userId,
              wallet_id: txWalletId,
              category_id: null,
              type: 'transfer',
              amount: numericAmount,
              transaction_date: txDate || getTodayDateString(),
              description: encodeTransferDescription(
                txDestWalletId,
                extraSuffix || txDescription,
              ),
              receipt_url: receiptUrl,
              ...getWorkspaceFields(activeWorkspace, true),
            })
            .select('id')
            .single()
          if (sameErr) throw sameErr
          insertedTxId = sameTx?.id || null
        }

        // 3. Jika Sekaligus Cicil Utang aktif -> kurangi sisa utang TANPA potong dompet lagi
        if (transferPayDebt && selectedDebt && debtPayAmt > 0) {
          const nextPaid = (Number(selectedDebt.paid_amount) || 0) + debtPayAmt
          const nextStatus =
            nextPaid >= (Number(selectedDebt.amount) || 0) ? 'paid' : 'unpaid'

          const { error: debtUpdErr } = await supabase
            .from('debts')
            .update({ paid_amount: nextPaid, status: nextStatus })
            .eq('id', selectedDebt.id)
          if (debtUpdErr) throw debtUpdErr

          // Catat riwayat cicilan (best-effort)
          try {
            await supabase.from('debt_payments').insert({
              debt_id: selectedDebt.id,
              amount: debtPayAmt,
              wallet_id: txWalletId,
              transaction_id: insertedTxId,
              payment_date: txDate || getTodayDateString(),
              notes: destGroup
                ? `Via Transfer Lintas Ruang ke ${destWallet.name}`
                : `Via Transfer ke ${destWallet.name}`,
            })
          } catch {
            // abaikan jika tabel debt_payments tidak tersedia
          }
        }

        onTransactionCreated?.({
          id: insertedTxId,
          amount: numericAmount,
          type: 'transfer',
        })
        onSaved?.(
          destGroup
            ? transferPayDebt
              ? 'Transfer lintas ruang & cicilan utang berhasil dicatat!'
              : 'Transfer lintas ruang berhasil dicatat!'
            : transferPayDebt
              ? 'Transfer & cicilan utang berhasil dicatat!'
              : 'Transfer berhasil dicatat!',
        )

        if (destGroup) {
          // Non-blocking Web Push ke anggota lain di Ruang Bersama tujuan
          if (destGroup.spaceId) {
            const pushBodyDetail = debtDetailText
              ? ` (${debtDetailText})`
              : ''
            fetch('/api/push/notify-workspace', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                workspace_id: destGroup.spaceId,
                sender_user_id: userId,
                title: `💰 Masuk ke ${destWallet.name}`,
                body: `${userNote || 'Transfer Lintas Ruang'} sebesar ${formatRupiah(numericAmount)}${pushBodyDetail}.`,
                url: '/',
              }),
            }).catch(() => {})
          }

          // Hitung saldo terkini dompet tujuan (best-effort)
          let destBalanceAfter = null
          try {
            const [{ data: wRow }, { data: wTxs }] = await Promise.all([
              supabase
                .from('wallets')
                .select('initial_balance')
                .eq('id', destWallet.id)
                .single(),
              supabase
                .from('transactions')
                .select('type, amount, wallet_id, description')
                .eq('wallet_id', destWallet.id),
            ])
            let bal = Number(wRow?.initial_balance) || 0
            ;(wTxs || []).forEach((t) => {
              const a = Number(t.amount) || 0
              if (t.type === 'income') bal += a
              else if (t.type === 'expense' || t.type === 'transfer') bal -= a
            })
            destBalanceAfter = bal
          } catch {
            // abaikan jika tidak bisa dihitung
          }

          setReceiptData({
            title: userNote || `Transfer ke ${destWallet.name}`,
            type: 'cross_transfer',
            date: txDate || getTodayDateString(),
            amount: numericAmount,
            fromWallet: srcWallet?.name || 'Dompet Asal',
            toWallet: destWallet.name,
            toSpaceName: destGroup.spaceId
              ? `Ruang Bersama: ${destGroup.spaceName}`
              : 'Ruang Pribadi',
            destBalanceAfter,
            debtBreakdown:
              transferPayDebt && selectedDebt && debtPayAmt > 0
                ? {
                    regularAmount: regularTransferAmt,
                    debtAmount: debtPayAmt,
                    debtPerson: selectedDebt.person_name,
                    isDebtPaidOff:
                      (Number(selectedDebt.paid_amount) || 0) + debtPayAmt >=
                      (Number(selectedDebt.amount) || 0),
                  }
                : null,
          })
          return
        }

        onClose()
        return
      }

      const { data: insertedTx, error } = await supabase
        .from('transactions')
        .insert(payload)
        .select('id')
        .single()
      if (error) throw error

      // Non-blocking Web Push ke anggota lain jika transaksi baru di Ruang Bersama
      if (activeWorkspace?.id) {
        const wName =
          wallets.find((w) => w.id === txWalletId)?.name || 'Dompet'
        const isInc = txType === 'income'
        fetch('/api/push/notify-workspace', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            workspace_id: activeWorkspace.id,
            sender_user_id: userId,
            title: isInc
              ? `💰 Masuk ke ${wName}`
              : `💸 Pengeluaran di ${wName}`,
            body: `${finalDescription || (isInc ? 'Pemasukan' : 'Pengeluaran')} sebesar ${formatRupiah(numericAmount)}.`,
            url: '/',
          }),
        }).catch(() => {})
      }

      // Jika Mode Reimburse / Talangan aktif, otomatis buat catatan Piutang di tabel debts
      if (isReimburse && reimbursePerson.trim()) {
        const { error: reimburseDebtErr } = await supabase.from('debts').insert({
          user_id: userId,
          type: 'piutang',
          person_name: reimbursePerson.trim(),
          amount: numericAmount,
          paid_amount: 0,
          source_wallet_id: txWalletId || null,
          description: `Talangan: ${txDescription.trim() || 'Talangan'}`,
          due_date: null,
          status: 'unpaid',
          ...getWorkspaceFields(activeWorkspace),
        })
        if (reimburseDebtErr) throw reimburseDebtErr
      }

      // Jika Patungan / Split Bill aktif pada Pengeluaran, otomatis catat piutang ke tabel debts
      if (txType === 'expense' && isSplitBill) {
        const validFriends = splitFriends.filter(
          (f) => f.name.trim() && Number(f.amount) > 0,
        )
        if (validFriends.length > 0) {
          const catName =
            categories.find((c) => c.id === resolvedCategoryId)?.name ||
            'Patungan'
          const baseDesc = txDescription.trim() || catName
          const debtPayloads = validFriends.map((f) => ({
            user_id: userId,
            type: 'piutang',
            person_name: f.name.trim(),
            amount: Number(f.amount),
            description: `Patungan: ${baseDesc}`,
            status: 'unpaid',
            ...getWorkspaceFields(activeWorkspace),
          }))
          const { error: debtErr } = await supabase
            .from('debts')
            .insert(debtPayloads)
          if (debtErr) throw debtErr
        }
      }

      if (txType === 'expense' && resolvedCategoryId) {
        await checkBudgetThreshold(resolvedCategoryId)
      }

      onSaved?.()
      onTransactionCreated?.({
        id: insertedTx?.id,
        amount: numericAmount,
        type: txType,
      })
      onClose()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menyimpan transaksi.')
    } finally {
      setIsSaving(false)
    }
  }

  if (!isOpen) return null

  if (receiptData) {
    return (
      <TransactionReceiptModal
        isOpen={true}
        onClose={() => {
          setReceiptData(null)
          onClose()
        }}
        receipt={receiptData}
      />
    )
  }

  const needsSetup =
    wallets.length === 0 || (txType !== 'transfer' && categories.length === 0)

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="global-tx-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl safe-area-bottom">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3
            id="global-tx-modal-title"
            className="text-base font-bold text-slate-900 dark:text-white"
          >
            {isEditMode ? 'Edit Transaksi' : 'Catat Transaksi'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal transaksi"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {isLoadingMeta ? (
          <div className="flex flex-col items-center justify-center py-10 text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
            <p className="mt-2 text-xs">Menyiapkan form...</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{errorMessage}</span>
              </div>
            )}

            {needsSetup && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                Belum ada dompet atau kategori. Silakan buka tab Keuangan dan
                klik &quot;Buat Dompet &amp; Kategori Awal&quot; terlebih dahulu.
              </div>
            )}

            {/* Toggle 4 Tipe: Pengeluaran / Talangan / Pemasukan / Transfer */}
            <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => {
                  setIsReimburse(false)
                  handleTypeChange('expense')
                }}
                className={`rounded-lg py-2 text-[11px] font-semibold transition ${
                  txType === 'expense' && !isReimburse
                    ? 'bg-rose-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                Keluar
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsReimburse(true)
                  handleTypeChange('expense')
                }}
                className={`rounded-lg py-2 text-[11px] font-semibold transition ${
                  txType === 'expense' && isReimburse
                    ? 'bg-amber-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                Talangan
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsReimburse(false)
                  handleTypeChange('income')
                }}
                className={`rounded-lg py-2 text-[11px] font-semibold transition ${
                  txType === 'income'
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                Masuk
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsReimburse(false)
                  handleTypeChange('transfer')
                }}
                className={`inline-flex items-center justify-center gap-1 rounded-lg py-2 text-[11px] font-semibold transition ${
                  txType === 'transfer'
                    ? 'bg-sky-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                <ArrowLeftRight className="h-3 w-3" />
                <span>Transfer</span>
              </button>
            </div>

            {/* Input Nama Orang khusus Mode Talangan / Reimburse */}
            {isReimburse && !isEditMode && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3 dark:border-amber-500/30 dark:bg-amber-500/10">
                <label className="mb-1 block text-xs font-bold text-amber-800 dark:text-amber-300">
                  Ditagihkan ke / Nama Orang{' '}
                  <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={reimbursePerson}
                  onChange={(e) => setReimbursePerson(e.target.value)}
                  placeholder="Contoh: Andi, Budi, Ibu"
                  className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-amber-500 focus:outline-none dark:border-amber-500/30 dark:bg-slate-900 dark:text-slate-100"
                />
                <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300/80">
                  Otomatis potong saldo dompet sumber &amp; buat catatan Piutang
                  di menu Utang/Piutang.
                </p>
              </div>
            )}

            {/* Tombol Scan Struk (AI): Kamera Belakang & Galeri */}
            {txType !== 'transfer' && (
              <div className="space-y-2">
                {isScanning ? (
                  <div className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Membaca struk dengan AI...</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    <label
                      onPointerDown={() => markPickerActive()}
                      className="col-span-2 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-600 px-3.5 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 active:scale-[0.99] dark:border-emerald-500/40 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                    >
                      <Camera className="h-4 w-4" />
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Foto Struk (AI)</span>
                      <input
                        id="scan-receipt-camera-input"
                        type="file"
                        accept="image/*"
                        capture="environment"
                        disabled={isScanning || isSaving}
                        onClick={() => markPickerActive()}
                        onChange={handleScanReceipt}
                        className="hidden"
                      />
                    </label>

                    <label
                      onPointerDown={() => markPickerActive()}
                      className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 active:scale-[0.99] dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <ImageIcon className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                      <span>Galeri</span>
                      <input
                        id="scan-receipt-gallery-input"
                        type="file"
                        accept="image/*"
                        disabled={isScanning || isSaving}
                        onClick={() => markPickerActive()}
                        onChange={handleScanReceipt}
                        className="hidden"
                      />
                    </label>
                  </div>
                )}

                {scanNotice && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-medium text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                    {scanNotice}
                  </div>
                )}

                {/* AI Magic Input (Teks Bebas / Dikte Suara) */}
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-700/70 dark:bg-slate-800/50">
                  <div className="flex items-center gap-1.5">
                    <input
                      id="magic-input-text"
                      type="text"
                      value={magicText}
                      onChange={(e) => setMagicText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          handleMagicParse()
                        }
                      }}
                      placeholder='Ketik / dikte: "Ngopi 18rb & bensin 30rb pakai Cash"'
                      className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    {isSpeechSupported && (
                      <button
                        type="button"
                        onClick={handleVoiceDictation}
                        aria-label="Dikte suara"
                        title="Dikte suara (id-ID)"
                        className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition ${
                          isListening
                            ? 'border-rose-500 bg-rose-500 text-white animate-pulse'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        {isListening ? (
                          <MicOff className="h-3.5 w-3.5" />
                        ) : (
                          <Mic className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleMagicParse}
                      disabled={isParsingMagic || !magicText.trim()}
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-2.5 text-[11px] font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                    >
                      {isParsingMagic ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Wand2 className="h-3.5 w-3.5" />
                      )}
                      <span>Proses AI</span>
                    </button>
                  </div>

                  {/* Preview jika AI mendeteksi > 1 transaksi */}
                  {multiParsedItems.length > 1 && (
                    <div className="mt-2.5 space-y-2 border-t border-slate-200 pt-2.5 dark:border-slate-700">
                      <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        Terdeteksi {multiParsedItems.length} transaksi:
                      </p>
                      <div className="space-y-1.5">
                        {multiParsedItems.map((item) => (
                          <div
                            key={item._key}
                            className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 text-[11px] dark:bg-slate-900"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-slate-800 dark:text-slate-100">
                                {item.notes || item.category_label}
                              </p>
                              <p className="text-[10px] text-slate-400">
                                {item.category_label} • {item.wallet_label}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 font-bold ${
                                item.type === 'income'
                                  ? 'text-emerald-600'
                                  : 'text-rose-600'
                              }`}
                            >
                              {item.type === 'income' ? '+' : '-'}
                              {formatRupiah(item.amount)}
                            </span>
                          </div>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={handleSaveAllMulti}
                        disabled={isSavingBulk}
                        className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-60"
                      >
                        {isSavingBulk ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <span>
                            Simpan Semua ({multiParsedItems.length} Transaksi)
                          </span>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {!isLoadingMeta && wallets.length === 0 && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-300/80 bg-amber-50 px-3 py-2.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200">
                <span className="font-medium">
                  Belum ada dompet aktif di ruang ini.
                </span>
                <button
                  type="button"
                  disabled={isCreatingQuickWallet}
                  onClick={handleQuickCreateWallet}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-amber-700 disabled:opacity-60"
                >
                  {isCreatingQuickWallet ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Plus className="h-3 w-3" />
                  )}
                  <span>Buat Dompet</span>
                </button>
              </div>
            )}

            {/* 1. Judul / Catatan Transaksi */}
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Judul / Catatan
              </label>
              <input
                type="text"
                value={txDescription}
                onChange={(e) => setTxDescription(e.target.value)}
                placeholder={
                  txType === 'transfer'
                    ? 'Contoh: Tarik tunai ATM / Top up e-wallet'
                    : 'Contoh: Ngopi, Belanja, Servis'
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            {/* 2. Rincian Item / Struk (Opsional & Collapsible, khusus Pengeluaran / Pemasukan) */}
            {txType !== 'transfer' && (
              <div className="space-y-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-700/70 dark:bg-slate-800/50">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Rincian Item / Struk (Opsional)
                  </span>
                  {txItems.length === 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setTxItems([
                          {
                            id: String(Date.now()),
                            name: '',
                            qty: 1,
                            amount: '',
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                    >
                      <Plus className="h-3 w-3" />
                      <span>Tambah Rincian Item</span>
                    </button>
                  )}
                </div>

                {txItems.length > 0 &&
                  (() => {
                    const parseSignedAmt = (val) => {
                      const clean = String(val || '').replace(/[^\d-]/g, '')
                      const n = parseInt(clean, 10)
                      return Number.isNaN(n) ? 0 : n
                    }
                    const itemsSum = txItems.reduce(
                      (sum, it) => sum + parseSignedAmt(it.amount),
                      0,
                    )
                    const hasPricedItem = txItems.some(
                      (it) => parseSignedAmt(it.amount) !== 0,
                    )
                    const updateItemsAndSync = (nextItems) => {
                      setTxItems(nextItems)
                      const nextHasPriced = nextItems.some(
                        (it) => parseSignedAmt(it.amount) !== 0,
                      )
                      if (syncTotalFromItems && nextHasPriced) {
                        const nextSum = nextItems.reduce(
                          (s, it) => s + parseSignedAmt(it.amount),
                          0,
                        )
                        if (nextSum >= 0) {
                          setTxAmount(String(nextSum))
                        }
                      }
                    }

                    return (
                      <div className="space-y-2.5">
                        <div className="space-y-2">
                          {txItems.map((item, idx) => (
                            <div
                              key={item.id}
                              className="flex items-center gap-1.5"
                            >
                              <input
                                type="text"
                                value={item.name}
                                onChange={(e) => {
                                  const next = txItems.map((it, i) =>
                                    i === idx
                                      ? { ...it, name: e.target.value }
                                      : it,
                                  )
                                  setTxItems(next)
                                }}
                                placeholder={`Item ${idx + 1} (misal: Es teh / Diskon)`}
                                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                              />
                              <div className="w-28 shrink-0">
                                <CurrencyInput
                                  value={item.amount}
                                  allowNegative={true}
                                  showTerbilang={false}
                                  onChange={(val) => {
                                    const next = txItems.map((it, i) =>
                                      i === idx ? { ...it, amount: val } : it,
                                    )
                                    updateItemsAndSync(next)
                                  }}
                                  placeholder="Rp (opsional)"
                                  className="w-full rounded-xl border border-slate-200 bg-white px-2 py-2 text-right text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                                />
                              </div>
                              <button
                                type="button"
                                aria-label="Hapus baris item"
                                onClick={() => {
                                  const next = txItems.filter(
                                    (_, i) => i !== idx,
                                  )
                                  updateItemsAndSync(next)
                                }}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-2 dark:border-slate-700/70">
                          <button
                            type="button"
                            onClick={() =>
                              setTxItems((prev) => [
                                ...prev,
                                {
                                  id: `${Date.now()}-${prev.length}`,
                                  name: '',
                                  qty: 1,
                                  amount: '',
                                },
                              ])
                            }
                            className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>Tambah Baris</span>
                          </button>
                          {hasPricedItem && (
                            <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                              Total Item: {formatRupiah(itemsSum)}
                            </span>
                          )}
                        </div>
                      </div>
                    )
                  })()}
              </div>
            )}

            {/* 3. Nominal Total (Smart Total) */}
            {(() => {
              const pricedItems = txItems.filter((it) => {
                const clean = String(it.amount || '').replace(/[^\d-]/g, '')
                const n = parseInt(clean, 10)
                return !Number.isNaN(n) && n !== 0
              })
              const isAutoFromItems =
                txType !== 'transfer' &&
                syncTotalFromItems &&
                pricedItems.length > 0
              return (
                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Nominal Total (Rp)
                    </label>
                    {isAutoFromItems && (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                        Otomatis dari {txItems.length} item
                      </span>
                    )}
                  </div>
                  <CurrencyInput
                    required
                    disabled={isAutoFromItems}
                    value={txAmount}
                    onChange={(val) => setTxAmount(val)}
                    placeholder="Rp. 200.000"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none disabled:opacity-75 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
              )
            })()}

            {txType === 'transfer' ? (
              (() => {
                const allOtherWallets = otherSpaceWalletGroups.flatMap(
                  (g) => g.wallets,
                )
                const destGroup = otherSpaceWalletGroups.find((g) =>
                  g.wallets.some((w) => w.id === txDestWalletId),
                )
                const destWalletObj =
                  wallets.find((w) => w.id === txDestWalletId) ||
                  allOtherWallets.find((w) => w.id === txDestWalletId)
                const sourceSpaceShort = activeWorkspace?.id
                  ? activeWorkspace.name
                  : 'Pribadi'
                const destSpaceShort = destGroup
                  ? destGroup.spaceId
                    ? `Ruang Bersama: ${destGroup.spaceName}`
                    : 'Ruang Pribadi'
                  : null

                const selectedDebtObj = activeUnpaidDebts.find(
                  (d) => d.id === transferDebtId,
                )
                const selectedDebtRemaining = selectedDebtObj
                  ? Math.max(
                      0,
                      (Number(selectedDebtObj.amount) || 0) -
                        (Number(selectedDebtObj.paid_amount) || 0),
                    )
                  : 0
                const totalTxNum = Number(txAmount) || 0
                const debtPayNum = Number(transferDebtAmount) || 0
                const regularTransferNum = Math.max(0, totalTxNum - debtPayNum)

                return (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                          Dompet Asal
                        </label>
                        <div className="flex items-center gap-1.5">
                          {(() => {
                            const sel = wallets.find((w) => w.id === txWalletId)
                            return sel ? (
                              <WalletIcon
                                icon={sel.icon}
                                name={sel.name}
                                size="sm"
                              />
                            ) : null
                          })()}
                          <select
                            required
                            value={txWalletId}
                            onChange={(e) => setTxWalletId(e.target.value)}
                            className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                          >
                            {wallets.map((w) => (
                              <option key={w.id} value={w.id}>
                                {w.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                          Dompet Tujuan
                        </label>
                        <div className="flex items-center gap-1.5">
                          {destWalletObj ? (
                            <WalletIcon
                              icon={destWalletObj.icon}
                              name={destWalletObj.name}
                              size="sm"
                            />
                          ) : null}
                          <select
                            required
                            value={txDestWalletId}
                            onChange={(e) => setTxDestWalletId(e.target.value)}
                            className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                          >
                            <optgroup
                              label={
                                activeWorkspace?.id
                                  ? `Dompet di ${activeWorkspace.name}`
                                  : 'Dompet di Ruang Saat Ini (Pribadi)'
                              }
                            >
                              {wallets
                                .filter((w) => w.id !== txWalletId)
                                .map((w) => (
                                  <option key={w.id} value={w.id}>
                                    {w.name}
                                  </option>
                                ))}
                            </optgroup>
                            {otherSpaceWalletGroups.map((group) => (
                              <optgroup
                                key={group.spaceId || 'personal'}
                                label={
                                  group.spaceId
                                    ? `Ruang Bersama: ${group.spaceName}`
                                    : 'Ruang Pribadi'
                                }
                              >
                                {group.wallets.map((w) => (
                                  <option key={w.id} value={w.id}>
                                    {w.name}
                                  </option>
                                ))}
                              </optgroup>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>

                    {/* Badge Transfer Lintas Ruang */}
                    {destGroup && (
                      <div className="flex items-center gap-2 rounded-xl border border-indigo-200/80 bg-indigo-50/70 px-3 py-2 text-[11px] font-semibold text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200">
                        <ArrowLeftRight className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
                        <span>
                          Transfer Lintas Ruang ({sourceSpaceShort} &rarr;{' '}
                          {destSpaceShort})
                        </span>
                      </div>
                    )}

                    {/* Opsi Sekaligus Potong / Cicil Catatan Utang */}
                    {!isEditMode && activeUnpaidDebts.length > 0 && (
                      <div className="rounded-2xl border border-amber-200/80 bg-amber-50/50 p-3 dark:border-amber-500/30 dark:bg-amber-500/10">
                        <label className="flex cursor-pointer items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900 dark:text-amber-200">
                            Sekaligus potong/cicil catatan Utang
                          </span>
                          <input
                            type="checkbox"
                            checked={transferPayDebt}
                            onChange={(e) => {
                              const checked = e.target.checked
                              setTransferPayDebt(checked)
                              if (checked && !transferDebtId && activeUnpaidDebts[0]) {
                                const first = activeUnpaidDebts[0]
                                const rem = Math.max(
                                  0,
                                  (Number(first.amount) || 0) -
                                    (Number(first.paid_amount) || 0),
                                )
                                setTransferDebtId(first.id)
                                const defaultPay =
                                  totalTxNum > 0
                                    ? Math.min(totalTxNum, rem)
                                    : rem
                                setTransferDebtAmount(
                                  defaultPay > 0 ? String(defaultPay) : '',
                                )
                              }
                            }}
                            className="h-4 w-4 rounded border-slate-300 accent-amber-600"
                          />
                        </label>

                        {transferPayDebt && (
                          <div className="mt-3 space-y-2.5 border-t border-amber-200/60 pt-2.5 dark:border-amber-500/20">
                            <div>
                              <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                                Pilih Catatan Utang Aktif
                              </label>
                              <select
                                required
                                value={transferDebtId}
                                onChange={(e) => {
                                  const nextId = e.target.value
                                  setTransferDebtId(nextId)
                                  const found = activeUnpaidDebts.find(
                                    (d) => d.id === nextId,
                                  )
                                  if (found) {
                                    const rem = Math.max(
                                      0,
                                      (Number(found.amount) || 0) -
                                        (Number(found.paid_amount) || 0),
                                    )
                                    const defaultPay =
                                      totalTxNum > 0
                                        ? Math.min(totalTxNum, rem)
                                        : rem
                                    setTransferDebtAmount(
                                      defaultPay > 0 ? String(defaultPay) : '',
                                    )
                                  }
                                }}
                                className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                              >
                                <option value="">Pilih Utang...</option>
                                {activeUnpaidDebts.map((d) => {
                                  const rem = Math.max(
                                    0,
                                    (Number(d.amount) || 0) -
                                      (Number(d.paid_amount) || 0),
                                  )
                                  return (
                                    <option key={d.id} value={d.id}>
                                      {d.person_name} — Sisa {formatRupiah(rem)}
                                    </option>
                                  )
                                })}
                              </select>
                            </div>

                            <div>
                              <div className="mb-1 flex items-center justify-between gap-2">
                                <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                                  Nominal Cicilan Utang
                                </label>
                                {selectedDebtObj && (
                                  <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                                    Maks: {formatRupiah(selectedDebtRemaining)}
                                  </span>
                                )}
                              </div>
                              <CurrencyInput
                                required
                                value={transferDebtAmount}
                                onChange={(val) => setTransferDebtAmount(val)}
                                placeholder="Rp. 500.000"
                                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                              />
                            </div>

                            {debtPayNum > 0 &&
                              totalTxNum > 0 &&
                              debtPayNum < totalTxNum && (
                                <div className="rounded-xl bg-white/80 px-3 py-2 text-[11px] font-medium text-slate-700 dark:bg-slate-900/70 dark:text-slate-200">
                                  <strong>Rincian:</strong> Setor/Transfer Biasa{' '}
                                  <span className="font-bold text-emerald-700 dark:text-emerald-300">
                                    {formatRupiah(regularTransferNum)}
                                  </span>{' '}
                                  + Cicilan Utang{' '}
                                  <span className="font-bold text-amber-700 dark:text-amber-300">
                                    {formatRupiah(debtPayNum)}
                                  </span>
                                </div>
                              )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })()
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Dompet
                  </label>
                  <div className="flex items-center gap-1.5">
                    {(() => {
                      const sel = wallets.find((w) => w.id === txWalletId)
                      return sel ? (
                        <WalletIcon icon={sel.icon} name={sel.name} size="sm" />
                      ) : null
                    })()}
                    <select
                      required
                      value={txWalletId}
                      onChange={(e) => setTxWalletId(e.target.value)}
                      className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                    >
                      {wallets.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Kategori Utama
                  </label>
                  <select
                    required
                    value={txCategoryId}
                    onChange={(e) => {
                      setTxCategoryId(e.target.value)
                      setTxSubCategoryId('')
                      setIsAddingSubCat(false)
                      setNewSubCatName('')
                      setSubCatError('')
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    {filteredCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Cascading Sub-Kategori (Opsional) + Tambah Inline */}
                {txCategoryId && (
                  <div className="col-span-2">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Sub-Kategori{' '}
                        <span className="font-normal text-slate-400">
                          (Opsional)
                        </span>
                      </label>
                      {!isAddingSubCat && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsAddingSubCat(true)
                            setSubCatError('')
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                        >
                          <Plus className="h-3 w-3" />
                          <span>Tambah Sub-kategori</span>
                        </button>
                      )}
                    </div>

                    <select
                      value={txSubCategoryId}
                      onChange={(e) => setTxSubCategoryId(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <option value="">— Tanpa Sub-Kategori —</option>
                      {subCategories.map((sc) => (
                        <option key={sc.id} value={sc.id}>
                          {sc.name}
                        </option>
                      ))}
                    </select>

                    {isAddingSubCat && (
                      <div className="mt-2 rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-2.5 dark:border-emerald-500/30 dark:bg-emerald-500/10">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={newSubCatName}
                            onChange={(e) => {
                              setNewSubCatName(e.target.value)
                              if (subCatError) setSubCatError('')
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault()
                                handleAddInlineSubCategory()
                              }
                            }}
                            placeholder="Nama sub-kategori baru..."
                            className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          />
                          <button
                            type="button"
                            disabled={isSavingSubCat}
                            onClick={handleAddInlineSubCategory}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-60"
                          >
                            {isSavingSubCat ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <span>Simpan</span>
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={isSavingSubCat}
                            onClick={() => {
                              setIsAddingSubCat(false)
                              setNewSubCatName('')
                              setSubCatError('')
                            }}
                            className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                          >
                            Batal
                          </button>
                        </div>
                        {subCatError && (
                          <p className="mt-1.5 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                            {subCatError}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Tanggal
              </label>
              <input
                type="date"
                required
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
              />
            </div>

            {txType !== 'transfer' && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Tag / Label Acara (Opsional)
                </label>
                <input
                  type="text"
                  list="tx-event-tag-suggestions"
                  value={txEventTag}
                  onChange={(e) => setTxEventTag(e.target.value)}
                  placeholder="Contoh: Bakar-Bakar 2027, Liburan"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                <datalist id="tx-event-tag-suggestions">
                  {existingEventTags.map((tag) => (
                    <option key={tag} value={tag} />
                  ))}
                </datalist>
                {existingEventTags.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {existingEventTags.slice(0, 6).map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setTxEventTag(tag)}
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                          txEventTag.trim().toLowerCase() === tag.toLowerCase()
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-indigo-500/20 dark:hover:text-indigo-300'
                        }`}
                      >
                        #{tag}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Opsi Patungan / Split Bill khusus Pengeluaran */}
            {txType === 'expense' && (
              <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-700/70 dark:bg-slate-800/50">
                <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={isSplitBill}
                    onChange={(e) => setIsSplitBill(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  <Users className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                  <span>Patungan / Split Bill (Catat sisa sebagai Piutang)</span>
                </label>

                {isSplitBill && (
                  <div className="space-y-2.5 pt-1">
                    <div className="flex items-end gap-2">
                      <div className="flex-1">
                        <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                          Porsi Saya (Rp)
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={myShareAmount}
                          onChange={(e) => setMyShareAmount(e.target.value)}
                          placeholder="0"
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const total = Number(txAmount) || 0
                          const count = 1 + splitFriends.length
                          if (total <= 0 || count <= 1) return
                          const perPerson = Math.round(total / count)
                          setMyShareAmount(String(perPerson))
                          setSplitFriends((prev) =>
                            prev.map((f) => ({
                              ...f,
                              amount: String(perPerson),
                            })),
                          )
                        }}
                        className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-[11px] font-semibold text-sky-700 hover:bg-sky-100 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300"
                      >
                        Bagi Rata
                      </button>
                    </div>

                    <div className="space-y-2">
                      <p className="text-[11px] font-semibold text-slate-500">
                        Bagian Teman (otomatis masuk Piutang):
                      </p>
                      {splitFriends.map((friend, idx) => (
                        <div key={friend.id} className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={friend.name}
                            onChange={(e) =>
                              setSplitFriends((prev) =>
                                prev.map((f, i) =>
                                  i === idx ? { ...f, name: e.target.value } : f,
                                ),
                              )
                            }
                            placeholder={`Nama teman ${idx + 1}`}
                            className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                          />
                          <input
                            type="number"
                            min="0"
                            value={friend.amount}
                            onChange={(e) =>
                              setSplitFriends((prev) =>
                                prev.map((f, i) =>
                                  i === idx
                                    ? { ...f, amount: e.target.value }
                                    : f,
                                ),
                              )
                            }
                            placeholder="Rp"
                            className="w-24 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
                          />
                          {splitFriends.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setSplitFriends((prev) =>
                                  prev.filter((_, i) => i !== idx),
                                )
                              }
                              aria-label="Hapus teman"
                              className="rounded-lg p-1.5 text-slate-400 hover:text-rose-600"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      ))}

                      <button
                        type="button"
                        onClick={() =>
                          setSplitFriends((prev) => [
                            ...prev,
                            { id: String(Date.now()), name: '', amount: '' },
                          ])
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-300"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Tambah Teman</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Lampiran Foto Struk */}
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Foto Struk (Opsional)
              </label>
              {receiptPreview ? (
                <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-2">
                  <img
                    src={receiptPreview}
                    alt="Preview struk"
                    className="max-h-40 w-full rounded-lg object-contain"
                  />
                  <button
                    type="button"
                    onClick={clearReceipt}
                    aria-label="Hapus foto struk"
                    className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white shadow-xs hover:bg-rose-700"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Hapus</span>
                  </button>
                  {receiptFile && txType !== 'transfer' && (
                    <button
                      type="button"
                      disabled={isScanning}
                      onClick={async () => {
                        if (!receiptFile || isScanning) return
                        setIsScanning(true)
                        setErrorMessage('')
                        setScanNotice('')
                        try {
                          const compressedBlob = await compressReceiptImage(
                            receiptFile,
                            1280,
                            0.75,
                          )
                          const imageBase64 = await new Promise(
                            (resolve, reject) => {
                              const reader = new FileReader()
                              reader.onloadend = () => resolve(reader.result)
                              reader.onerror = () =>
                                reject(
                                  new Error('Gagal membaca file foto nota.'),
                                )
                              reader.readAsDataURL(compressedBlob)
                            },
                          )
                          const res = await fetch('/api/ai/scan-receipt', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                              imageBase64,
                              mimeType: 'image/jpeg',
                            }),
                          })
                          const data = await res.json().catch(() => ({}))
                          if (!res.ok) {
                            throw new Error(
                              data?.error ||
                                `Gagal memindai nota (status ${res.status}).`,
                            )
                          }
                          if (data.merchant) {
                            setTxDescription(`Belanja ${data.merchant}`)
                          }
                          if (data.date) {
                            setTxDate(data.date)
                          }
                          if (Number(data.total) > 0) {
                            setTxAmount(String(Math.round(Number(data.total))))
                          }
                          if (Array.isArray(data.items) && data.items.length > 0) {
                            setTxItems(
                              data.items.map((it, idx) => ({
                                id: `ocr-${Date.now()}-${idx}`,
                                name: it.name || '',
                                qty: Math.max(1, Number(it.qty) || 1),
                                amount: String(
                                  Math.round(Number(it.price ?? it.amount) || 0),
                                ),
                              })),
                            )
                            if (Number(data.total) > 0) {
                              setSyncTotalFromItems(false)
                            }
                          }
                          setScanNotice(
                            Number(data.total) > 0
                              ? `Nota berhasil dibaca AI (${data.items?.length || 0} item)! Periksa kembali sebelum menyimpan.`
                              : 'Foto nota tidak terbaca jelas. Silakan lengkapi secara manual.',
                          )
                        } catch (err) {
                          setErrorMessage(
                            err?.message ||
                              'Gagal memindai foto nota dengan AI. Silakan coba lagi atau isi manual.',
                          )
                        } finally {
                          setIsScanning(false)
                        }
                      }}
                      className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-500 disabled:opacity-60"
                    >
                      {isScanning ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          <span>Membaca Nota dengan AI...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>Scan Otomatis dengan AI</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              ) : (
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3.5 py-3 text-xs font-medium text-slate-600 transition hover:border-slate-400 hover:bg-slate-100">
                  <Camera className="h-4 w-4 text-slate-400" />
                  <span>Pilih atau Ambil Foto Struk</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              )}
            </div>

            {/* Pratinjau Perubahan Saldo Live */}
            {(() => {
              const numericAmount = Number(txAmount) || 0
              const srcWallet = wallets.find((w) => w.id === txWalletId)
              if (!srcWallet || numericAmount <= 0) return null
              const srcBefore =
                walletBalances.get(srcWallet.id) ??
                (Number(srcWallet.initial_balance) || 0)
              const srcAfter =
                txType === 'income'
                  ? srcBefore + numericAmount
                  : srcBefore - numericAmount
              const isNegative = srcAfter < 0

              const destWallet =
                txType === 'transfer'
                  ? wallets.find((w) => w.id === txDestWalletId)
                  : null
              const destBefore = destWallet
                ? walletBalances.get(destWallet.id) ??
                  (Number(destWallet.initial_balance) || 0)
                : 0
              const destAfter = destBefore + numericAmount

              return (
                <div
                  className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                    isNegative
                      ? 'border-rose-300 bg-rose-50/80 text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200'
                      : 'border-slate-200/80 bg-slate-50 text-slate-700 dark:border-slate-700/80 dark:bg-slate-800/60 dark:text-slate-200'
                  }`}
                >
                  <p className="text-[11px] font-semibold opacity-75">
                    Pratinjau Perubahan Saldo
                  </p>
                  <p className="mt-0.5 font-medium">
                    Saldo <strong>{srcWallet.name}</strong>:{' '}
                    {formatRupiah(srcBefore)} &rarr;{' '}
                    <strong
                      className={
                        isNegative
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }
                    >
                      {formatRupiah(srcAfter)}
                    </strong>
                  </p>
                  {destWallet && (
                    <p className="mt-0.5 font-medium">
                      Saldo <strong>{destWallet.name}</strong>:{' '}
                      {formatRupiah(destBefore)} &rarr;{' '}
                      <strong className="text-emerald-600 dark:text-emerald-400">
                        {formatRupiah(destAfter)}
                      </strong>
                    </p>
                  )}
                </div>
              )
            })()}

            <button
              type="submit"
              disabled={isSaving || needsSetup}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              {isSaving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>
                    {receiptFile ? 'Mengunggah & Menyimpan...' : 'Menyimpan...'}
                  </span>
                </>
              ) : (
                <span>
                  {isEditMode
                    ? 'Simpan Perubahan'
                    : txType === 'transfer'
                      ? 'Simpan Transfer'
                      : 'Simpan Transaksi'}
                </span>
              )}
            </button>
          </form>
        )}
      </div>

      {/* Modal Konfirmasi Transaksi Besar (>= Rp 1.000.000) */}
      {showLargeTxConfirm && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowLargeTxConfirm(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Konfirmasi Transaksi Besar
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Nominal transaksi ini &ge; Rp 1.000.000. Pastikan detail berikut
              sudah benar sebelum menyimpan:
            </p>
            <div className="mt-3.5 space-y-1.5 rounded-2xl border border-slate-200/80 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/60">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">
                  Dompet
                </span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {wallets.find((w) => w.id === txWalletId)?.name || '-'}
                  {txType === 'transfer'
                    ? ` → ${wallets.find((w) => w.id === txDestWalletId)?.name || '-'}`
                    : ''}
                </span>
              </div>
              {txType !== 'transfer' && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">
                    Kategori
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {categories.find((c) => c.id === txCategoryId)?.name ||
                      'Otomatis'}
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">
                  Nominal
                </span>
                <span className="font-bold text-rose-600 dark:text-rose-400">
                  {formatRupiah(Number(txAmount) || 0)}
                </span>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowLargeTxConfirm(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Periksa Lagi
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => executeSubmit(Number(txAmount))}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                Ya, Simpan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
