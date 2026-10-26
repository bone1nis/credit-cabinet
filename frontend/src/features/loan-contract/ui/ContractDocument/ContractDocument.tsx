import { dateLong, dateShort, dateTime, months, ratePercent, rub } from '@/shared/lib'
import type { ContractSignature, LoanContract } from '../../model/contract'
import './ContractDocument.scss'

const LENDER = 'АО «Альфа-Банк»'
/** Плитка водяного знака: повторяется фоном на всю высоту документа, включая график, и печатается вместе с ним. */
const WATERMARK = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="240"><text x="180" y="130" text-anchor="middle" transform="rotate(-30 180 120)" '
  + 'font-family="Arial, sans-serif" font-size="26" font-weight="800" letter-spacing="3" fill="rgba(239,49,36,0.11)">ОБРАЗЕЦ · ДЕМО</text></svg>',
)}")`
/** Суммы графика — до копеек, как в банковском документе. */
const kop = (value: number) => `${new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)}\u00a0₽`

/** Штамп электронной подписи, как в отметках ЭДО: кто, когда, идентификатор ключа. */
function SignatureStamp({ title, signature }: { title: string; signature: ContractSignature }) {
  return (
    <div className="loan-contract__stamp">
      <b>{title}</b>
      <span>Подписант: {signature.signer}</span>
      <span>Дата и время: {dateTime(signature.at)}</span>
      <span>Ключ ПЭП: {signature.keyId}</span>
      <span>Код подтверждения: push-уведомление на {signature.phone}</span>
    </div>
  )
}

/**
 * Синтетический кредитный договор: условия принятого предложения, график платежей и отметки подписи.
 * Водяные знаки «Образец» печатаются вместе с документом — это не настоящий договор банка.
 */
export function ContractDocument({ contract }: { contract: LoanContract }) {
  const { borrower, signature } = contract
  const bankSignature = signature && { ...signature, signer: 'Уполномоченный сотрудник банка', keyId: `${signature.keyId.slice(8)}${signature.keyId.slice(0, 8)}` }
  return (
    <article className="loan-contract" aria-label={`Кредитный договор № ${contract.number}`}>
      <div className="loan-contract__watermark" style={{ backgroundImage: WATERMARK }} aria-hidden />
      <div className="loan-contract__banner">Синтетический документ для демонстрации · не является договором и офертой</div>
      <header className="loan-contract__head">
        <h1>Кредитный договор № {contract.number}</h1>
        <p className="loan-contract__subtitle">{contract.productName}</p>
        <div className="loan-contract__place">
          <span>г. Москва</span>
          <span>{dateLong(contract.date)}{signature ? '' : ' (проект)'}</span>
        </div>
      </header>

      <p>
        <b>{LENDER}</b>, именуемое в дальнейшем «Кредитор», с одной стороны, и <b>{borrower.name}</b> (ИНН {borrower.inn}
        {borrower.ogrn ? `, ОГРН ${borrower.ogrn}` : ''}), именуемое в дальнейшем «Заёмщик», от имени которого на основании Устава действует{' '}
        {borrower.position.toLowerCase()} {borrower.signer}, с другой стороны, заключили настоящий договор о нижеследующем.
      </p>

      <h2>1. Предмет договора</h2>
      <p>1.1. Кредитор предоставляет Заёмщику кредит в сумме <b>{rub(contract.amount)}</b> на срок <b>{months(contract.term)}</b>, а Заёмщик обязуется возвратить кредит и уплатить проценты на условиях договора.</p>
      <p>1.2. Цель кредита: {contract.purpose || 'не указана'}{contract.what ? ` — ${contract.what}` : ''}.</p>
      <p>1.3. Кредит зачисляется на расчётный счёт Заёмщика № {borrower.account} в течение одного рабочего дня после подписания договора.</p>

      <h2>2. Проценты и платежи</h2>
      <p>2.1. Процентная ставка — <b>{ratePercent(contract.rate)} годовых</b>. Проценты начисляются на остаток основного долга за фактическое число дней пользования кредитом.</p>
      <p>2.2. Кредит погашается ежемесячными аннуитетными платежами по <b>{kop(contract.payment)}</b> по графику (Приложение 1). Первый платёж — {dateShort(contract.firstPaymentDate)}.</p>
      <p>2.3. Сумма всех платежей — {kop(contract.total)}, из них проценты — {kop(contract.overpayment)}.</p>
      <p>2.4. Досрочное погашение полностью или частично — без комиссии, по заявлению в интернет-банке не позднее чем за один рабочий день.</p>

      <h2>3. Обязанности и ответственность</h2>
      <p>3.1. Заёмщик использует кредит по цели из п. 1.2 и по запросу Кредитора предоставляет бухгалтерскую отчётность и выписки по счетам.</p>
      <p>3.2. За просрочку платежа начисляется неустойка 0,1% от просроченной суммы за каждый день просрочки.</p>
      <p>3.3. Кредитор вправе потребовать досрочного возврата кредита при просрочке более 30 дней или нецелевом использовании средств.</p>

      <h2>4. Электронная подпись</h2>
      <p>4.1. Договор подписывается простой электронной подписью в интернет-банке: Заёмщик подтверждает подписание одноразовым кодом из push-уведомления приложения банка на телефон Заёмщика. Подписанный так договор равнозначен документу на бумаге с собственноручной подписью.</p>

      <h2>5. Подписи сторон</h2>
      <div className="loan-contract__parties">
        <div>
          <b>Кредитор</b>
          <span>{LENDER}</span>
          {bankSignature ? <SignatureStamp title="Подписано электронной подписью" signature={bankSignature} /> : <span className="loan-contract__line">Ожидает подписания</span>}
        </div>
        <div>
          <b>Заёмщик</b>
          <span>{borrower.name}{borrower.address ? `, ${borrower.address}` : ''}</span>
          {signature ? <SignatureStamp title="Подписано простой электронной подписью" signature={signature} /> : <span className="loan-contract__line">Ожидает подписания</span>}
        </div>
      </div>

      <section className="loan-contract__appendix">
        <h2>Приложение 1. График платежей</h2>
        <table>
          <thead>
            <tr><th scope="col">№</th><th scope="col">Дата</th><th scope="col">Платёж</th><th scope="col" className="loan-contract__detail">Основной долг</th><th scope="col" className="loan-contract__detail">Проценты</th><th scope="col">Остаток</th></tr>
          </thead>
          <tbody>
            {contract.schedule.map((r) => (
              <tr key={r.number}>
                <td>{r.number}</td><td>{dateShort(r.date)}</td><td>{kop(r.payment)}</td><td className="loan-contract__detail">{kop(r.principal)}</td><td className="loan-contract__detail">{kop(r.interest)}</td><td>{kop(r.balance)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><th scope="row" colSpan={2}>Итого</th><td>{kop(contract.total)}</td><td className="loan-contract__detail">{kop(contract.amount)}</td><td className="loan-contract__detail">{kop(contract.overpayment)}</td><td /></tr>
          </tfoot>
        </table>
      </section>
    </article>
  )
}
