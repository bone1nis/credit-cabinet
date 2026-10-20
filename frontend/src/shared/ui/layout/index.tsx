import type { HTMLAttributes, ReactNode } from 'react'
import { Typography } from '@alfalab/core-components-typography'
import './layout.css'

export function Page({ children }: { children: ReactNode }) {
  return <main className="page">{children}</main>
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
    <div className="pagehead">
      <div>
        <div className="pagehead__title">
          <Typography.TitleResponsive tag="h1" view="medium" font="system">
            {title}
          </Typography.TitleResponsive>
          {badge}
        </div>
        {subtitle && (
          <Typography.Text tag="p" view="primary-medium" color="secondary" className="pagehead__sub">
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
    <div className="cols">
      <div className="cols__main">{main}</div>
      <aside className="cols__aside">{aside}</aside>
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
    <section {...rest} className={`card${variant ? ` card--${variant}` : ''} ${className}`.trim()}>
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
  const cls = variant === 'rows' ? 'deflist deflist--single deflist--rows' : variant === 'single' ? 'deflist deflist--single' : 'deflist'
  return (
    <dl className={cls}>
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
    <div className={`note${variant ? ` note--${variant}` : ''}`}>
      {title && <Eyebrow>{title}</Eyebrow>}
      {children}
    </div>
  )
}

export function FieldError({ children, id }: { children?: ReactNode; id?: string }) {
  if (!children) return null
  return (
    <div className="field-error" id={id} role="alert">
      {children}
    </div>
  )
}

export function Money({ children }: { children: ReactNode }) {
  return <span className="nowrap">{children}</span>
}
