import { Outlet, useLocation, useNavigate } from 'react-router'
import { Tab, Tabs } from '@alfalab/core-components-tabs'
import { Typography } from '@alfalab/core-components-typography'
import { DemoBar } from './DemoBar'
import './app-shell.css'

export type Role = 'client' | 'bank'

const identity = {
  client: { brand: 'Кредитный кабинет', nav: 'Заявки', home: '/client', name: 'ООО «Пекарня Восход»', sub: 'Соколова Анна, генеральный директор' },
  bank: { brand: 'Кредитный кабинет · Банк', nav: 'Очередь заявок', home: '/bank', name: 'Котова Мария', sub: 'Кредитный аналитик' },
} as const

/** Шапка кабинета выбранной роли + демонстрационная панель. Роль определяется адресом, а не авторизацией. */
export function AppShell({ role }: { role: Role }) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const who = identity[role]

  return (
    <div className="shell">
      <DemoBar role={role} pathname={pathname} />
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
      <Outlet />
    </div>
  )
}
