import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '@alfalab/core-components-button'
import { demoActions, findDemoCompany, useDemoDrawer, useDemoRun } from '@/entities/demo'
import { generateTestApplications, launchScenario, resetDemoData, scenarios } from '@/features/demo-scenarios'
import { useSessionRole } from '@/shared/api'
import { useLinkProps } from '@/shared/ui'
import './DemoDrawer.scss'

type Tab = 'scenarios' | 'data' | 'why'
const tabs: { id: Tab; title: string }[] = [
  { id: 'scenarios', title: 'Сценарии' },
  { id: 'data', title: 'Данные' },
  { id: 'why', title: 'Почему' },
]
const roleName = { client: 'Клиент', bank: 'Сотрудник' } as const

type OpState = { kind: 'idle' } | { kind: 'working' } | { kind: 'ok'; text: string } | { kind: 'error'; text: string }
const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'Не удалось выполнить действие')

function Operation({ title, text, button, needsStaff, run }: {
  title: string
  text: string
  button: string
  needsStaff: boolean
  run: () => Promise<string>
}) {
  const role = useSessionRole()
  const [state, setState] = useState<OpState>({ kind: 'idle' })
  const blocked = needsStaff && role !== 'bank'
  const go = async () => {
    setState({ kind: 'working' })
    try {
      setState({ kind: 'ok', text: await run() })
    } catch (e) {
      setState({ kind: 'error', text: messageOf(e) })
    }
  }
  return (
    <li className="demo-drawer__op">
      <b>{title}</b>
      <p>{text}</p>
      <div className="demo-drawer__opRow">
        <Button view="secondary" size={32} loading={state.kind === 'working'} disabled={blocked} onClick={() => void go()}>{button}</Button>
        {blocked && <span>Нужна роль «Сотрудник банка» — переключите её в верхней панели.</span>}
      </div>
      <div role="status" className={`demo-drawer__opState${state.kind === 'error' ? ' demo-drawer__opState_error' : ''}`}>
        {(state.kind === 'ok' || state.kind === 'error') && state.text}
      </div>
    </li>
  )
}

