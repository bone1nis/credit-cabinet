import { NavLink } from 'react-router'
import './MainNav.scss'

const items = [
  { to: '/', label: 'Главная', end: true },
  { to: '/demo', label: 'Демо-сценарии', end: false },
] as const

/** Меню продукта: главная и сценарии. В кабинеты ведут сценарии и экран «Демо»; роль внутри кабинета переключает одна верхняя панель. */
export function MainNav() {
  return (
    <nav className="main-nav" aria-label="Разделы продукта">
      <ul className="main-nav__list">
        {items.map((item) => (
          <li key={item.to}>
            <NavLink to={item.to} end={item.end} className={({ isActive }) => `main-nav__link${isActive ? ' main-nav__link_active' : ''}`}>
              {item.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}
