import { useEffect } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '@alfalab/core-components-button'
import { demoActions } from '@/entities/demo'
import { launchScenario } from '@/features/demo-scenarios'
import { useLinkProps } from '@/shared/ui'
import { useDemoGuide } from '../../model/use-demo-guide'
import './DemoGuide.scss'

const roleName = { client: 'Клиент', bank: 'Сотрудник банка' } as const
const roleHome = { client: '/client', bank: '/bank' } as const

/**
 * Плавающий помощник сценария. Показывается, пока запущен сценарий; шаги отмечает по реальным действиям
 * (маршрут, статус и история заявки), поэтому «пропустить» шаг кнопкой нельзя.
 */
export function DemoGuide() {
  const { run, scenario, progress, application, pathname, activeRole, company } = useDemoGuide()
  const navigate = useNavigate()
  const link = useLinkProps()
  const collapsed = run?.collapsed ?? false
  const visible = Boolean(run && scenario && progress) && pathname !== '/'

  // Отступ внизу страницы, чтобы панель не перекрывала последние элементы (стиль — в DemoGuide.scss).
  useEffect(() => {
    const root = document.documentElement
    if (visible) root.dataset.demoGuide = collapsed ? 'collapsed' : 'open'
    else delete root.dataset.demoGuide
    return () => { delete root.dataset.demoGuide }
  }, [visible, collapsed])

  if (!run || !scenario || !progress || !visible) return null
  const current = progress.current
  const target = current?.goTo?.({ path: pathname, app: application, run, done: new Set(progress.done) })
  const wrongRole = current && activeRole && current.role !== activeRole
  const index = progress.finished ? progress.requiredTotal : Math.min(progress.requiredDone + 1, progress.requiredTotal)
  const restart = () => {
    void navigate(launchScenario(scenario, run.companyInn, run.role))
  }

  if (collapsed) {
    return (
      <section className="demo-guide demo-guide_collapsed" aria-label="Помощник сценария">
        <button type="button" className="demo-guide__pill" onClick={() => demoActions.setCollapsed(false)} aria-expanded={false}>
          <span className="demo-guide__ring" style={{ ['--p' as string]: `${progress.percent}%` }} aria-hidden />
          <span className="demo-guide__pillText">
            <b>Сценарий {scenario.letter}</b>
            <span>{progress.finished ? 'Пройден' : `Шаг ${index} из ${progress.requiredTotal} · ${current?.title ?? ''}`}</span>
          </span>
          <span className="demo-guide__pillAction">Развернуть</span>
        </button>
      </section>
    )
  }

  return (
    <section className="demo-guide" aria-label="Помощник сценария">
      <header className="demo-guide__head">
        <div className="demo-guide__titles">
          <span className="demo-guide__eyebrow">Сценарий {scenario.letter} · {company?.name ?? 'компания'}</span>
          <h2 className="demo-guide__title">{scenario.title}</h2>
        </div>
        <div className="demo-guide__tools">
          <button type="button" className="demo-guide__tool" onClick={restart}>Начать заново</button>
          <button type="button" className="demo-guide__tool" onClick={() => demoActions.setCollapsed(true)} aria-expanded>Свернуть</button>
        </div>
      </header>

      <div className="demo-guide__roleRow">
        <span className={`demo-guide__role demo-guide__role_${activeRole ?? 'none'}`}>
          Вы сейчас: {activeRole ? roleName[activeRole] : 'вне кабинета'}
        </span>
        <span className="demo-guide__count">{progress.finished ? 'Все шаги пройдены' : `Шаг ${index} из ${progress.requiredTotal}`}</span>
      </div>
      <div className="demo-guide__bar" role="progressbar" aria-label="Прогресс сценария" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent}>
        <span style={{ width: `${progress.percent}%` }} />
      </div>

      <div className="demo-guide__body">
        <ol className="demo-guide__steps">
          {scenario.steps.map((step) => {
            const done = progress.done.includes(step.id)
            const isCurrent = current?.id === step.id
            return (
              <li key={step.id} className={`demo-guide__step${done ? ' demo-guide__step_done' : ''}${isCurrent ? ' demo-guide__step_current' : ''}`} aria-current={isCurrent ? 'step' : undefined}>
                <span className="demo-guide__mark" aria-hidden>{done ? '✓' : ''}</span>
                <span className="demo-guide__stepText">
                  {step.title}
                  {step.optional && <i> · по желанию</i>}
                  <span className="demo-guide__sr">{done ? ' — выполнено' : isCurrent ? ' — текущий шаг' : ''}</span>
                </span>
                <span className={`demo-guide__who demo-guide__who_${step.role}`}>{step.role === 'client' ? 'Клиент' : 'Сотрудник'}</span>
              </li>
            )
          })}
        </ol>

        <div className="demo-guide__now" aria-live="polite">
          {progress.finished && !current ? (
            <>
              <b>Сценарий пройден.</b>
              <p>Все обязательные шаги выполнены по реальным данным заявки. Можно начать заново или выбрать другой сценарий.</p>
            </>
          ) : current ? (
            <>
              {progress.finished && <p><b>Сценарий пройден.</b> Остался необязательный шаг:</p>}
              <b>{current.title}</b>
              <p>{current.todo}</p>
              {application?.number && scenario.bind === 'client-draft' && current.role === 'bank' && (
                <p>Ваша заявка в очереди — <b className="demo-guide__num">{application.number}</b>. Кнопка ниже откроет её сразу.</p>
              )}
              {current.file && <a className="demo-guide__file" href={current.file.href} download>{current.file.label}</a>}
            </>
          ) : null}
          {run.companyInn !== scenario.companyInn && (
            <p className="demo-guide__note">Выбрана не рекомендуемая компания: решение банка может отличаться от описания сценария.</p>
          )}
        </div>
      </div>

      <footer className="demo-guide__actions">
        {wrongRole && current && (
          <Button view="accent" size={40} {...link(roleHome[current.role])}>
            Переключиться: {roleName[current.role]}
          </Button>
        )}
        {!wrongRole && target && target !== pathname && (
          <Button view="secondary" size={40} {...link(target)}>Перейти к нужному экрану</Button>
        )}
        {progress.finished && (
          <>
            <Button view="accent" size={40} onClick={restart}>Начать заново</Button>
            <Button view="secondary" size={40} {...link('/demo')}>Другие сценарии</Button>
          </>
        )}
        {!progress.finished && (
          <Button view="text" size={40} {...link('/demo')}>Все сценарии</Button>
        )}
      </footer>
    </section>
  )
}
