import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { loadCatalog } from '@/entities/application'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { Button } from '@alfalab/core-components-button'
import { Plate } from '@alfalab/core-components-plate'
import { Tab, Tabs } from '@alfalab/core-components-tabs'
import { Typography } from '@alfalab/core-components-typography'
import { useDemoSession } from '@/entities/session'
import { LoadingSkeleton, Page, useLinkProps } from '@/shared/ui'
import { DemoBar } from '../DemoBar'
import './AppShell.scss'

export type Role = 'client' | 'bank'

const identity = {
  client: { brand: 'Кредитный кабинет', nav: 'Заявки', home: '/client', name: 'ООО «Пекарня Восход»', sub: 'Соколова Анна, генеральный директор' },
  bank: { brand: 'Кредитный кабинет · Банк', nav: 'Очередь заявок', home: '/bank', name: 'Котова Мария', sub: 'Кредитный аналитик' },
} as const

/** Пользователь уже в кабинете. Демо-панель выбирает тестовую сессию, доступ к API проверяет backend. */
export function AppShell({ role }: { role: Role }) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const link = useLinkProps()
  // SPA не сбрасывает прокрутку при смене страницы: новая страница открывается сверху.
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  const who = identity[role]
  const session = useDemoSession(role)
  // Справочник условий грузится после входа и привязан к роли; без него формы не открываются.
  const catalog = useQuery({
    queryKey: ['catalog', role],
    queryFn: async () => {
      await loadCatalog()
      return true
    },
    enabled: session.status === 'ready',
    staleTime: Infinity,
  })
  const catalogError = catalog.isError ? (catalog.error instanceof Error ? catalog.error.message : 'Не удалось загрузить условия') : undefined
  const ready = session.status === 'ready' && catalog.isSuccess
  const error = session.status === 'error' ? session.message : catalogError
  const retry = () => {
    if (session.status === 'error') session.retry()
    else void catalog.refetch()
  }

  return (
    <div className="app-shell__shell">
      <DemoBar role={role} />
      <header className="app-shell__top">
        <div className="app-shell__topIn">
          <a className="app-shell__brand" {...link(who.home)}>
            <Typography.Text view="primary-large" weight="bold">
              {who.brand}
            </Typography.Text>
          </a>
          <nav className="app-shell__nav" aria-label="Разделы">
            <Tabs view="primary" size="m" selectedId="main" onChange={() => void navigate(who.home)}>
              {[<Tab key="main" id="main" title={who.nav} />]}
            </Tabs>
          </nav>
          <div className="app-shell__who">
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
