import { Typography } from '@alfalab/core-components-typography'
import './HowItWorks.scss'

const steps = [
  { title: 'Проверяем заявку', text: 'По правилам банка, за несколько минут' },
  { title: 'Объясняем ограничения', text: 'Что именно мешает кредиту и почему' },
  { title: 'Предлагаем допустимые пути', text: 'Проверенные варианты суммы и срока' },
  { title: 'Продолжаем с банком', text: 'Согласование — в той же заявке' },
] as const

/** Идея продукта в четыре шага. Это пояснение, а не реклама: без кнопок, спокойный нейтральный фон. */
export function HowItWorks({ compact = false }: { compact?: boolean }) {
  return (
    <section className={compact ? 'how-it-works how-it-works_compact' : 'how-it-works'} aria-labelledby="how-it-works-title">
      <Typography.Title tag="h2" view="xsmall" font="system" id="how-it-works-title" className="how-it-works__title">
        Как работает Альфа.Навигатор
      </Typography.Title>
      <ol className="how-it-works__steps">
        {steps.map((step, i) => (
          <li key={step.title} className="how-it-works__step">
            <span className="how-it-works__num" aria-hidden>{i + 1}</span>
            <span className="how-it-works__body">
              <Typography.Text view="primary-medium" weight="medium" tag="span" className="how-it-works__stepTitle">{step.title}</Typography.Text>
              {!compact && <Typography.Text view="primary-small" color="secondary" tag="span">{step.text}</Typography.Text>}
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}
