import { Button } from '@alfalab/core-components-button'
import { demoActions } from '@/entities/demo'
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
        <span className="site-header__break" aria-hidden />
        <MainNav />
        <Button className="site-header__how" view="secondary" size={40} onClick={demoActions.openDrawer} aria-label="Как проверить">
          <span className="site-header__long">Как проверить</span><span className="site-header__short" aria-hidden>?</span>
        </Button>
        <Button className="site-header__cta" view="accent" size={40} {...link('/demo')}>
          <span className="site-header__long">Попробовать демо</span><span className="site-header__short" aria-hidden>Демо</span>
        </Button>
      </div>
    </header>
  )
}
