import { useEffect, useState } from 'react'
import { loadCatalog } from '@/entities/application'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { Button } from '@alfalab/core-components-button'
import { Plate } from '@alfalab/core-components-plate'
import { Tab, Tabs } from '@alfalab/core-components-tabs'
import { Typography } from '@alfalab/core-components-typography'
import { useDemoSession } from '@/entities/session'
import { LoadingSkeleton, Page } from '@/shared/ui'
import { DemoBar } from './DemoBar'
import './app-shell.css'

export type Role = 'client' | 'bank'

const identity = {
  client: { brand: 'Кредитный кабинет', nav: 'Заявки', home: '/client', name: 'ООО «Пекарня Восход»', sub: 'Соколова Анна, генеральный директор' },
  bank: { brand: 'Кредитный кабинет · Банк', nav: 'Очередь заявок', home: '/bank', name: 'Котова Мария', sub: 'Кредитный аналитик' },
} as const

/** Пользователь уже в кабинете. Демо-панель выбирает тестовую сессию, доступ к API проверяет backend. */
export function AppShell({ role }: { role: Role }) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const who = identity[role]
  const session = useDemoSession(role)
  const [catalog, setCatalog] = useState<{ role: Role; error?: string } | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (session.status !== 'ready') return
    let active = true
    loadCatalog().then(
      () => active && setCatalog({ role }),
      (e: unknown) => active && setCatalog({ role, error: e instanceof Error ? e.message : 'Не удалось загрузить условия' }),
    )
    return () => { active = false }
  }, [role, session.status, attempt])
  const catalogError = catalog?.role === role ? catalog.error : undefined
  const ready = session.status === 'ready' && catalog?.role === role && !catalogError
  const error = session.status === 'error' ? session.message : catalogError
  const retry = () => {
    setCatalog(null)
    setAttempt(n => n + 1)
    if (session.status === 'error') session.retry()
  }

  return (
    <div className="shell">
      <DemoBar role={role} pathname={pathname} ready={ready} />
      <header className="shell__top">
        <div className="shell__top-in">
          <Typography.Text view="primary-large" weight="bold" className="shell__brand">
            {who.brand}
          </Typography.Text>
          <nav className="shell__nav" aria-label="Разделы">
            <Tabs view="primary" size="m" selectedId="main" onChange={() => void navigate(who.home)}>
              {[<Tab key="main" id="main" title={who.nav} />]}
            </Tabs>
          </nav>
          <div className="shell__who">
            <Typography.Text view="primary-small" weight="medium">
              {who.name}
            </Typography.Text>
            <Typography.Text view="primary-small" color="secondary">
              {who.sub}
            </Typography.Text>
          </div>
        </div>
      </header>
      {ready && <Outlet />}
      {!ready && !error && (
        <Page>
          <LoadingSkeleton
            variant={pathname.endsWith('/new') ? 'catalog' : pathname.endsWith('/edit') ? 'form' : pathname === '/client' || pathname === '/bank' ? 'list' : 'detail'}
            label="Открываем кабинет"
          />
        </Page>
      )}
      {error && (
        <Page>
          <Plate
            view="negative"
            rounded
            title="Не удалось открыть кабинет"
            buttons={[
              <Button key="retry" view="primary" size={40} onClick={retry}>
                Повторить
              </Button>,
            ]}
          >
            {error}
          </Plate>
        </Page>
      )}
    </div>
  )
}
