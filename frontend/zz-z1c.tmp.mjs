import { chromium } from '@playwright/test'
const b = await chromium.launch()
const p = await b.newPage({ viewport: { width: 390, height: 844 } })
await p.goto('http://127.0.0.1:5201/' + (process.argv[2] ?? ''))
await p.waitForTimeout(1500)
const H = await p.evaluate(() => document.documentElement.scrollHeight)
for (let y = 0; y < H; y += 500) { await p.evaluate((v) => window.scrollTo(0, v), y); await p.waitForTimeout(60) }
console.log(await p.evaluate(() => {
  const out = []
  const walk = (el, d) => { for (const c of el.children) { if (c.scrollWidth > window.innerWidth + 1 && true) { out.push(' '.repeat(d) + c.tagName + '.' + (c.className?.baseVal ?? c.className) + ' sw=' + c.scrollWidth + ' ov=' + getComputedStyle(c).overflowX + ' r=' + Math.round(c.getBoundingClientRect().right)); if (d < 6) walk(c, d + 1) } } }
  walk(document.body, 0); return out.join('\n')
}))
await b.close()
