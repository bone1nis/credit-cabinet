import { useQuery } from '@tanstack/react-query'
import { loadCatalog } from '@/entities/application'
import { Outlet, useLocation } from 'react-router'
import { Button } from '@alfalab/core-components-button'
import { Plate } from '@alfalab/core-components-plate'
import { Typography } from '@alfalab/core-components-typography'
import { demoActions, useDemoCompany } from '@/entities/demo'
import { useDemoSession } from '@/entities/session'
import { LoadingSkeleton, MainNav, Page, RouteTransition, useLinkProps } from '@/shared/ui'
import { DemoBar } from '../DemoBar'
import './AppShell.scss'

export type Role = 'client' | 'bank'

const identity = {
  client: { brand: 'Кредитный кабинет', home: '/client', name: 'ООО «Пекарня Восход»', sub: 'Соколова Анна, генеральный директор' },
  bank: { brand: 'Кредитный кабинет · Банк', home: '/bank', name: 'Котова Мария', sub: 'Кредитный аналитик' },
} as const

/** Пользователь уже в кабинете. Демо-панель выбирает тестовую сессию, доступ к API проверяет backend. */
export function AppShell({ role }: { role: Role }) {
  const { pathname } = useLocation()
  const link = useLinkProps()
  const company = useDemoCompany()
  // Клиент подаёт заявку за компанию запущенного сценария — её и показываем в шапке.
  const who = role === 'client' && company
    ? { ...identity.client, name: company.name, sub: `${company.contact.name}, ${company.contact.position.toLowerCase()}` }
    : identity[role]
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
      <p className="app-shell__note">Тестовые данные: компании и заявки синтетические</p>
      <header className="app-shell__top">
        <div className="app-shell__topIn">
          <a className="app-shell__brand" {...link(who.home)}>
            <span className="app-shell__logo" aria-hidden>А</span>
            <Typography.Text view="primary-large" weight="bold">
              Альфа.Навигатор
            </Typography.Text>
          </a>
          <MainNav />
          <span className="app-shell__spacer" />
          <DemoBar role={role} />
          <Button className="app-shell__how" view="secondary" size={40} onClick={demoActions.openDrawer} aria-label="Как проверить">
            <span className="app-shell__long">Как проверить</span><span className="app-shell__short" aria-hidden>?</span>
          </Button>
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
      {ready && <RouteTransition><Outlet /></RouteTransition>}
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
