import { NavLink } from 'react-router'
import './MainNav.scss'

const items = [
  { to: '/', label: 'Главная', end: true },
  { to: '/demo', label: 'Демо-сценарии', end: false },
  { to: '/client', label: 'Кабинет клиента', end: false },
  { to: '/bank', label: 'Кабинет сотрудника', end: false },
] as const

/** Единое меню продукта: лендинг, сценарии и оба кабинета. Не дублирует разделы — в кабинетах остаются только их собственные ссылки. */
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
