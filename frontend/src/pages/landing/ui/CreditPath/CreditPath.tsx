import { useState } from 'react'
import './CreditPath.scss'

type Actor = 'client' | 'system' | 'staff'

const actors: Record<Actor, string> = { client: 'Клиент', system: 'Правила банка', staff: 'Сотрудник' }

/** Реальные этапы заявки (статусы backend) в порядке прохождения. Описание — что видят стороны на каждом этапе. */
const nodes: { id: string; title: string; actor: Actor; text: string; see: string; scenario: string }[] = [
  { id: 'apply', title: 'Заявка', actor: 'client', text: 'Пять шагов: параметры, компания, финансы, документы, проверка. Данные компании и обороты подставляются, черновик сохраняется.', see: 'Платёж пересчитывается по мере заполнения', scenario: 'A' },
  { id: 'checks', title: 'Проверки', actor: 'system', text: 'Полнота заявки, данные компании и кредитная история, оценка риска. Сбой внешней проверки не теряет заявку — повтор идёт автоматически.', see: 'Этапы и история видны клиенту и сотруднику', scenario: 'A' },
  { id: 'decision', title: 'Решение', actor: 'system', text: 'Детерминированные правила: одобрение, другие условия, ручная проверка или отказ. Одинаковые данные всегда дают одинаковый результат.', see: 'Результат с причинами, без технических кодов', scenario: 'B' },
  { id: 'map', title: 'Карта решений', actor: 'system', text: 'Что именно не проходит, что поможет и что нет, и до двух вариантов, которые уже прошли все правила продукта.', see: 'Платёж, переплата, график, покрытие покупки', scenario: 'C' },
  { id: 'answer', title: 'Ответ клиента', actor: 'client', text: 'Клиент выбирает вариант или отвечает «ни один не подходит» с причиной. Ответ сохраняется в той же заявке.', see: 'Сотрудник видит ответ в карточке', scenario: 'D' },
  { id: 'staff', title: 'Решение сотрудника', actor: 'staff', text: 'Предложить условия, одобрить, запросить документы или отказать. Объяснение решения и черновик системы — рядом.', see: 'Клиент получает предложение или запрос', scenario: 'E' },
  { id: 'sign', title: 'Подписание', actor: 'client', text: 'Принятие предложения, подписание договора и выдача. Все этапы остаются в истории заявки.', see: 'Статус «Выдано»', scenario: 'A' },
]

export function CreditPath() {
  const [active, setActive] = useState(0)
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
              onClick={() => setActive(i)}
            >
              <span className="credit-path__dot" aria-hidden>{i + 1}</span>
              <span className="credit-path__name">{n.title}</span>
              <span className="credit-path__actor">{actors[n.actor]}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="credit-path__detail" aria-live="polite" key={node.id}>
        <div>
          <span className={`credit-path__who credit-path__who_${node.actor}`}>{actors[node.actor]}</span>
          <h3>{node.title}</h3>
          <p>{node.text}</p>
        </div>
        <dl>
          <dt>Что видно</dt>
          <dd>{node.see}</dd>
          <dt>Где проверить</dt>
          <dd>Сценарий {node.scenario}</dd>
        </dl>
      </div>
    </div>
  )
}
