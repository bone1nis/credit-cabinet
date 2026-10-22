import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { loadCatalog } from '@/entities/application'
import { Outlet, useLocation } from 'react-router'
import { Button } from '@alfalab/core-components-button'
import { Plate } from '@alfalab/core-components-plate'
import { Typography } from '@alfalab/core-components-typography'
import { useDemoSession } from '@/entities/session'
import { LoadingSkeleton, Page, useLinkProps } from '@/shared/ui'
import { BrandMark } from '../BrandMark'
import { DemoBar } from '../DemoBar'
import './AppShell.scss'

export type Role = 'client' | 'bank'

const identity = {
  client: { tagline: 'Кабинет предпринимателя', home: '/client', initials: 'ПВ', name: 'ООО «Пекарня Восход»', sub: 'Соколова Анна, генеральный директор' },
  bank: { tagline: 'Рабочее место сотрудника банка', home: '/bank', initials: 'КМ', name: 'Котова Мария', sub: 'Кредитный аналитик' },
} as const

/** Пользователь уже в кабинете. Демо-панель выбирает тестовую сессию, доступ к API проверяет backend. */
export function AppShell({ role }: { role: Role }) {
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
          <a className="app-shell__brand" {...link(who.home)} aria-label={`Альфа.Навигатор — ${who.tagline}, на главную`}>
            <BrandMark />
            <span className="app-shell__brandText">
              <Typography.Text view="primary-large" weight="bold" className="app-shell__brandName">Альфа.Навигатор</Typography.Text>
              <Typography.Text view="primary-small" color="secondary" className="app-shell__tagline">{who.tagline}</Typography.Text>
            </span>
          </a>
          <div className="app-shell__who">
            <span className="app-shell__avatar" aria-hidden>{who.initials}</span>
            <span className="app-shell__whoText">
              <Typography.Text view="primary-small" weight="medium" className="app-shell__whoName">{who.name}</Typography.Text>
              <Typography.Text view="primary-small" color="secondary" className="app-shell__whoSub">{who.sub}</Typography.Text>
            </span>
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
