import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Contact,
  Copy,
  Edit3,
  Loader2,
  MessageCircle,
  Plus,
  Share2,
  Split,
  Trash2,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import {
  formatNumberInput,
  formatRupiah,
  getTodayDateString,
  parseTransferDescription,
} from '../lib/format'
import {
  applyWorkspaceScope,
  getWorkspaceFields,
  useWorkspace,
} from '../context/WorkspaceContext'
import { supabase } from '../lib/supabase'
import SubscriptionIcon, {
  SUBSCRIPTION_ICON_CATEGORIES,
  SUBSCRIPTION_ICON_PRESETS,
  detectSubscriptionIcon,
  resolveSubscriptionIconKey,
} from './SubscriptionIcon'
import ConfirmDeleteModal from './ConfirmDeleteModal'
import WalletIcon from './WalletIcon'

const CHAT_PRESETS = {
  santai: {
    label: 'Santai',
    emoji: '😊',
    template:
      'Halo {nama}! Udah masuk waktunya patungan {layanan} bulan {bulan} nih 😄 Totalnya Rp {nominal}, jatuh tempo tgl {tanggal}. Boleh langsung transfer ke {rekening} ya. Makasih banyak!',
  },
  sopan: {
    label: 'Sopan',
    emoji: '🙏',
    template:
      'Halo {nama}, izin mengingatkan untuk iuran patungan {layanan} bulan {bulan} sebesar Rp {nominal} (jatuh tempo tanggal {tanggal}). Pembayaran dapat ditransfer ke {rekening}. Terima kasih banyak atas kerja samanya 🙏',
  },
  bercanda: {
    label: 'Bercanda',
    emoji: '😂',
    template:
      'Pssst {nama}! Iklan {layanan} udah ngintip-ngintip nih 👀 Biar tetep bebas iklan di bulan {bulan}, yuk setor patungan Rp {nominal} sebelum tgl {tanggal} ke {rekening} 😂 Makasih ya bosku!',
  },
}

const CARD_STYLE_OPTIONS = [
  { id: 'default', label: 'Default' },
  { id: 'santai', label: 'Santai' },
  { id: 'sopan', label: 'Sopan' },
  { id: 'bercanda', label: 'Bercanda' },
]

const DEFAULT_CHAT_TEMPLATE = CHAT_PRESETS.santai.template

const TEMPLATE_VARS = [
  '{nama}',
  '{layanan}',
  '{bulan}',
  '{nominal}',
  '{tanggal}',
  '{rekening}',
]

function getCurrentMonthKey() {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}

function shiftMonthKey(monthKey, delta) {
  const [y, m] = monthKey.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function formatMonthLabel(monthKey) {
  const [y, m] = monthKey.split('-').map(Number)
  const d = new Date(y, (m || 1) - 1, 1)
  return new Intl.DateTimeFormat('id-ID', {
    month: 'long',
    year: 'numeric',
  }).format(d)
}

function normalizeWhatsAppNumber(raw) {
  if (!raw) return ''
  const digits = String(raw).replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('0')) return `62${digits.slice(1)}`
  if (digits.startsWith('8')) return `62${digits}`
  return digits
}

/**
 * Menormalisasi nomor telepon dari kontak HP / hasil paste ke format standar 08...
 */
function normalizePhoneNumber(rawPhone) {
  if (!rawPhone) return ''
  const digits = String(rawPhone).replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('62')) return `0${digits.slice(2)}`
  if (digits.startsWith('8')) return `0${digits}`
  return digits
}

const isContactPickerSupported =
  typeof navigator !== 'undefined' &&
  typeof window !== 'undefined' &&
  'contacts' in navigator &&
  'ContactsManager' in window

function buildPersonalMessage(
  sub,
  member,
  billingMonth,
  styleKey = 'default',
) {
  const presetTemplate = CHAT_PRESETS[styleKey]?.template
  const template =
    presetTemplate || sub.chat_template?.trim() || DEFAULT_CHAT_TEMPLATE
  const bulanLabel = formatMonthLabel(billingMonth)
  const formattedRupiah = formatRupiah(member.share_amount || 0)
  const tanggalLabel = `${sub.billing_day || 1} ${bulanLabel}`
  const rekeningLabel = sub.payment_info?.trim() || '-'

  return template
    .replaceAll('{nama}', member.member_name || '')
    .replaceAll('{layanan}', sub.name || '')
    .replaceAll('{bulan}', bulanLabel)
    .replace(/Rp\s*\{nominal\}/gi, formattedRupiah)
    .replaceAll('{nominal}', formattedRupiah)
    .replaceAll('{tanggal}', tanggalLabel)
    .replaceAll('{rekening}', rekeningLabel)
}

const SHORT_MONTHS_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
]