/** Панель «Как проверить»: сценарии, подготовка данных и объяснение, что в демо настоящее. Открывается из шапки любого экрана. */
export function DemoDrawer() {
  const open = useDemoDrawer()
  const run = useDemoRun()
  const navigate = useNavigate()
  const ref = useRef<HTMLDialogElement>(null)
  const [tab, setTab] = useState<Tab>('scenarios')
  const link = useLinkProps()
  // Переход из панели: закрываем её и открываем экран.
  const go = (to: string) => {
    const props = link(to)
    return { ...props, onClick: (e: MouseEvent) => { demoActions.closeDrawer(); props.onClick(e) } }
  }

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  const launch = (id: string) => {
    const s = scenarios.find((x) => x.id === id)
    if (!s) return
    demoActions.closeDrawer()
    void navigate(launchScenario(s, s.companyInn, s.steps[0].role))
  }

  return (
    <dialog
      ref={ref}
      className="demo-drawer"
      aria-labelledby="demo-drawer-title"
      onClose={demoActions.closeDrawer}
      onClick={(e) => { if (e.target === ref.current) demoActions.closeDrawer() }}
    >
      {open && <div className="demo-drawer__in">
        <header className="demo-drawer__head">
          <h2 id="demo-drawer-title">Как проверить</h2>
          <button type="button" className="demo-drawer__close" onClick={demoActions.closeDrawer} aria-label="Закрыть панель">✕</button>
        </header>
        <div className="demo-drawer__tabs" role="tablist" aria-label="Разделы панели">
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" id={`dd-tab-${t.id}`} aria-selected={tab === t.id} aria-controls={`dd-panel-${t.id}`}
              className={`demo-drawer__tab${tab === t.id ? ' demo-drawer__tab_on' : ''}`} onClick={() => setTab(t.id)}>
              {t.title}
            </button>
          ))}
        </div>

        {tab === 'scenarios' && (
          <div role="tabpanel" id="dd-panel-scenarios" aria-labelledby="dd-tab-scenarios" className="demo-drawer__panel">
            {!run && (
              <div className="demo-drawer__empty">
                <b>Сценарий не выбран</b>
                <p>Выберите готовый сценарий — помощник поведёт по шагам. Или исследуйте продукт сами.</p>
                <div className="demo-drawer__emptyLinks">
                  <a className="demo-drawer__link" {...go('/demo')}>Экран сценариев</a>
                  <a className="demo-drawer__link" {...go('/client')}>Кабинет клиента</a>
                  <a className="demo-drawer__link" {...go('/bank')}>Кабинет сотрудника</a>
                </div>
              </div>
            )}
            <p className="demo-drawer__lead">Выберите сценарий — помощник справа внизу будет вести по шагам и отмечать их сам.</p>
            <ul className="demo-drawer__list">
              {scenarios.map((s) => (
                <li key={s.id}>
                  <details className="demo-drawer__card" open={run?.scenarioId === s.id || undefined}>
                    <summary>
                      <span className="demo-drawer__letter" aria-hidden>{s.letter}</span>
                      <span className="demo-drawer__cardTitle">{s.title}</span>
                      {run?.scenarioId === s.id && <em>идёт</em>}
                    </summary>
                    <div className="demo-drawer__body">
                      <p>{s.summary}</p>
                      <ol>
                        {s.steps.map((st) => (
                          <li key={st.id}><span className={`demo-drawer__who demo-drawer__who_${st.role}`}>{roleName[st.role]}</span> {st.title}{st.optional ? ' (по желанию)' : ''}</li>
                        ))}
                      </ol>
                      <p className="demo-drawer__meta">Компания: {findDemoCompany(s.companyInn)?.name} · Результат: {s.result}</p>
                      <Button view="accent" size={40} block onClick={() => launch(s.id)} aria-label={`Запустить сценарий ${s.letter}: ${s.title}`}>
                        {run?.scenarioId === s.id ? 'Начать заново' : 'Запустить'}
                      </Button>
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          </div>
        )}

        {tab === 'data' && (
          <div role="tabpanel" id="dd-panel-data" aria-labelledby="dd-tab-data" className="demo-drawer__panel">
            <p className="demo-drawer__lead">Готовьте данные для проверки. Это настоящие операции backend, а не заглушки интерфейса.</p>
            <ul className="demo-drawer__ops">
              <Operation
                title="Создать тестовые заявки"
                text="Backend прогонит заявки синтетических компаний через весь конвейер: в очереди появятся заявки на ручной проверке, одобренные и отклонённые."
                button="Создать заявки"
                needsStaff
                run={async () => { const r = await generateTestApplications(); return `Создано заявок: ${r.processed}.` }}
              />
              <Operation
                title="Сбросить демо-данные"
                text="Возвращает исходные заявки. Если сброс выключен настройками сервера, он сообщит об этом."
                button="Сбросить"
                needsStaff={false}
                run={async () => { await resetDemoData(); demoActions.stop(); return 'Данные сброшены, сценарий остановлен.' }}
              />
            </ul>
            {run && <Button view="secondary" size={32} onClick={() => demoActions.stop()}>Остановить текущий сценарий</Button>}
          </div>
        )}

        {tab === 'why' && (
          <div role="tabpanel" id="dd-panel-why" aria-labelledby="dd-tab-why" className="demo-drawer__panel demo-drawer__why">
            <h3>Что здесь настоящее</h3>
            <ul>
              <li>Кредитное решение принимают правила банка: одинаковые данные всегда дают одинаковый результат. ИИ в основном пути не участвует.</li>
              <li>Платёж, долговая нагрузка, переплата и проверенные варианты — расчёты backend по правилам продукта.</li>
              <li>Этапы заявки, история, ответ клиента и решение сотрудника сохраняются в базе.</li>
            </ul>
            <h3>Что условно</h3>
            <ul>
              <li>Компании, выписки и заявки синтетические, условия продуктов демонстрационные.</li>
              <li>Данные реестра и кредитной истории подставляет встроенный источник, подпись договора и выдача денег имитируются.</li>
            </ul>
            <h3>Зачем отдельная панель</h3>
            <p>Чтобы проверить продукт без инструкции: выбрать сценарий, подготовить данные и увидеть, что делает каждая роль.</p>
          </div>
        )}
      </div>}
    </dialog>
  )
}
