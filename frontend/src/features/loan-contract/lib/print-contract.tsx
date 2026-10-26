import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import type { LoanContract } from '../model/contract'
import { ContractDocument } from '../ui/ContractDocument'

// Лист A4 без рамки карточки: поля задаёт @page, баннер «синтетический документ» остаётся сверху.
const PAGE_CSS = `@page { size: A4; margin: 14mm 12mm; }
body { margin: 0; background: #fff; }
.loan-contract { max-width: none; padding: 0; border: 0; border-radius: 0; }
.loan-contract__banner { margin: 0 0 20px; }`

const loaded = (link: HTMLLinkElement) =>
  new Promise<void>((resolve) => { link.addEventListener('load', () => resolve(), { once: true }); link.addEventListener('error', () => resolve(), { once: true }) })

/**
 * Печать договора или сохранение в PDF через диалог печати браузера. Документ рендерится в скрытый iframe
 * со стилями страницы, поэтому печатается только он, без шапки и кнопок кабинета.
 */
export async function printContract(contract: LoanContract) {
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.tabIndex = -1
  Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' })
  document.body.append(frame)
  const doc = frame.contentDocument!
  const win = frame.contentWindow!
  const links: Promise<void>[] = []
  for (const node of document.querySelectorAll<HTMLElement>('style, link[rel="stylesheet"]')) {
    const copy = node.cloneNode(true) as HTMLElement
    if (copy instanceof HTMLLinkElement) links.push(loaded(copy))
    doc.head.append(copy)
  }
  const page = doc.createElement('style')
  page.textContent = PAGE_CSS
  doc.head.append(page)
  const host = doc.createElement('div')
  doc.body.append(host)
  const root = createRoot(host)
  flushSync(() => root.render(<ContractDocument contract={contract} />))
  await Promise.all(links)
  await doc.fonts.ready

  // Имя PDF по умолчанию браузер берёт из заголовка страницы — на время печати ставим номер договора.
  const title = document.title
  document.title = doc.title = `Кредитный договор ${contract.number}`
  win.addEventListener('afterprint', () => setTimeout(() => {
    document.title = title
    root.unmount()
    frame.remove()
  }), { once: true })
  win.focus()
  win.print()
}
