import { chromium } from '@playwright/test'
const b = await chromium.launch()
const p = await b.newPage({ viewport: { width: 390, height: 844 } })
await p.goto('http://127.0.0.1:5201' + (process.argv[2] === 'home' || !process.argv[2] ? '/' : process.argv[2]))
await p.waitForTimeout(1500); const H = await p.evaluate(() => document.documentElement.scrollHeight); for (let y = 0; y < H; y += 500) { await p.evaluate((v) => window.scrollTo(0, v), y); await p.waitForTimeout(60) } console.log('sw', await p.evaluate(() => document.documentElement.scrollWidth))
const r = await p.evaluate(() => {
  const W = window.innerWidth; const out = []
  for (const el of document.querySelectorAll('body *')) {
    const rc = el.getBoundingClientRect()
    let a = el.parentElement, clip = false; while (a) { const o = getComputedStyle(a).overflowX; if (o !== 'visible') { clip = true; break } a = a.parentElement } if (rc.right > W + 1 && rc.width > 0 && (!clip || a.getBoundingClientRect().right > W + 1)) out.push((clip ? a.className + ' > ' : '') + el.tagName + '.' + (el.className?.baseVal ?? el.className) + ' ' + Math.round(rc.right))
  }
  return out.slice(0, 25)
})
console.log(r.join('\n'))
await b.close()
