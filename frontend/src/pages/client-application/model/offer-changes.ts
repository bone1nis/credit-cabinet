import { months, ratePercent, rub } from '@/shared/lib'

/**
 * «Что это значит для вас» в предложении банка — только по данным и только ненулевые различия.
 * Платежи сравниваются каждый по своей ставке, поэтому разница ставок называется явно.
 */
export function offerChanges({ diffPay, diffTerm, diffAmount, requestedRate, offerRate }: {
  /** Платёж по запросу минус платёж по предложению, целые рубли. */
  diffPay: number
  /** Срок предложения минус запрошенный. */
  diffTerm: number
  /** Запрошенная сумма минус сумма предложения. */
  diffAmount: number
  requestedRate: number
  offerRate: number
}): string[] {
  const lines: string[] = []
  const term = diffTerm > 0 ? `срок длиннее на ${months(diffTerm)}` : diffTerm < 0 ? `срок короче на ${months(-diffTerm)}` : null
  const pay = diffPay > 0 ? `Платёж ниже на ${rub(diffPay)} в месяц` : diffPay < 0 ? `Платёж выше на ${rub(-diffPay)} в месяц` : null
  if (pay) lines.push(`${pay}${term ? `, ${term}` : ''}.`)
  else if (term) lines.push(`${term[0].toUpperCase()}${term.slice(1)}, платёж тот же.`)
  if (diffAmount > 0) lines.push(`Сумма меньше на ${rub(diffAmount)} — эту часть нужно будет оплатить из собственных средств.`)
  else if (diffAmount < 0) lines.push(`Сумма больше на ${rub(-diffAmount)}.`)
  lines.push(Math.abs(offerRate - requestedRate) < 1e-9
    ? `Ставка та же — ${ratePercent(offerRate)} годовых.`
    : `Ставка ${ratePercent(offerRate)} вместо ${ratePercent(requestedRate)} годовых — платёж по предложению посчитан по ней.`)
  return lines
}
