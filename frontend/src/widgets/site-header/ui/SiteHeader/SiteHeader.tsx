import { Button } from '@alfalab/core-components-button'
import { MainNav, useLinkProps } from '@/shared/ui'
import './SiteHeader.scss'

/** Шапка лендинга и экрана сценариев. */
export function SiteHeader() {
  const link = useLinkProps()
  return (
    <header className="site-header">
      <div className="site-header__in">
        <a className="site-header__brand" {...link('/')}>
          <span className="site-header__logo" aria-hidden>А</span>
          <span>Альфа.Навигатор</span>
        </a>
        <MainNav />
        <Button className="site-header__cta" view="accent" size={40} {...link('/demo')}>
          Попробовать демо
        </Button>
      </div>
    </header>
  )
}
