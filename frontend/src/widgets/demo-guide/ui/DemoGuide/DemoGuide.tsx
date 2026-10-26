import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '@alfalab/core-components-button'
import { statusLabel } from '@/entities/application'
import { demoActions } from '@/entities/demo'
import { generateTestApplications, launchScenario } from '@/features/demo-scenarios'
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
  const { run, scenario, progress, application, pathname, activeRole } = useDemoGuide()
  const navigate = useNavigate()
  const link = useLinkProps()
  const collapsed = run?.collapsed ?? false
  const [showSteps, setShowSteps] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [busy, setBusy] = useState<'idle' | 'working' | 'done' | 'error'>('idle')
  const generate = async () => {
    setBusy('working')
    try {
      await generateTestApplications()
      setBusy('done')
    } catch {
      setBusy('error')
    }
  }
  const visible = Boolean(run && scenario && progress) && pathname !== '/'

  const ref = useRef<HTMLElement>(null)

  // Отступ внизу страницы, чтобы панель не перекрывала последние элементы (стиль — в DemoGuide.scss).
  useEffect(() => {
    const root = document.documentElement
    if (visible) root.dataset.demoGuide = collapsed ? 'collapsed' : 'open'
    else delete root.dataset.demoGuide
    return () => { delete root.dataset.demoGuide }
  }, [visible, collapsed])

  // Сколько места помощник занимает снизу экрана: --demo-guide-space — запас прокрутки страницы,
  // --demo-guide-dock — высота плашки, прижатой к низу на телефоне (над ней поднимается уведомление).
  useEffect(() => {
    const node = ref.current
    if (!visible || !node) return
    const root = document.documentElement
    const measure = () => {
      const rect = node.getBoundingClientRect()
      const space = Math.max(0, Math.round(window.innerHeight - rect.top))
      root.style.setProperty('--demo-guide-space', `${space}px`)
      root.style.setProperty('--demo-guide-dock', rect.width > window.innerWidth * 0.6 ? `${space}px` : '0px')
    }
    measure()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(node)
    window.addEventListener('resize', measure)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', measure)
      root.style.removeProperty('--demo-guide-space')
      root.style.removeProperty('--demo-guide-dock')
    }
  }, [visible, collapsed, showSteps])

  if (!run || !scenario || !progress || !visible) return null
  const current = progress.current
  const target = current?.goTo?.({ path: pathname, app: application, run, done: new Set(progress.done) })
  const wrongRole = current && activeRole && current.role !== activeRole
  const index = progress.finished ? progress.requiredTotal : Math.min(progress.requiredDone + 1, progress.requiredTotal)
  // Свои данные в анкете могут привести к другому решению, чем у сценария: тогда его шаги уже не выполнить как написано.
  const status = application?.status
  const diverged = Boolean(status && scenario.bind === 'client-draft' && !progress.finished && !scenario.expectedStatuses.includes('manual_review')
    && ((['manual_review', 'declined'] as const).some((x) => x === status) && !scenario.expectedStatuses.includes(status!)
      || status === 'approved' && scenario.expectedStatuses.includes('declined')))
  const restart = () => {
    void navigate(launchScenario(scenario, run.companyInn, run.role))
  }

  if (collapsed) {
    return (
      <section ref={ref} className="demo-guide demo-guide_collapsed" aria-label="Помощник сценария">
        <button type="button" className="demo-guide__pill" onClick={() => demoActions.setCollapsed(false)} aria-expanded={false}>
          <span className="demo-guide__pillText">
            <b>Сценарий {scenario.letter}{progress.finished ? ' пройден' : ` · шаг ${index} из ${progress.requiredTotal}`}</b>
            <span>{progress.finished ? scenario.title : current?.title ?? ''}</span>
          </span>
          <span className="demo-guide__chev" aria-hidden>▴</span>
          <span className="demo-guide__sr">Развернуть</span>
          <span className="demo-guide__pillBar" style={{ ['--p' as string]: `${progress.percent}%` }} aria-hidden />
        </button>
      </section>
    )
  }

  const stepsRequired = scenario.steps.filter((st) => !st.optional)
  // Главное действие одно: переключить роль, перейти на нужный экран или начать заново после прохождения.
  const primary = diverged
    ? { label: 'Начать заново с данными сценария', props: { onClick: restart }, view: 'accent' as const }
    : wrongRole && current
    ? { label: `Переключиться: ${roleName[current.role]}`, props: link(roleHome[current.role]), view: 'accent' as const }
    : target && target !== pathname && !progress.finished
      ? { label: 'Перейти к экрану', props: link(target), view: 'secondary' as const }
      : null

  return (
    <section ref={ref} className="demo-guide" aria-label="Помощник сценария">
      <div className="demo-guide__progress">
        <button type="button" className="demo-guide__count" aria-expanded onClick={() => demoActions.setCollapsed(true)}>
          <span>Сценарий <b>{scenario.letter}</b> · {progress.finished ? 'пройден' : `шаг ${index} из ${progress.requiredTotal}`}</span>
          <span className="demo-guide__chev" aria-hidden>▾</span>
          <span className="demo-guide__sr">Свернуть</span>
        </button>
        <div className="demo-guide__bar" role="progressbar" aria-label="Прогресс сценария" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent}>
          {stepsRequired.map((st) => (
            <span key={st.id} className={progress.done.includes(st.id) ? 'demo-guide__seg demo-guide__seg_done' : current?.id === st.id ? 'demo-guide__seg demo-guide__seg_now' : 'demo-guide__seg'} />
          ))}
        </div>
      </div>

      <div className="demo-guide__now" key={current?.id ?? 'done'} aria-live="polite">
        {progress.finished && !current ? (
          <>
            <b>Сценарий пройден</b>
            <p>Все обязательные шаги выполнены по реальным данным заявки.</p>
          </>
        ) : current ? (
          <>
            <b>
              {current.title}
              {activeRole && (
                <span className={`demo-guide__role demo-guide__role_${current.role}`}>{roleName[current.role]}{wrongRole ? '' : ' · это вы'}</span>
              )}
            </b>
            {diverged && status ? (
              <p role="note">
                Ваши данные дали другой исход: заявка получила статус «{statusLabel(status)}», а сценарий {scenario.letter} рассчитан на «{scenario.outcome}».
                {status === 'manual_review'
                  ? ' Заявку теперь рассматривает сотрудник банка — переключитесь на роль «Сотрудник банка» и откройте её в очереди, либо начните сценарий заново с данными по умолчанию.'
                  : ' Начните сценарий заново и оставьте данные компании по умолчанию, чтобы пройти его как описано.'}
              </p>
            ) : (
              <p>{current.todo}</p>
            )}
            {application?.number && scenario.bind === 'client-draft' && current.role === 'bank' && (
              <p>Ваша заявка в очереди — <b className="demo-guide__num">{application.number}</b>.</p>
            )}
            {current.action === 'generate-applications' && (
              <div className="demo-guide__op">
                <Button view="secondary" size={32} loading={busy === 'working'} onClick={() => void generate()}>Создать тестовые заявки</Button>
                {busy === 'done' && <span role="status">Готово: заявки в очереди.</span>}
                {busy === 'error' && <span role="alert">Не удалось создать заявки — нужна роль сотрудника.</span>}
              </div>
            )}
          </>
        ) : null}
      </div>

      <div className="demo-guide__actions">
        {primary && <Button view={primary.view} size={32} {...primary.props}>{primary.label}</Button>}
        {progress.finished && <Button view="accent" size={32} onClick={restart}>Начать заново</Button>}
        <div className="demo-guide__menu">
          <button type="button" className="demo-guide__more" aria-haspopup="menu" aria-expanded={menuOpen} aria-label="Ещё" onClick={() => setMenuOpen((v) => !v)}>⋯</button>
          {menuOpen && (
            <div className="demo-guide__popover" role="menu">
              <button type="button" role="menuitem" onClick={() => { setShowSteps((v) => !v); setMenuOpen(false) }}>{showSteps ? 'Скрыть шаги' : 'Все шаги'}</button>
              {!progress.finished && <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); restart() }}>Начать заново</button>}
              <a role="menuitem" {...link('/demo')} onClick={(e) => { setMenuOpen(false); link('/demo').onClick(e) }}>Все сценарии</a>
              <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); demoActions.setCollapsed(true) }}>Свернуть</button>
            </div>
          )}
        </div>
      </div>

      {showSteps && (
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
      )}
    </section>
  )
}
