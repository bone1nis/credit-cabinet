import type { HTMLAttributes, ReactNode } from 'react'
import { Typography } from '@alfalab/core-components-typography'
import './Layout.scss'

export function Page({ children }: { children: ReactNode }) {
  return <main className="layout__page">{children}</main>
}

export function PageHead({
  title,
  subtitle,
  badge,
  actions,
}: {
  title: ReactNode
  subtitle?: ReactNode
  badge?: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="layout__head">
      <div>
        <div className="layout__headTitle">
          <Typography.TitleResponsive tag="h1" view="medium" font="system">
            {title}
          </Typography.TitleResponsive>
          {badge}
        </div>
        {subtitle && (
          <Typography.Text tag="p" view="primary-medium" color="secondary" className="layout__headSub">
            {subtitle}
          </Typography.Text>
        )}
      </div>
      {actions}
    </div>
  )
}

export function Columns({ main, aside }: { main: ReactNode; aside: ReactNode }) {
  return (
    <div className="layout__cols">
      <div className="layout__colsMain">{main}</div>
      <aside className="layout__colsAside">{aside}</aside>
    </div>
  )
}

export function Card({
  children,
  className = '',
  variant,
  ...rest
}: {
  children: ReactNode
  className?: string
  variant?: 'flush' | 'center'
} & HTMLAttributes<HTMLElement>) {
  return (
    <section {...rest} className={['layout__card', variant && `layout__${variant}`, className].filter(Boolean).join(' ')}>
      {children}
    </section>
  )
}

/** Заголовок блока (22/26 в макете). */
export function SectionTitle({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <Typography.Title tag="h2" view="small" font="system" id={id}>
      {children}
    </Typography.Title>
  )
}

export function SubTitle({ children }: { children: ReactNode }) {
  return (
    <Typography.Title tag="h3" view="xsmall" font="system">
      {children}
    </Typography.Title>
  )
}

export function Hint({ children }: { children: ReactNode }) {
  return (
    <Typography.Text tag="p" view="primary-medium" color="secondary">
      {children}
    </Typography.Text>
  )
}

export function Caption({ children }: { children: ReactNode }) {
  return (
    <Typography.Text tag="p" view="primary-small" color="secondary">
      {children}
    </Typography.Text>
  )
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <Typography.Text view="primary-medium" color="secondary" weight="medium" tag="div">
      {children}
    </Typography.Text>
  )
}

/** Пары «подпись — значение». */
export function DefList({
  items,
  variant,
}: {
  items: { label: ReactNode; value: ReactNode }[]
  variant?: 'rows' | 'single'
}) {
  const cls = variant === 'rows' ? ['layout__deflist', 'layout__single', 'layout__rows'] : variant === 'single' ? ['layout__deflist', 'layout__single'] : ['layout__deflist']
  return (
    <dl className={cls.join(' ')}>
      {items.map((item, i) => (
        <div key={i}>
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Серая вставка: «Что делать дальше», комментарий специалиста, расчёт. */
export function Note({ title, children, variant }: { title?: ReactNode; children: ReactNode; variant?: 'calc' }) {
  return (
    <div className={['layout__note', variant && `layout__${variant}`].filter(Boolean).join(' ')}>
      {title && <Eyebrow>{title}</Eyebrow>}
      {children}
    </div>
  )
}

export function FieldError({ children, id }: { children?: ReactNode; id?: string }) {
  if (!children) return null
  return (
    <div className="layout__fieldError" id={id} role="alert" data-field-error>
      {children}
    </div>
  )
}

export function Money({ children }: { children: ReactNode }) {
  return <span className="nowrap">{children}</span>
}
