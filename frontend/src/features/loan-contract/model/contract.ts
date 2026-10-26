import { annuitySchedule, applicationRate, products, type Application } from '@/entities/application'

/**
 * Синтетический кредитный договор из данных заявки: стороны, условия принятого предложения и график платежей.
 * Юридической силы не имеет — документ показывает клиенту, что именно он подписывает, и остаётся в заявке после выдачи.
 */
export interface LoanContract {
  number: string
  /** Дата договора: подписание, если оно было, иначе сегодня (проект). */
  date: string
  productName: string
  purpose: string
  what: string
  amount: number
  term: number
  rate: number
  payment: number
  total: number
  overpayment: number
  firstPaymentDate: string
  schedule: { number: number; date: string; payment: number; principal: number; interest: number; balance: number }[]
  borrower: {
    name: string
    inn: string
    ogrn: string | null
    address: string | null
    signer: string
    position: string
    phone: string
    /** Расчётный счёт для зачисления — условный, с маской. */
    account: string
  }
  signature: ContractSignature | null
}

export interface ContractSignature {
  at: string
  signer: string
  /** Идентификатор ключа простой электронной подписи: стабилен для заявки и момента подписания. */
  keyId: string
  /** Телефон, на который имитирована отправка push-уведомления с кодом, с маской. */
  phone: string
}

/** Короткий стабильный хеш (FNV-1a) — для номеров и идентификаторов подписи без случайности между рендерами. */
export function shortHash(value: string, length = 16) {
  let out = ''
  for (let seed = 0; out.length < length; seed++) {
    let h = 0x811c9dc5 ^ seed
    for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 0x01000193)
    out += (h >>> 0).toString(16).padStart(8, '0')
  }
  return out.slice(0, length).toUpperCase()
}

const addMonths = (iso: string, n: number) => {
  const d = new Date(iso)
  const day = d.getDate()
  d.setDate(1)
  d.setMonth(d.getMonth() + n)
  // 31 января + 1 месяц — последний день февраля, а не 3 марта.
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()))
  return d.toISOString()
}

export const maskPhone = (phone: string) => {
  const d = phone.replace(/\D/g, '')
  return d.length < 4 ? phone : `+7 ••• •••-${d.slice(-4, -2)}-${d.slice(-2)}`
}

/** Момент подписания — переход заявки в «Выдано» из истории. */
export const signedAt = (application: Application) =>
  application.history.findLast((h) => h.to === 'issued')?.at ?? null

export function buildContract(application: Application, now = new Date().toISOString()): LoanContract | null {
  const offer = application.offer
  if (!offer) return null
  const { form } = application
  const rate = applicationRate(application)
  const { rows, payment, total, overpayment } = annuitySchedule(offer.amount, offer.term, rate)
  const at = signedAt(application)
  const date = at ?? now
  const inn = form.company?.inn || form.inn
  return {
    number: `КД-${application.number}`,
    date,
    productName: products[application.product].name,
    purpose: form.purpose,
    what: form.what,
    amount: offer.amount,
    term: offer.term,
    rate,
    payment,
    total,
    overpayment,
    firstPaymentDate: addMonths(date, 1),
    schedule: rows.map((r) => ({ ...r, date: addMonths(date, r.number) })),
    borrower: {
      name: form.company?.name || 'Заёмщик',
      inn,
      ogrn: form.company?.ogrn ?? null,
      address: form.company?.address ?? null,
      signer: form.company?.director || form.contactName,
      position: form.position || 'Генеральный директор',
      phone: form.phone,
      account: `40702 810 •••• •••• ${shortHash(inn, 4).replace(/\D/g, '7').padEnd(4, '0')}`,
    },
    signature: at
      ? { at, signer: form.contactName || form.company?.director || 'Заёмщик', keyId: shortHash(`${application.id}:${at}`), phone: maskPhone(form.phone) }
      : null,
  }
}
