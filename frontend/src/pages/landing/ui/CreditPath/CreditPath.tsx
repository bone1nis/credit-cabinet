import { useEffect, useState } from 'react'
import { useMediaQuery } from '@/shared/lib'
import './CreditPath.scss'

type Actor = 'client' | 'system' | 'staff'

const actors: Record<Actor, string> = { client: 'Клиент', system: 'Правила банка', staff: 'Сотрудник' }

/** Реальные этапы заявки (статусы backend) в порядке прохождения. Описание — что видят стороны на каждом этапе. */
const nodes: { id: string; title: string; actor: Actor; text: string; see: string }[] = [
  { id: 'apply', title: 'Заявка', actor: 'client', text: 'Пять шагов, черновик сохраняется.', see: 'Платёж пересчитывается сразу' },
  { id: 'checks', title: 'Проверки', actor: 'system', text: 'Полнота, компания, кредитная история, оценка риска.', see: 'Этапы видны всем' },
  { id: 'decision', title: 'Решение', actor: 'system', text: 'Правила банка: одобрение, другие условия, ручная проверка или отказ.', see: 'Причины простыми словами' },
  { id: 'map', title: 'Карта решений', actor: 'system', text: 'Что не проходит и до двух проверенных вариантов.', see: 'Платёж, переплата, график' },
  { id: 'answer', title: 'Ответ клиента', actor: 'client', text: 'Выбор варианта или «ни один не подходит» с причиной.', see: 'Сотрудник видит ответ' },
  { id: 'staff', title: 'Решение сотрудника', actor: 'staff', text: 'Предложить условия, одобрить, запросить документы или отказать.', see: 'Клиент получает ответ' },
  { id: 'sign', title: 'Подписание', actor: 'client', text: 'Принятие предложения, договор, выдача.', see: 'Статус «Выдано»' },
]

export function CreditPath() {
  const [active, setActive] = useState(0)
  const [manual, setManual] = useState(false)
  const still = useMediaQuery('(prefers-reduced-motion: reduce)')
  // Этапы листаются сами, пока пользователь не выбрал этап вручную; при отключённом движении — только вручную.
  useEffect(() => {
    if (manual || still) return
    const timer = window.setTimeout(() => setActive((i) => (i + 1) % nodes.length), 3200)
    return () => window.clearTimeout(timer)
  }, [active, manual, still])
  const node = nodes[active]
  return (
    <div className="credit-path">
      <ol className="credit-path__rail">
        {nodes.map((n, i) => (
          <li key={n.id} className="credit-path__item">
            <button
              type="button"
              className={`credit-path__node credit-path__node_${n.actor}${i === active ? ' credit-path__node_on' : ''}${i < active ? ' credit-path__node_past' : ''}`}
              aria-pressed={i === active}
              onClick={() => { setManual(true); setActive(i) }}
            >
              <span className="credit-path__dot" aria-hidden>{i + 1}</span>
              <span className="credit-path__name">{n.title}</span>
              <span className="credit-path__actor">{actors[n.actor]}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="credit-path__detail" aria-live={manual ? 'polite' : 'off'} key={node.id}>
        <div>
          <span className={`credit-path__who credit-path__who_${node.actor}`}>{actors[node.actor]}</span>
          <h3>{node.title}</h3>
          <p>{node.text}</p>
        </div>
        <dl>
          <dt>Что видно</dt>
          <dd>{node.see}</dd>
        </dl>
      </div>
    </div>
  )
}