function addMonthsToYm(ymStr, offset) {
  const [y, m] = String(ymStr || '').split('-').map(Number)
  if (!y || !m) return ymStr
  const d = new Date(Date.UTC(y, m - 1 + offset, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

function formatYmShort(ymStr) {
  const [y, m] = String(ymStr || '').split('-').map(Number)
  if (!y || !m) return ymStr || ''
  return `${SHORT_MONTHS_ID[m - 1] || m} ${y}`
}

function isMemberPaidForMonth(member, payment, targetMonth) {
  if (payment?.is_paid) return true
  if (member?.paid_until && targetMonth && member.paid_until >= targetMonth) {
    return true
  }
  return false
}

function buildGroupRecapMessage(sub, members, paymentByMemberId, billingMonth) {
  const bulanLabel = formatMonthLabel(billingMonth)
  const paidCount = members.filter((m) =>
    isMemberPaidForMonth(m, paymentByMemberId[m.id], billingMonth),
  ).length
  const collected = members.reduce(
    (sum, m) =>
      isMemberPaidForMonth(m, paymentByMemberId[m.id], billingMonth)
        ? sum + Number(m.share_amount || 0)
        : sum,
    0,
  )

  const lines = [
    `*Rekap Patungan ${sub.name}*`,
    `Bulan: ${bulanLabel}`,
    `Jatuh Tempo: Tanggal ${sub.billing_day || 1}`,
    `Status: ${paidCount}/${members.length} Lunas (${formatRupiah(collected)} / ${formatRupiah(sub.total_price || 0)})`,
    '',
    '*Daftar Anggota:*',
  ]

  members.forEach((m, idx) => {
    const isPaid = isMemberPaidForMonth(
      m,
      paymentByMemberId[m.id],
      billingMonth,
    )
    const rapelNote =
      m.paid_until && m.paid_until > billingMonth
        ? ` (Lunas s/d ${formatYmShort(m.paid_until)})`
        : ''
    lines.push(
      `${idx + 1}. ${m.member_name} — ${formatRupiah(m.share_amount || 0)} ${
        isPaid ? `✅ Lunas${rapelNote}` : '⏳ Belum'
      }`,
    )
  })

  if (sub.payment_info?.trim()) {
    lines.push('', `*Info Pembayaran:*`, sub.payment_info.trim())
  }

  return lines.join('\n')
}

export default function SharedSubscriptionsSection({
  userId,
  refreshKey = 0,
  hideBalances = false,
  onFinanceChanged,
}) {
  const { activeWorkspace } = useWorkspace()
  const [billingMonth, setBillingMonth] = useState(getCurrentMonthKey)
  const [subscriptions, setSubscriptions] = useState([])
  const [members, setMembers] = useState([])
  const [payments, setPayments] = useState([])
  const [billPayments, setBillPayments] = useState([])
  const [wallets, setWallets] = useState([])
  const [categories, setCategories] = useState([])
  const [walletBalances, setWalletBalances] = useState(() => new Map())

  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [toastMessage, setToastMessage] = useState('')
  const [togglingMemberId, setTogglingMemberId] = useState(null)
  const [isSplittingSubId, setIsSplittingSubId] = useState(null)
  const [chatStyleBySubId, setChatStyleBySubId] = useState({})

  // Modal Tambah/Edit Langganan
  const [isSubModalOpen, setIsSubModalOpen] = useState(false)
  const [editingSub, setEditingSub] = useState(null)
  const [subName, setSubName] = useState('')
  const [subTotalCost, setSubTotalCost] = useState('')
  const [subDueDay, setSubDueDay] = useState('1')
  const [subPaymentInfo, setSubPaymentInfo] = useState('')
  const [subChatTemplate, setSubChatTemplate] = useState(DEFAULT_CHAT_TEMPLATE)
  const [subIcon, setSubIcon] = useState('subscription')
  const [subIconManual, setSubIconManual] = useState(false)
  const [subIconCategory, setSubIconCategory] = useState('all')
  const [subDefaultWalletId, setSubDefaultWalletId] = useState('')
  const [isSavingSub, setIsSavingSub] = useState(false)

  // Modal Tambah/Edit Anggota
  const [memberModalSub, setMemberModalSub] = useState(null)
  const [editingMember, setEditingMember] = useState(null)
  const [memberName, setMemberName] = useState('')
  const [memberWhatsapp, setMemberWhatsapp] = useState('')
  const [memberShareAmount, setMemberShareAmount] = useState('')
  const [isSavingMember, setIsSavingMember] = useState(false)

  // Modal Catat ke Transaksi (Pemasukan Anggota / Bayar Tagihan Layanan)
  const [txModalContext, setTxModalContext] = useState(null)
  // { mode: 'member_income' | 'bill_expense', sub, member?, payment? }
  const [txWalletId, setTxWalletId] = useState('')
  const [txAmount, setTxAmount] = useState('')
  const [txCategoryId, setTxCategoryId] = useState('')
  const [txNotes, setTxNotes] = useState('')
  const [txDate, setTxDate] = useState(getTodayDateString)
  const [isSavingTx, setIsSavingTx] = useState(false)

  // Popup Konfirmasi Pembayaran Anggota saat centang "Sudah Bayar"
  const [markPaidContext, setMarkPaidContext] = useState(null) // { sub, member, existing }
  const [markPaidWalletId, setMarkPaidWalletId] = useState('')
  const [markPaidAmount, setMarkPaidAmount] = useState('')
  const [markPaidMonths, setMarkPaidMonths] = useState(1)
  const [markPaidDate, setMarkPaidDate] = useState(getTodayDateString)
  const [markPaidAutoRecord, setMarkPaidAutoRecord] = useState(true)
  const [isSavingMarkPaid, setIsSavingMarkPaid] = useState(false)

  // Konfirmasi Batal Lunas (Uncheck)
  const [uncheckContext, setUncheckContext] = useState(null) // { sub, member, payment }
  const [isUnchecking, setIsUnchecking] = useState(false)

  const currentMonthKey = useMemo(() => getCurrentMonthKey(), [])
  const todayDayOfMonth = new Date().getDate()

  const displayMoney = (amount) =>
    hideBalances ? 'Rp •••••••' : formatRupiah(amount)

  const showToast = (msg) => {
    setToastMessage(msg)
    setTimeout(() => setToastMessage(''), 3000)
  }

  const fetchData = useCallback(async () => {
    if (!supabase || !userId) return
    setErrorMessage('')
    try {
      const [subsRes, walletsRes, categoriesRes, txRes] = await Promise.all([
        applyWorkspaceScope(
          supabase.from('shared_subscriptions').select('*'),
          userId,
          activeWorkspace,
        ).order('billing_day', { ascending: true }),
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
        applyWorkspaceScope(
          supabase
            .from('transactions')
            .select('wallet_id, type, amount, description'),
          userId,
          activeWorkspace,
        ),
      ])

      if (subsRes.error) throw subsRes.error
      if (walletsRes.error) throw walletsRes.error
      if (categoriesRes.error) throw categoriesRes.error

      const activeWallets = (walletsRes.data || []).filter(
        (w) => !w.is_archived,
      )
      setWallets(activeWallets)
      setCategories(categoriesRes.data || [])

      // Hitung saldo dompet terkini
      const balMap = new Map()
      for (const w of walletsRes.data || []) {
        balMap.set(w.id, Number(w.initial_balance) || 0)
      }
      for (const tx of txRes.data || []) {
        const amt = Number(tx.amount) || 0
        if (tx.type === 'income') {
          balMap.set(tx.wallet_id, (balMap.get(tx.wallet_id) || 0) + amt)
        } else if (tx.type === 'expense') {
          balMap.set(tx.wallet_id, (balMap.get(tx.wallet_id) || 0) - amt)
        } else if (tx.type === 'transfer') {
          const { destWalletId } = parseTransferDescription(tx.description)
          const targetId = destWalletId || tx.to_wallet_id || null
          balMap.set(tx.wallet_id, (balMap.get(tx.wallet_id) ?? 0) - amt)
          if (targetId) {
            balMap.set(targetId, (balMap.get(targetId) ?? 0) + amt)
          }
        }
      }
      setWalletBalances(balMap)

      const subsList = subsRes.data || []
      setSubscriptions(subsList)

      if (subsList.length === 0) {
        setMembers([])
        setPayments([])
        setBillPayments([])
        return
      }

      const subIds = subsList.map((s) => s.id)
      const [membersRes, paymentsRes, billPaymentsRes] = await Promise.all([
        supabase
          .from('shared_subscription_members')
          .select('*')
          .in('subscription_id', subIds)
          .order('created_at', { ascending: true }),
        supabase
          .from('shared_subscription_payments')
          .select('*')
          .in('subscription_id', subIds)
          .eq('billing_month', billingMonth),
        supabase
          .from('shared_subscription_bill_payments')
          .select('*')
          .in('subscription_id', subIds)
          .eq('billing_month', billingMonth),
      ])

      if (membersRes.error) throw membersRes.error
      if (paymentsRes.error) throw paymentsRes.error
      if (billPaymentsRes.error) throw billPaymentsRes.error

      setMembers(membersRes.data || [])
      setPayments(paymentsRes.data || [])
      setBillPayments(billPaymentsRes.data || [])
    } catch (err) {
      setErrorMessage(
        err?.message || 'Gagal memuat data patungan langganan bersama.',
      )
    } finally {
      setIsLoading(false)
    }
  }, [userId, activeWorkspace, billingMonth])

  useEffect(() => {
    setIsLoading(true)
    fetchData()
  }, [fetchData, refreshKey])

  const membersBySubId = useMemo(() => {
    const map = {}
    for (const m of members) {
      if (!map[m.subscription_id]) map[m.subscription_id] = []
      map[m.subscription_id].push(m)
    }
    return map
  }, [members])

  const paymentByMemberId = useMemo(() => {
    const map = {}
    for (const p of payments) {
      map[p.member_id] = p
    }
    return map
  }, [payments])

  const billPaymentBySubId = useMemo(() => {
    const map = {}
    for (const bp of billPayments) {
      map[bp.subscription_id] = bp
    }
    return map
  }, [billPayments])

  // Daftar unik anggota yang pernah dicatat di grup patungan lain (untuk autocomplete cepat)
  const previousMemberSuggestions = useMemo(() => {
    const seen = new Map()
    const currentSubMemberNames = new Set(
      memberModalSub && !editingMember
        ? (membersBySubId[memberModalSub.id] || []).map((m) =>
            (m.member_name || '').trim().toLowerCase(),
          )
        : [],
    )
    for (const m of members) {
      const name = (m.member_name || '').trim()
      if (!name) continue
      const key = name.toLowerCase()
      if (currentSubMemberNames.has(key)) continue
      if (!seen.has(key) || (!seen.get(key).whatsapp_number && m.whatsapp_number)) {
        seen.set(key, {
          member_name: name,
          whatsapp_number: m.whatsapp_number || '',
        })
      }
    }
    return Array.from(seen.values())
  }, [members, membersBySubId, memberModalSub, editingMember])

  const handlePickContact = async () => {
    if (!isContactPickerSupported) return
    try {
      const contacts = await navigator.contacts.select(['name', 'tel'], {
        multiple: false,
      })
      const picked = contacts?.[0]
      if (!picked) return
      if (picked.name?.[0]) {
        setMemberName(picked.name[0].trim())
      }
      if (picked.tel?.[0]) {
        setMemberWhatsapp(normalizePhoneNumber(picked.tel[0]))
      }
    } catch {
      // User membatalkan pemilihan kontak atau browser menolak — abaikan tanpa crash
    }
  }

  const copyToClipboard = async (text, successMsg) => {
    try {
      await navigator.clipboard.writeText(text)
      showToast(successMsg)
    } catch {
      setErrorMessage('Gagal menyalin ke clipboard.')
    }
  }

  // --- Catat ke Transaksi (Pemasukan Anggota / Pengeluaran Tagihan) ---
  const pickDefaultCategoryId = (type, preferredKeywords = []) => {
    const typed = categories.filter((c) => c.type === type)
    if (typed.length === 0) return ''
    for (const kw of preferredKeywords) {
      const found = typed.find((c) =>
        (c.name || '').toLowerCase().includes(kw),
      )
      if (found) return found.id
    }
    return typed[0].id
  }

  const openRecordMemberIncomeModal = (sub, member, payment) => {
    const defaultWallet =
      wallets.find((w) => w.id === sub.default_wallet_id)?.id ||
      wallets[0]?.id ||
      ''
    const bulanLabel = formatMonthLabel(billingMonth)
    setTxModalContext({ mode: 'member_income', sub, member, payment })
    setTxWalletId(defaultWallet)
    setTxAmount(String(member.share_amount || ''))
    setTxCategoryId(
      pickDefaultCategoryId('income', ['patungan', 'tambahan', 'bonus', 'lain']),
    )
    setTxNotes(`Patungan ${sub.name} - ${member.member_name} (${bulanLabel})`)
    setTxDate(getTodayDateString())
  }

  const openPayBillModal = (sub) => {
    const defaultWallet =
      wallets.find((w) => w.id === sub.default_wallet_id)?.id ||
      wallets[0]?.id ||
      ''
    const bulanLabel = formatMonthLabel(billingMonth)
    setTxModalContext({ mode: 'bill_expense', sub })
    setTxWalletId(defaultWallet)
    setTxAmount(String(sub.total_price || ''))
    setTxCategoryId(
      pickDefaultCategoryId('expense', [
        'tagihan',
        'langganan',
        'hiburan',
        'lain',
      ]),
    )
    setTxNotes(`Bayar Tagihan ${sub.name} (${bulanLabel})`)
    setTxDate(getTodayDateString())
  }

  const handleSaveTransaction = async (e) => {
    e.preventDefault()
    if (!supabase || !txModalContext || isSavingTx) return
    const amountNum = Number(txAmount)
    if (!txWalletId) {
      setErrorMessage('Pilih dompet terlebih dahulu.')
      return
    }
    if (!amountNum || amountNum <= 0) {
      setErrorMessage('Nominal transaksi harus lebih dari 0.')
      return
    }

    setIsSavingTx(true)
    setErrorMessage('')
    try {
      const isIncome = txModalContext.mode === 'member_income'
      const txType = isIncome ? 'income' : 'expense'

      // Pastikan category_id valid (jika belum ada kategori, buat otomatis)
      let resolvedCatId = txCategoryId
      if (!resolvedCatId) {
        const fallbackName = isIncome ? 'Patungan' : 'Tagihan'
        const { data: newCat, error: catErr } = await supabase
          .from('categories')
          .insert({ user_id: userId, name: fallbackName, type: txType })
          .select('id')
          .single()
        if (catErr) throw catErr
        resolvedCatId = newCat.id
      }

      const { data: insertedTx, error: txErr } = await supabase
        .from('transactions')
        .insert({
          user_id: userId,
          wallet_id: txWalletId,
          category_id: resolvedCatId,
          type: txType,
          amount: amountNum,
          transaction_date: txDate || getTodayDateString(),
          description: txNotes.trim() || null,
          ...getWorkspaceFields(activeWorkspace, true),
        })
        .select('id')
        .single()

      if (txErr) throw txErr

      if (isIncome && txModalContext.payment?.id) {
        const { error: payErr } = await supabase
          .from('shared_subscription_payments')
          .update({ transaction_id: insertedTx.id })
          .eq('id', txModalContext.payment.id)
        if (payErr) throw payErr
      } else if (!isIncome) {
        const { error: bpErr } = await supabase
          .from('shared_subscription_bill_payments')
          .insert({
            subscription_id: txModalContext.sub.id,
            billing_month: billingMonth,
            transaction_id: insertedTx.id,
            paid_at: new Date().toISOString(),
          })
        if (bpErr) throw bpErr
      }

      // Notifikasi Ruang Bersama (non-blocking) jika sedang di Ruang Bersama
      if (activeWorkspace?.id) {
        fetch('/api/notify-workspace', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            workspaceId: activeWorkspace.id,
            actorName: activeWorkspace.display_name || 'Anggota',
            type: txType,
            amount: amountNum,
            description: txNotes.trim(),
          }),
        }).catch(() => {})
      }

      setTxModalContext(null)
      showToast(
        isIncome
          ? 'Pemasukan patungan berhasil dicatat ke dompet!'
          : 'Pembayaran tagihan berhasil dicatat ke dompet!',
      )
      onFinanceChanged?.()
      await fetchData()
    } catch (err) {
      setErrorMessage(
        err?.message || 'Gagal mencatat transaksi ke dompet.',
      )
    } finally {
      setIsSavingTx(false)
    }
  }

  // --- CRUD Langganan ---
  const openCreateSubModal = () => {
    setEditingSub(null)
    setSubName('')
    setSubTotalCost('')
    setSubDueDay('1')
    setSubPaymentInfo('')
    setSubChatTemplate(DEFAULT_CHAT_TEMPLATE)
    setSubIcon('subscription')
    setSubIconManual(false)
    setSubIconCategory('all')
    setSubDefaultWalletId(wallets[0]?.id || '')
    setIsSubModalOpen(true)
  }

  const openEditSubModal = (sub) => {
    setEditingSub(sub)
    setSubName(sub.name || '')
    setSubTotalCost(String(sub.total_price || ''))
    setSubDueDay(String(sub.billing_day || 1))
    setSubPaymentInfo(sub.payment_info || '')
    setSubChatTemplate(sub.chat_template || DEFAULT_CHAT_TEMPLATE)
    setSubIcon(resolveSubscriptionIconKey(sub.icon, sub.name))
    setSubIconManual(Boolean(sub.icon && sub.icon !== 'subscription'))
    setSubIconCategory('all')
    setSubDefaultWalletId(sub.default_wallet_id || '')
    setIsSubModalOpen(true)
  }

  const handleSaveSubscription = async (e) => {
    e.preventDefault()
    if (!supabase || isSavingSub) return
    const totalCost = Number(subTotalCost)
    const dueDay = Math.min(31, Math.max(1, Number(subDueDay) || 1))
    if (!subName.trim() || !totalCost || totalCost <= 0) {
      setErrorMessage('Nama layanan dan total biaya bulanan wajib diisi.')
      return
    }
    setIsSavingSub(true)
    setErrorMessage('')
    try {
      const payload = {
        name: subName.trim(),
        total_price: totalCost,
        billing_day: dueDay,
        payment_info: subPaymentInfo.trim() || null,
        chat_template: subChatTemplate.trim() || DEFAULT_CHAT_TEMPLATE,
        icon: subIcon || detectSubscriptionIcon(subName.trim()),
        default_wallet_id: subDefaultWalletId || null,
      }
      if (editingSub) {
        const { error } = await supabase
          .from('shared_subscriptions')
          .update(payload)
          .eq('id', editingSub.id)
        if (error) throw error
        showToast('Langganan bersama diperbarui.')
      } else {
        const { error } = await supabase.from('shared_subscriptions').insert({
          user_id: userId,
          ...getWorkspaceFields(activeWorkspace),
          ...payload,
          is_active: true,
        })
        if (error) throw error
        showToast('Langganan bersama ditambahkan.')
      }
      setIsSubModalOpen(false)
      await fetchData()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menyimpan langganan bersama.')
    } finally {
      setIsSavingSub(false)
    }
  }

  const [subPendingDelete, setSubPendingDelete] = useState(null)
  const [isDeletingSub, setIsDeletingSub] = useState(false)

  const handleDeleteSubscription = (sub) => {
    setSubPendingDelete(sub)
  }

  const confirmDeleteSubscription = async () => {
    if (!supabase || !subPendingDelete || isDeletingSub) return
    setIsDeletingSub(true)
    try {
      const { error } = await supabase
        .from('shared_subscriptions')
        .delete()
        .eq('id', subPendingDelete.id)
      if (error) throw error
      setSubPendingDelete(null)
      showToast('Langganan dihapus.')
      await fetchData()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menghapus langganan.')
    } finally {
      setIsDeletingSub(false)
    }
  }

  // --- CRUD Anggota ---
  const openAddMemberModal = (sub) => {
    const existing = membersBySubId[sub.id] || []
    const suggestedShare = Math.round(
      Number(sub.total_price || 0) / (existing.length + 1),
    )
    setMemberModalSub(sub)
    setEditingMember(null)
    setMemberName('')
    setMemberWhatsapp('')
    setMemberShareAmount(suggestedShare > 0 ? String(suggestedShare) : '')
  }

  const openEditMemberModal = (sub, member) => {
    setMemberModalSub(sub)
    setEditingMember(member)
    setMemberName(member.member_name || '')
    setMemberWhatsapp(member.whatsapp_number || '')
    setMemberShareAmount(String(member.share_amount || ''))
  }

  const handleSaveMember = async (e) => {
    e.preventDefault()
    if (!supabase || !memberModalSub || isSavingMember) return
    const shareAmount = Number(memberShareAmount)
    if (!memberName.trim() || !shareAmount || shareAmount <= 0) {
      setErrorMessage('Nama anggota dan nominal iuran wajib diisi.')
      return
    }
    setIsSavingMember(true)
    setErrorMessage('')
    try {
      const payload = {
        member_name: memberName.trim(),
        whatsapp_number: memberWhatsapp.trim() || null,
        share_amount: shareAmount,
      }
      if (editingMember) {
        const { error } = await supabase
          .from('shared_subscription_members')
          .update(payload)
          .eq('id', editingMember.id)
        if (error) throw error
        showToast('Data anggota diperbarui.')
      } else {
        const { error } = await supabase
          .from('shared_subscription_members')
          .insert({
            subscription_id: memberModalSub.id,
            ...payload,
          })
        if (error) throw error
        showToast('Anggota ditambahkan.')
      }
      setMemberModalSub(null)
      setEditingMember(null)
      await fetchData()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menyimpan anggota.')
    } finally {
      setIsSavingMember(false)
    }
  }

  const handleDeleteMember = async (member) => {
    if (
      !supabase ||
      !window.confirm(`Hapus anggota "${member.member_name}"?`)
    )
      return
    try {
      const { error } = await supabase
        .from('shared_subscription_members')
        .delete()
        .eq('id', member.id)
      if (error) throw error
      showToast('Anggota dihapus.')
      await fetchData()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal menghapus anggota.')
    }
  }

  const handleSplitEvenly = async (sub) => {
    const subMembers = membersBySubId[sub.id] || []
    if (!supabase || subMembers.length === 0) return
    const evenShare = Math.round(
      Number(sub.total_price || 0) / subMembers.length,
    )
    setIsSplittingSubId(sub.id)
    setErrorMessage('')
    try {
      await Promise.all(
        subMembers.map((m) =>
          supabase
            .from('shared_subscription_members')
            .update({ share_amount: evenShare })
            .eq('id', m.id),
        ),
      )
      showToast(
        `Iuran dibagi rata: ${formatRupiah(evenShare)} / orang (${subMembers.length} anggota).`,
      )
      await fetchData()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal membagi rata iuran.')
    } finally {
      setIsSplittingSubId(null)
    }
  }

  // --- Toggle Bayar Bulanan (Buka Popup Pilih Dompet / Konfirmasi Batal) ---
  const handleTogglePaid = (sub, member) => {
    if (!supabase || togglingMemberId) return
    const existing = paymentByMemberId[member.id]
    const currentlyPaid = isMemberPaidForMonth(member, existing, billingMonth)

    if (currentlyPaid) {
      setUncheckContext({ sub, member, payment: existing })
      return
    }

    const defaultWallet =
      wallets.find((w) => w.id === sub.default_wallet_id)?.id ||
      wallets[0]?.id ||
      ''
    setMarkPaidContext({ sub, member, existing })
    setMarkPaidWalletId(defaultWallet)
    setMarkPaidMonths(1)
    setMarkPaidAmount(String(member.share_amount || ''))
    setMarkPaidDate(getTodayDateString())
    setMarkPaidAutoRecord(wallets.length > 0)
  }

  const handleConfirmMarkPaid = async (e) => {
    e.preventDefault()
    if (!supabase || !markPaidContext || isSavingMarkPaid) return
    const { sub, member, existing } = markPaidContext
    const numericAmount = Number(markPaidAmount) || 0
    const months = Math.max(1, Math.round(Number(markPaidMonths) || 1))

    if (markPaidAutoRecord) {
      if (!markPaidWalletId) {
        setErrorMessage('Pilih dompet tujuan terlebih dahulu.')
        return
      }
      if (numericAmount <= 0) {
        setErrorMessage('Nominal pembayaran harus lebih dari 0.')
        return
      }
    }

    setIsSavingMarkPaid(true)
    setErrorMessage('')
    try {
      const startMonth =
        member?.paid_until && member.paid_until >= billingMonth
          ? addMonthsToYm(member.paid_until, 1)
          : billingMonth
      const endMonth = addMonthsToYm(startMonth, months - 1)
      const periodLabel =
        months > 1
          ? `${formatYmShort(startMonth)} – ${formatYmShort(endMonth)}`
          : formatYmShort(startMonth)

      let createdTxId = null

      if (markPaidAutoRecord) {
        // Cari kategori "Patungan & Reimburse" dan sub-kategori "Patungan Masuk"
        const incomeParents = categories.filter(
          (c) => c.type === 'income' && !c.parent_id,
        )
        const patunganParent =
          incomeParents.find((c) =>
            c.name.toLowerCase().includes('patungan'),
          ) ||
          incomeParents.find((c) =>
            c.name.toLowerCase().includes('reimburse'),
          ) ||
          incomeParents[0]

        let categoryId = patunganParent?.id || null
        let subcategoryId = null

        if (categoryId) {
          const matchedSub = categories.find(
            (c) =>
              c.type === 'income' &&
              c.parent_id === categoryId &&
              c.name.toLowerCase().includes('patungan'),
          )
          subcategoryId = matchedSub?.id || null
        } else {
          const { data: newCat, error: catErr } = await supabase
            .from('categories')
            .insert({
              user_id: userId,
              name: 'Patungan & Reimburse',
              type: 'income',
              parent_id: null,
            })
            .select('id')
            .single()
          if (catErr) throw catErr
          categoryId = newCat.id
        }

        const txDesc =
          months > 1
            ? `Patungan ${sub.name} — ${member.member_name} (${months} bulan: ${periodLabel})`
            : `Patungan ${sub.name} - ${member.member_name}`

        const { data: insertedTx, error: txErr } = await supabase
          .from('transactions')
          .insert({
            user_id: userId,
            wallet_id: markPaidWalletId,
            category_id: categoryId,
            subcategory_id: subcategoryId,
            type: 'income',
            amount: numericAmount,
            transaction_date: markPaidDate || getTodayDateString(),
            description: txDesc,
            ...getWorkspaceFields(activeWorkspace, true),
          })
          .select('id')
          .single()
        if (txErr) throw txErr
        createdTxId = insertedTx?.id || null
      }

      const paidAtIso = new Date().toISOString()
      const paymentPayload = {
        is_paid: true,
        paid_at: paidAtIso,
        wallet_id: markPaidAutoRecord ? markPaidWalletId : null,
        transaction_id: createdTxId,
        months_paid: months,
        covered_period: periodLabel,
      }

      if (existing?.id) {
        const { error } = await supabase
          .from('shared_subscription_payments')
          .update(paymentPayload)
          .eq('id', existing.id)
        if (error) throw error
      } else {
        const { error } = await supabase
          .from('shared_subscription_payments')
          .insert({
            subscription_id: sub.id,
            member_id: member.id,
            billing_month: billingMonth,
            ...paymentPayload,
          })
        if (error) throw error
      }

      // Update paid_until pada member agar otomatis lunas di bulan-bulan berikutnya
      if (!member.paid_until || endMonth > member.paid_until) {
        await supabase
          .from('shared_subscription_members')
          .update({ paid_until: endMonth })
          .eq('id', member.id)
      }

      setMarkPaidContext(null)
      showToast(
        months > 1
          ? `${member.member_name} lunas ${months} bulan (s/d ${formatYmShort(endMonth)})!`
          : markPaidAutoRecord
            ? `${member.member_name} ditandai lunas & saldo dompet bertambah!`
            : `${member.member_name} ditandai lunas.`,
      )
      onFinanceChanged?.()
      await fetchData()
    } catch (err) {
      setErrorMessage(
        err?.message || 'Gagal menyimpan konfirmasi pembayaran anggota.',
      )
    } finally {
      setIsSavingMarkPaid(false)
    }
  }

  const handleConfirmUncheck = async () => {
    if (!supabase || !uncheckContext || isUnchecking) return
    const { member, payment } = uncheckContext
    setIsUnchecking(true)
    setErrorMessage('')
    try {
      if (payment?.transaction_id) {
        const { error: delTxErr } = await supabase
          .from('transactions')
          .delete()
          .eq('id', payment.transaction_id)
        if (delTxErr) throw delTxErr
      }

      if (payment?.id) {
        const { error: updErr } = await supabase
          .from('shared_subscription_payments')
          .update({
            is_paid: false,
            paid_at: null,
            transaction_id: null,
            wallet_id: null,
            months_paid: 1,
            covered_period: null,
          })
          .eq('id', payment.id)
        if (updErr) throw updErr
      }

      // Reset paid_until jika mencakup bulan berjalan atau lebih
      if (member?.paid_until && member.paid_until >= billingMonth) {
        const prevMonth = addMonthsToYm(billingMonth, -1)
        await supabase
          .from('shared_subscription_members')
          .update({ paid_until: prevMonth })
          .eq('id', member.id)
      }

      setUncheckContext(null)
      showToast(
        payment?.transaction_id
          ? `Status bayar ${member.member_name} dibatalkan & saldo dompet dikembalikan.`
          : `Status bayar ${member.member_name} dibatalkan.`,
      )
      onFinanceChanged?.()
      await fetchData()
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal membatalkan status pembayaran.')
    } finally {
      setIsUnchecking(false)
    }
  }

  const handleOpenWhatsApp = (sub, member, styleKey = 'default') => {
    const msg = buildPersonalMessage(sub, member, billingMonth, styleKey)
    const phone = normalizeWhatsAppNumber(member.whatsapp_number)
    const url = phone
      ? `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  const getDueBadge = (sub, unpaidCount) => {
    if (unpaidCount === 0) {
      return {
        label: 'Semua Lunas',
        className:
          'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
      }
    }
    if (billingMonth === currentMonthKey) {
      const diff = Number(sub.billing_day || 1) - todayDayOfMonth
      if (diff < 0) {
        return {
          label: 'Lewat Jatuh Tempo',
          className:
            'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300',
        }
      }
      if (diff === 0) {
        return {
          label: 'Jatuh Tempo Hari Ini',
          className:
            'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300',
        }
      }
      if (diff <= 3) {
        return {
          label: `H-${diff} Jatuh Tempo`,
          className:
            'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300',
        }
      }
    } else if (billingMonth < currentMonthKey) {
      return {
        label: 'Lewat Jatuh Tempo',
        className:
          'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300',
      }
    }
    return {
      label: `Jatuh Tempo tgl ${sub.billing_day || 1}`,
      className:
        'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {toastMessage && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Header + Pemilih Bulan */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Patungan / Langganan Bersama
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Kelola iuran bulanan keluarga/teman &amp; kirim pengingat WA 1-klik.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setBillingMonth((m) => shiftMonthKey(m, -1))}
              aria-label="Bulan sebelumnya"
              className="rounded-lg p-1.5 text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <input
              type="month"
              value={billingMonth}
              onChange={(e) => {
                if (e.target.value) setBillingMonth(e.target.value)
              }}
              aria-label="Pilih bulan tagihan"
              className="bg-transparent px-1.5 text-xs font-semibold text-slate-800 outline-none dark:text-slate-100"
            />
            <button
              type="button"
              onClick={() => setBillingMonth((m) => shiftMonthKey(m, 1))}
              aria-label="Bulan berikutnya"
              className="rounded-lg p-1.5 text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <button
            id="add-shared-sub-button"
            type="button"
            onClick={openCreateSubModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Tambah Langganan</span>
          </button>
        </div>
      </div>

      {/* Daftar Langganan */}
      {subscriptions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900/90">
          <Users className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
            Belum ada langganan bersama
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Tambahkan patungan seperti YouTube Premium Family, Spotify, atau
            Netflix untuk melacak iuran bulanan.
          </p>
          <button
            type="button"
            onClick={openCreateSubModal}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Buat Langganan Pertama</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {subscriptions.map((sub) => {
            const subMembers = membersBySubId[sub.id] || []
            const paidMembers = subMembers.filter((m) =>
              isMemberPaidForMonth(m, paymentByMemberId[m.id], billingMonth),
            )
            const unpaidCount = subMembers.length - paidMembers.length
            const collected = paidMembers.reduce(
              (sum, m) => sum + Number(m.share_amount || 0),
              0,
            )
            const totalTarget = Number(sub.total_price || 0)
            const pct =
              totalTarget > 0
                ? Math.min(100, Math.round((collected / totalTarget) * 100))
                : 0
            const badge = getDueBadge(sub, unpaidCount)

            return (
              <div
                key={sub.id}
                className="flex flex-col rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs dark:border-slate-800/80 dark:bg-slate-900/90"
              >
                {/* Header Kartu */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-3">
                    <SubscriptionIcon
                      icon={sub.icon}
                      name={sub.name}
                      size="md"
                      className="mt-0.5"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-base font-bold text-slate-900 dark:text-white">
                          {sub.name}
                        </h3>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Total {displayMoney(totalTarget)}/bulan • Jatuh tempo
                        tgl {sub.billing_day || 1} (
                        {formatMonthLabel(billingMonth)})
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditSubModal(sub)}
                      aria-label="Edit langganan"
                      className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSubscription(sub)}
                      aria-label="Hapus langganan"
                      className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="mt-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {paidMembers.length}/{subMembers.length} Lunas
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      Terkumpul {displayMoney(collected)} /{' '}
                      {displayMoney(totalTarget)}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        unpaidCount === 0 && subMembers.length > 0
                          ? 'bg-emerald-500'
                          : 'bg-sky-500'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                {/* Info Rekening */}
                {sub.payment_info && (
                  <p className="mt-2.5 truncate rounded-xl bg-slate-50 px-3 py-1.5 text-[11px] text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                    Rekening: {sub.payment_info}
                  </p>
                )}

                {/* Aksi Cepat Kartu */}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openAddMemberModal(sub)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>Tambah Anggota</span>
                  </button>

                  {subMembers.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleSplitEvenly(sub)}
                        disabled={isSplittingSubId === sub.id}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        <Split className="h-3.5 w-3.5" />
                        <span>Bagi Rata</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          copyToClipboard(
                            buildGroupRecapMessage(
                              sub,
                              subMembers,
                              paymentByMemberId,
                              billingMonth,
                            ),
                            'Rekap grup disalin!',
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                        <span>Salin Rekap Grup</span>
                      </button>
                    </>
                  )}

                  {billPaymentBySubId[sub.id] ? (
                    <span className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Tagihan Bulan Ini Dibayar &amp; Tercatat</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openPayBillModal(sub)}
                      className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500"
                    >
                      <Wallet className="h-3.5 w-3.5" />
                      <span>Bayar Tagihan &amp; Catat</span>
                    </button>
                  )}
                </div>

                {/* Pemilih Gaya Chat Cepat */}
                {subMembers.length > 0 && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-2.5 py-2 dark:bg-slate-800/60">
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Gaya Chat WA:
                    </span>
                    <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-0.5 dark:bg-slate-900/80">
                      {CARD_STYLE_OPTIONS.map((opt) => {
                        const activeStyle = chatStyleBySubId[sub.id] || 'default'
                        const isActive = activeStyle === opt.id
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              setChatStyleBySubId((prev) => ({
                                ...prev,
                                [sub.id]: opt.id,
                              }))
                            }
                            className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                              isActive
                                ? 'bg-white text-slate-900 shadow-2xs dark:bg-emerald-600 dark:text-white'
                                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                            }`}
                          >
                            {opt.label}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}

                {/* Daftar Anggota */}
                <div className="mt-3.5 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  {subMembers.length === 0 ? (
                    <p className="py-2 text-center text-xs text-slate-400">
                      Belum ada anggota. Klik &quot;Tambah Anggota&quot; untuk
                      mulai mencatat.
                    </p>
                  ) : (
                    subMembers.map((member) => {
                      const payment = paymentByMemberId[member.id]
                      const isPaid = isMemberPaidForMonth(
                        member,
                        payment,
                        billingMonth,
                      )
                      const isRapelAhead = Boolean(
                        member.paid_until && member.paid_until > billingMonth,
                      )
                      const isToggling = togglingMemberId === member.id
                      const activeStyle = chatStyleBySubId[sub.id] || 'default'

                      return (
                        <div
                          key={member.id}
                          className={`flex flex-col gap-2 rounded-xl border p-2.5 transition sm:flex-row sm:items-center sm:justify-between ${
                            isPaid
                              ? 'border-emerald-200/70 bg-emerald-50/40 dark:border-emerald-500/20 dark:bg-emerald-500/5'
                              : 'border-slate-200/70 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-800/40'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <button
                              type="button"
                              disabled={isToggling}
                              onClick={() => handleTogglePaid(sub, member)}
                              aria-label={
                                isPaid
                                  ? 'Tandai belum bayar'
                                  : 'Tandai sudah lunas'
                              }
                              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition ${
                                isPaid
                                  ? 'border-emerald-500 bg-emerald-500 text-white'
                                  : 'border-slate-300 bg-white text-transparent hover:border-emerald-400 dark:border-slate-600 dark:bg-slate-900'
                              }`}
                            >
                              {isToggling ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />
                              ) : (
                                <Check className="h-3.5 w-3.5" />
                              )}
                            </button>

                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p
                                  className={`truncate text-xs font-semibold ${
                                    isPaid
                                      ? 'text-emerald-800 line-through dark:text-emerald-300'
                                      : 'text-slate-900 dark:text-white'
                                  }`}
                                >
                                  {member.member_name}
                                </p>
                                {isRapelAhead && (
                                  <span className="inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                                    Lunas s/d {formatYmShort(member.paid_until)}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {displayMoney(member.share_amount)}
                                {member.whatsapp_number
                                  ? ` • ${member.whatsapp_number}`
                                  : ''}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {isPaid ? (
                              (() => {
                                const pay = paymentByMemberId[member.id]
                                const paidWallet = pay?.wallet_id
                                  ? wallets.find((w) => w.id === pay.wallet_id)
                                  : null
                                if (pay?.transaction_id) {
                                  return (
                                    <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-2 py-1 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                                      <Check className="h-3 w-3" />
                                      <span>
                                        {paidWallet
                                          ? `Lunas • ${paidWallet.name}`
                                          : 'Lunas • Tercatat'}
                                      </span>
                                    </span>
                                  )
                                }
                                return (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openRecordMemberIncomeModal(
                                        sub,
                                        member,
                                        pay,
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
                                  >
                                    <Wallet className="h-3 w-3" />
                                    <span>Catat ke Dompet</span>
                                  </button>
                                )
                              })()
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleOpenWhatsApp(sub, member, activeStyle)
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-emerald-500"
                                >
                                  <MessageCircle className="h-3 w-3" />
                                  <span>Kirim WA</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    copyToClipboard(
                                      buildPersonalMessage(
                                        sub,
                                        member,
                                        billingMonth,
                                        activeStyle,
                                      ),
                                      'Pesan disalin!',
                                    )
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                                >
                                  <Copy className="h-3 w-3" />
                                  <span>Salin</span>
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditMemberModal(sub, member)}
                              aria-label="Edit anggota"
                              className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteMember(member)}
                              aria-label="Hapus anggota"
                              className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Modal Tambah / Edit Langganan */}
      {isSubModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          onClick={() => setIsSubModalOpen(false)}
        >
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {editingSub
                  ? 'Edit Langganan Bersama'
                  : 'Tambah Langganan Bersama'}
              </h3>
              <button
                type="button"
                onClick={() => setIsSubModalOpen(false)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSubscription} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Nama Layanan
                </label>
                <div className="flex items-center gap-2.5">
                  <SubscriptionIcon
                    icon={subIcon}
                    name={subName}
                    size="lg"
                  />
                  <input
                    type="text"
                    required
                    value={subName}
                    onChange={(e) => {
                      const val = e.target.value
                      setSubName(val)
                      if (!subIconManual) {
                        setSubIcon(detectSubscriptionIcon(val))
                      }
                    }}
                    placeholder="Contoh: YouTube Premium Family"
                    className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>

              {/* Pilih Ikon Layanan */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Pilih Ikon Layanan
                </label>
                <div className="mb-2 flex flex-wrap gap-1">
                  {SUBSCRIPTION_ICON_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSubIconCategory(cat.id)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                        subIconCategory === cat.id
                          ? 'bg-slate-900 text-white dark:bg-emerald-600 dark:text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
                <div className="grid max-h-40 grid-cols-4 gap-2 overflow-y-auto rounded-2xl border border-slate-200/80 bg-slate-50/70 p-2 sm:grid-cols-5 dark:border-slate-700/80 dark:bg-slate-800/50">
                  {SUBSCRIPTION_ICON_PRESETS.filter(
                    (p) =>
                      subIconCategory === 'all' ||
                      p.category === subIconCategory,
                  ).map((preset) => {
                    const isSelected = subIcon === preset.key
                    return (
                      <button
                        key={preset.key}
                        type="button"
                        onClick={() => {
                          setSubIcon(preset.key)
                          setSubIconManual(true)
                        }}
                        className={`relative flex flex-col items-center gap-1 rounded-xl border p-2 transition ${
                          isSelected
                            ? 'border-emerald-500 bg-emerald-50/80 ring-1 ring-emerald-500 dark:border-emerald-500 dark:bg-emerald-500/15'
                            : 'border-transparent bg-white hover:border-slate-200 dark:bg-slate-900/80 dark:hover:border-slate-700'
                        }`}
                      >
                        {isSelected && (
                          <span className="absolute top-1 right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-emerald-500 text-white">
                            <Check className="h-2.5 w-2.5" strokeWidth={3} />
                          </span>
                        )}
                        <SubscriptionIcon icon={preset.key} size="md" />
                        <span className="w-full truncate text-center text-[10px] font-medium text-slate-700 dark:text-slate-300">
                          {preset.label}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Total Biaya Bulanan (Rp)
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={subTotalCost}
                    onChange={(e) => setSubTotalCost(e.target.value)}
                    placeholder="140000"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Tanggal Jatuh Tempo (1–31)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    required
                    value={subDueDay}
                    onChange={(e) => setSubDueDay(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Info Rekening / E-Wallet Pembayaran
                </label>
                <input
                  type="text"
                  value={subPaymentInfo}
                  onChange={(e) => setSubPaymentInfo(e.target.value)}
                  placeholder="Contoh: BCA 123456 a.n. Nama / GoPay 0812..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              {wallets.length > 0 && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Dompet Default (Opsional)
                  </label>
                  <div className="flex items-center gap-2">
                    {(() => {
                      const sel = wallets.find(
                        (w) => w.id === subDefaultWalletId,
                      )
                      return sel ? (
                        <WalletIcon icon={sel.icon} name={sel.name} size="sm" />
                      ) : (
                        <WalletIcon icon="wallet" size="sm" />
                      )
                    })()}
                    <select
                      value={subDefaultWalletId}
                      onChange={(e) => setSubDefaultWalletId(e.target.value)}
                      className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-900 outline-none focus:border-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <option value="">— Pilih otomatis saat mencatat —</option>
                      {wallets.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Template Chat Pengingat WA
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {Object.entries(CHAT_PRESETS).map(([key, preset]) => {
                      const isSelected = subChatTemplate === preset.template
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setSubChatTemplate(preset.template)}
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition ${
                            isSelected
                              ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:border-emerald-500/60 dark:bg-emerald-500/15 dark:text-emerald-300'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                          }`}
                        >
                          <span>{preset.emoji}</span>
                          <span>{preset.label}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
                <textarea
                  rows={5}
                  value={subChatTemplate}
                  onChange={(e) => setSubChatTemplate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-900 outline-none focus:border-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {TEMPLATE_VARS.map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() =>
                        setSubChatTemplate((prev) => `${prev} ${v}`)
                      }
                      className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                    >
                      {v}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsSubModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingSub}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                >
                  {isSavingSub && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  <span>Simpan</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Tambah / Edit Anggota */}
      {memberModalSub && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          onClick={() => {
            setMemberModalSub(null)
            setEditingMember(null)
          }}
        >
          <div
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {editingMember ? 'Edit Anggota' : 'Tambah Anggota'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {memberModalSub.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMemberModalSub(null)
                  setEditingMember(null)
                }}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveMember} className="mt-4 space-y-3.5">
              {/* Saran Cepat: Pilih dari Anggota Sebelumnya */}
              {previousMemberSuggestions.length > 0 && (
                <div>
                  <p className="mb-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Pilih dari Anggota Sebelumnya
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {previousMemberSuggestions.slice(0, 8).map((item) => (
                      <button
                        key={item.member_name}
                        type="button"
                        onClick={() => {
                          setMemberName(item.member_name)
                          if (item.whatsapp_number) {
                            setMemberWhatsapp(
                              normalizePhoneNumber(item.whatsapp_number),
                            )
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-emerald-500/50 dark:hover:bg-emerald-500/15 dark:hover:text-emerald-300"
                      >
                        <span>{item.member_name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Nama Anggota
                  </label>
                  {isContactPickerSupported && (
                    <button
                      type="button"
                      onClick={handlePickContact}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
                    >
                      <Contact className="h-3 w-3" />
                      <span>Pilih dari Kontak HP</span>
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  required
                  value={memberName}
                  onChange={(e) => setMemberName(e.target.value)}
                  placeholder="Contoh: Budi"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Nomor WhatsApp (Opsional)
                </label>
                <input
                  type="tel"
                  value={memberWhatsapp}
                  onChange={(e) => setMemberWhatsapp(e.target.value)}
                  onPaste={(e) => {
                    const pasted = e.clipboardData?.getData('text')
                    if (pasted) {
                      e.preventDefault()
                      setMemberWhatsapp(normalizePhoneNumber(pasted))
                    }
                  }}
                  onBlur={() => {
                    if (memberWhatsapp.trim()) {
                      setMemberWhatsapp(normalizePhoneNumber(memberWhatsapp))
                    }
                  }}
                  placeholder="Contoh: 081234567890"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Nominal Iuran (Rp)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const count =
                        (membersBySubId[memberModalSub.id]?.length || 0) +
                        (editingMember ? 0 : 1)
                      const even = Math.round(
                        Number(memberModalSub.total_price || 0) /
                          Math.max(1, count),
                      )
                      setMemberShareAmount(String(even))
                    }}
                    className="text-[11px] font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                  >
                    Bagi Rata Otomatis
                  </button>
                </div>
                <input
                  type="number"
                  min="1"
                  required
                  value={memberShareAmount}
                  onChange={(e) => setMemberShareAmount(e.target.value)}
                  placeholder="28000"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setMemberModalSub(null)
                    setEditingMember(null)
                  }}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingMember}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                >
                  {isSavingMember && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  <span>Simpan</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Catat ke Transaksi (Pemasukan Anggota / Bayar Tagihan Layanan) */}
      {txModalContext && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          onClick={() => setTxModalContext(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            {(() => {
              const isIncome = txModalContext.mode === 'member_income'
              const filteredCats = categories.filter(
                (c) => c.type === (isIncome ? 'income' : 'expense'),
              )
              const selectedWallet = wallets.find((w) => w.id === txWalletId)
              const selectedWalletBal = selectedWallet
                ? walletBalances.get(selectedWallet.id) ??
                  (Number(selectedWallet.initial_balance) || 0)
                : 0

              return (
                <>
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        {isIncome
                          ? 'Catat Pemasukan Patungan'
                          : 'Bayar Tagihan & Catat'}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {isIncome
                          ? `${txModalContext.member?.member_name} • ${txModalContext.sub?.name}`
                          : `${txModalContext.sub?.name} • ${formatMonthLabel(billingMonth)}`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTxModalContext(null)}
                      className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <form
                    onSubmit={handleSaveTransaction}
                    className="mt-4 space-y-3.5"
                  >
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {isIncome ? 'Dompet Tujuan' : 'Dompet Sumber'}
                      </label>
                      <div className="flex items-center gap-2">
                        {selectedWallet ? (
                          <WalletIcon
                            icon={selectedWallet.icon}
                            name={selectedWallet.name}
                            size="sm"
                          />
                        ) : (
                          <WalletIcon icon="wallet" size="sm" />
                        )}
                        <select
                          required
                          value={txWalletId}
                          onChange={(e) => setTxWalletId(e.target.value)}
                          className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-900 outline-none focus:border-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        >
                          {wallets.length === 0 && (
                            <option value="">Belum ada dompet aktif</option>
                          )}
                          {wallets.map((w) => {
                            const bal =
                              walletBalances.get(w.id) ??
                              (Number(w.initial_balance) || 0)
                            return (
                              <option key={w.id} value={w.id}>
                                {w.name} ({displayMoney(bal)})
                              </option>
                            )
                          })}
                        </select>
                      </div>
                      {selectedWallet && (
                        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                          Saldo saat ini: {displayMoney(selectedWalletBal)}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Nominal (Rp)
                        </label>
                        <input
                          type="number"
                          min="1"
                          required
                          value={txAmount}
                          onChange={(e) => setTxAmount(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Tanggal
                        </label>
                        <input
                          type="date"
                          required
                          value={txDate}
                          onChange={(e) => setTxDate(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-900 outline-none focus:border-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Kategori ({isIncome ? 'Pemasukan' : 'Pengeluaran'})
                      </label>
                      <select
                        value={txCategoryId}
                        onChange={(e) => setTxCategoryId(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-900 outline-none focus:border-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      >
                        {filteredCats.length === 0 ? (
                          <option value="">
                            {isIncome ? 'Patungan (otomatis)' : 'Tagihan (otomatis)'}
                          </option>
                        ) : (
                          filteredCats.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))
                        )}
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Catatan
                      </label>
                      <input
                        type="text"
                        value={txNotes}
                        onChange={(e) => setTxNotes(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 outline-none focus:border-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </div>

                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setTxModalContext(null)}
                        className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        disabled={isSavingTx || wallets.length === 0}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white transition disabled:opacity-60 ${
                          isIncome
                            ? 'bg-emerald-600 hover:bg-emerald-500'
                            : 'bg-slate-900 hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500'
                        }`}
                      >
                        {isSavingTx && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        )}
                        <span>
                          {isIncome ? 'Catat Pemasukan' : 'Bayar & Catat'}
                        </span>
                      </button>
                    </div>
                  </form>
                </>
              )
            })()}
          </div>
        </div>
      )}

      <ConfirmDeleteModal
        isOpen={Boolean(subPendingDelete)}
        title="Hapus Langganan Patungan?"
        description="Daftar anggota dan catatan pembayaran langganan ini juga akan terhapus."
        details={
          subPendingDelete
            ? [
                { label: 'Layanan', value: subPendingDelete.name },
                {
                  label: 'Total Biaya',
                  value: `${formatRupiah(subPendingDelete.total_price || 0)}/bulan`,
                },
                {
                  label: 'Jatuh Tempo',
                  value: `Tanggal ${subPendingDelete.billing_day || 1}`,
                },
              ]
            : []
        }
        confirmLabel="Ya, Hapus Langganan"
        isDeleting={isDeletingSub}
        onCancel={() => setSubPendingDelete(null)}
        onConfirm={confirmDeleteSubscription}
      />

      {/* Popup Konfirmasi Pembayaran Anggota (Saat Centang "Sudah Bayar") */}
      {markPaidContext && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!isSavingMarkPaid) setMarkPaidContext(null)
          }}
        >
          <div
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            {(() => {
              const selectedWallet = wallets.find(
                (w) => w.id === markPaidWalletId,
              )
              const selectedWalletBal = selectedWallet
                ? walletBalances.get(selectedWallet.id) ??
                  (Number(selectedWallet.initial_balance) || 0)
                : 0
              return (
                <>
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        Konfirmasi Pembayaran
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {markPaidContext.member?.member_name} •{' '}
                        {markPaidContext.sub?.name}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isSavingMarkPaid}
                      onClick={() => setMarkPaidContext(null)}
                      className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <form
                    onSubmit={handleConfirmMarkPaid}
                    className="mt-4 space-y-3.5"
                  >
                    {/* Opsi Rapel (Jumlah Bulan) */}
                    {(() => {
                      const baseShare =
                        Number(markPaidContext.member?.share_amount) || 0
                      const safeMonths = Math.max(
                        1,
                        Math.min(24, Number(markPaidMonths) || 1),
                      )
                      const existingPaidUntil =
                        markPaidContext.member?.paid_until || null
                      const startMonth =
                        existingPaidUntil && existingPaidUntil >= billingMonth
                          ? addMonthsToYm(existingPaidUntil, 1)
                          : billingMonth
                      const endMonth = addMonthsToYm(startMonth, safeMonths - 1)
                      const periodPreview =
                        safeMonths > 1
                          ? `${formatYmShort(startMonth)} – ${formatYmShort(endMonth)} (Lunas s/d ${formatYmShort(endMonth)})`
                          : `${formatYmShort(startMonth)} (Lunas s/d ${formatYmShort(startMonth)})`

                      const applyMonths = (n) => {
                        const clamped = Math.max(1, Math.min(24, n))
                        setMarkPaidMonths(clamped)
                        if (baseShare > 0) {
                          setMarkPaidAmount(String(Math.round(baseShare * clamped)))
                        }
                      }

                      return (
                        <div className="space-y-2 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                          <div className="flex items-center justify-between gap-2">
                            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                              Jumlah Bulan (Rapel)
                            </label>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min={1}
                                max={24}
                                value={markPaidMonths}
                                onChange={(e) => {
                                  const raw = e.target.value
                                  if (raw === '') {
                                    setMarkPaidMonths('')
                                    return
                                  }
                                  const parsed = Number.parseInt(raw, 10)
                                  if (!Number.isNaN(parsed)) {
                                    applyMonths(parsed)
                                  }
                                }}
                                onBlur={() => {
                                  if (!markPaidMonths || Number(markPaidMonths) < 1) {
                                    applyMonths(1)
                                  }
                                }}
                                aria-label="Jumlah bulan rapel"
                                className="w-14 rounded-lg border border-slate-200 bg-white px-2 py-1 text-center text-xs font-bold text-slate-900 outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                              />
                              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                bln
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-1.5">
                            {[1, 2, 3, 6, 12].map((n) => {
                              const active = Number(markPaidMonths) === n
                              return (
                                <button
                                  key={n}
                                  type="button"
                                  onClick={() => applyMonths(n)}
                                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                                    active
                                      ? 'bg-emerald-600 text-white shadow-2xs'
                                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  {n} Bln
                                </button>
                              )
                            })}
                          </div>

                          <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                            Periode: {periodPreview}
                          </p>
                        </div>
                      )
                    })()}

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Nominal (Rp)
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          required
                          value={formatNumberInput(markPaidAmount)}
                          onChange={(e) =>
                            setMarkPaidAmount(
                              e.target.value.replace(/\D/g, ''),
                            )
                          }
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Tanggal Bayar
                        </label>
                        <input
                          type="date"
                          required
                          value={markPaidDate}
                          onChange={(e) => setMarkPaidDate(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-900 outline-none focus:border-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>
                    </div>

                    <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-3 text-xs dark:border-emerald-500/30 dark:bg-emerald-500/10">
                      <input
                        type="checkbox"
                        checked={markPaidAutoRecord}
                        onChange={(e) =>
                          setMarkPaidAutoRecord(e.target.checked)
                        }
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-emerald-600"
                      />
                      <span className="font-medium text-slate-800 dark:text-emerald-200">
                        Otomatis catat sebagai Pemasukan &amp; tambah saldo
                        dompet
                      </span>
                    </label>

                    {markPaidAutoRecord && (
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Dompet Tujuan
                        </label>
                        <div className="flex items-center gap-2">
                          {selectedWallet ? (
                            <WalletIcon
                              icon={selectedWallet.icon}
                              name={selectedWallet.name}
                              size="sm"
                            />
                          ) : (
                            <WalletIcon icon="wallet" size="sm" />
                          )}
                          <select
                            required
                            value={markPaidWalletId}
                            onChange={(e) =>
                              setMarkPaidWalletId(e.target.value)
                            }
                            className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-900 outline-none focus:border-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                          >
                            {wallets.length === 0 && (
                              <option value="">Belum ada dompet aktif</option>
                            )}
                            {wallets.map((w) => {
                              const bal =
                                walletBalances.get(w.id) ??
                                (Number(w.initial_balance) || 0)
                              return (
                                <option key={w.id} value={w.id}>
                                  {w.name} ({displayMoney(bal)})
                                </option>
                              )
                            })}
                          </select>
                        </div>
                        {selectedWallet && (
                          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                            Saldo saat ini: {displayMoney(selectedWalletBal)}
                          </p>
                        )}
                      </div>
                    )}

                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        type="button"
                        disabled={isSavingMarkPaid}
                        onClick={() => setMarkPaidContext(null)}
                        className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        disabled={
                          isSavingMarkPaid ||
                          (markPaidAutoRecord && wallets.length === 0)
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-60"
                      >
                        {isSavingMarkPaid && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        )}
                        <span>Konfirmasi Lunas</span>
                      </button>
                    </div>
                  </form>
                </>
              )
            })()}
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Batalkan Status Bayar (Uncheck) */}
      <ConfirmDeleteModal
        isOpen={Boolean(uncheckContext)}
        title={`Batalkan status bayar ${uncheckContext?.member?.member_name || ''}?`}
        description="Status anggota akan dikembalikan menjadi belum bayar."
        note={
          uncheckContext?.payment?.transaction_id
            ? 'Transaksi pemasukan terkait juga akan dihapus dan saldo dompet akan dikembalikan seperti semula.'
            : 'Tidak ada transaksi dompet yang terhubung dengan pembayaran ini.'
        }
        confirmLabel="Ya, Batalkan Lunas"
        isDeleting={isUnchecking}
        onCancel={() => setUncheckContext(null)}
        onConfirm={handleConfirmUncheck}
      />
    </div>
  )
}
