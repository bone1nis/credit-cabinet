import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@alfalab/core-components-button'
import { Plate } from '@alfalab/core-components-plate'
import { Textarea } from '@alfalab/core-components-textarea'
import { ApiError } from '@/shared/api'
import { Caption, Hint, SubTitle } from '@/shared/ui'
import { rub } from '@/shared/lib'
import { askAssistant, getAssistantStatus } from '../../api/chat'
import { sourceKey, type ChatMessage, type ChatReply, type ChatSource, type ChatTurn } from '../../model/types'
import './ResultAssistant.scss'

const fallbackText: Record<NonNullable<ChatReply['fallbackReason']>, string> = {
  disabled: 'Нейросеть отключена — показано шаблонное пояснение.',
  unavailable: 'Нейросеть сейчас недоступна — показано шаблонное пояснение.',
  invalid_output: 'Ответ нейросети не прошёл проверку — показано шаблонное пояснение.',
  busy: 'Нейросеть занята — показано шаблонное пояснение.',
  routing_conflict: 'Использовано шаблонное пояснение: тема вопроса уточнена правилами.',
}

function Evidence({ reply }: { reply: ChatReply }) {
  const label = (path: string) => {
    const names: Record<string, string> = { minimum_balance: 'Минимальный остаток', cash_gap: 'Дефицит', loan_payment: 'Платёж',
      first_gap_date: 'Первый отрицательный остаток', min_payment_reserve: 'Запас после платежа', amount: 'Сумма',
      term_months: 'Срок в месяцах', monthly_payment: 'Платёж в месяц', total_cost: 'Общая выплата', purchase_shortfall: 'Недостаток на покупку' }
    return (path.includes('.scenario.') ? 'Сценарий · ' : path.includes('.baseline.') ? 'База · ' : '') + (names[path.split('.').at(-1)!] ?? 'Основание')
  }
  const metadata = ['data_origin', 'id', 'product_id', 'validation_state', 'outcome', 'kind', 'reliability', 'model_mode']
  const items = reply.citations.filter(c => !metadata.includes(c.path.split('.').at(-1)!))
  return items.length > 0 && <details className="result-assistant__evidence"><summary>На чём основан ответ</summary><ul>
    {items.map((item, i) => <li key={i}><b>{label(item.path)}:</b> {typeof item.value === 'number' && !item.path.endsWith('term_months')
      ? rub(item.value) : item.value == null ? 'Неизвестно' : typeof item.value === 'string' ? item.value : JSON.stringify(item.value)}</li>)}
  </ul></details>
}

function Conversation({ source }: { source: ChatSource }) {
  const [question, setQuestion] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [stale, setStale] = useState(false)
  const controller = useRef<AbortController | null>(null)
  const contextId = useRef<string | null>(null)
  const history = useRef<ChatTurn[]>([])
  useEffect(() => () => controller.current?.abort(), [])

  function clear() {
    controller.current?.abort()
    controller.current = null
    contextId.current = null
    history.current = []
    setMessages([]); setPending(false); setError(null); setStale(false)
  }

  async function send(event: FormEvent) {
    event.preventDefault()
    const text = question.trim()
    if (!text || text.length > 2000 || controller.current || stale) return
    const current = new AbortController()
    controller.current = current
    setPending(true); setError(null)
    try {
      const reply = await askAssistant(source, text, history.current, contextId.current, current.signal)
      if (current.signal.aborted) return
      contextId.current = reply.contextId
      history.current = [...history.current, { contextId: reply.contextId, question: text, intent: reply.intent }].slice(-4)
      setMessages(previous => [...previous, { question: text, reply }])
      setQuestion('')
    } catch (e) {
      if (current.signal.aborted) return
      if (e instanceof ApiError && e.status === 409) { setMessages([]); history.current = []; contextId.current = null; setStale(true) }
      setError(e instanceof Error ? e.message : 'Не удалось получить пояснение. Попробуйте ещё раз.')
    } finally {
      if (controller.current === current) { controller.current = null; setPending(false) }
    }
  }

  const suggestions = source.kind === 'application'
    ? ['Почему заявка не прошла?', 'Сравни проверенные варианты', 'Что делать дальше?']
    : ['Что означает кассовый разрыв?', 'Какой запас после платежа?', 'Каких данных не хватает?']
  return <div className="result-assistant__body stack">
    <SubTitle>Вопросы по текущему результату</SubTitle>
    <Hint>Помощник объясняет данные и проверенные варианты. Новые условия нужно рассчитать и проверить отдельно; чат не меняет заявку и не принимает предложение за вас.</Hint>
    <div className="row-wrap">{suggestions.map(text => <Button key={text} type="button" size={32} view="secondary" disabled={pending || stale}
      onClick={() => setQuestion(text)}>{text}</Button>)}</div>
    <div role="log" aria-label="Переписка с помощником" aria-relevant="additions" className="result-assistant__messages">
      {messages.map((message, i) => <article key={i} className="result-assistant__message u-enter">
        <div className="result-assistant__question"><b>Вы</b><p>{message.question}</p></div>
        <div className="result-assistant__answer"><b>Помощник</b>
          <Caption>{message.reply.mode === 'llm' ? 'Вопрос разобран с помощью ИИ' : fallbackText[message.reply.fallbackReason ?? 'unavailable']}</Caption>
          <p>{message.reply.answer}</p>
          {message.reply.warnings.length > 0 && <ul className="result-assistant__warnings">{message.reply.warnings.map((warning, j) => <li key={j}>{warning}</li>)}</ul>}
          <Evidence reply={message.reply} />
          {message.reply.requiresHuman && <Hint>Для уточнения сведений или условий обратитесь к сотруднику банка.</Hint>}
        </div>
      </article>)}
    </div>
    {pending && <div role="status">Готовим пояснение…</div>}
    {error && <div data-testid="assistant-error"><Plate view="attention" rounded>{error} Основные действия на странице доступны.
      {stale && source.kind === 'application' && <Button type="button" view="secondary" size={32} onClick={() => window.location.reload()}>Обновить страницу</Button>}
    </Plate></div>}
    <form onSubmit={event => void send(event)} className="stack stack--sm">
      <Textarea block label="Вопрос помощнику" aria-label="Вопрос помощнику" value={question} maxLength={2000}
        disabled={pending || stale} onChange={event => setQuestion(event.target.value)} />
      <div className="row-wrap">
        <Button type="submit" view="primary" size={40} loading={pending} disabled={pending || stale || !question.trim()}>Получить пояснение</Button>
        <Button type="button" view="secondary" size={40} onClick={clear}>Начать новый диалог</Button>
      </div>
      <Caption>При изменении заявки или сценария переписка начинается заново. Диалог хранится только до ухода с этого экрана.</Caption>
    </form>
  </div>
}

export function ResultAssistant({ source }: { source: ChatSource }) {
  const [open, setOpen] = useState(false)
  // Чат по умолчанию выключен (CHAT_MODE=Disabled): без включённого помощника блок не показывается совсем.
  const status = useQuery({ queryKey: ['assistant-status'], queryFn: getAssistantStatus, staleTime: Infinity, retry: false })
  if (!status.data?.enabled) return null
  return <details className="result-assistant" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Обсудить результат с помощником</summary>
    {open && <Conversation key={sourceKey(source)} source={source} />}
  </details>
}
