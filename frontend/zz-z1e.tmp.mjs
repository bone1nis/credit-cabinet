import { chromium } from '@playwright/test'
const b = await chromium.launch()
const p = await b.newPage({ viewport: { width: 390, height: 844 } })
await p.goto('http://127.0.0.1:5201/')
await p.waitForTimeout(1500)
const H = await p.evaluate(() => document.documentElement.scrollHeight)
for (let y = 0; y < H; y += 500) { await p.evaluate((v) => window.scrollTo(0, v), y); await p.waitForTimeout(60) }
console.log(await p.evaluate(() => {
  const res = []
  const sw = () => document.documentElement.scrollWidth
  res.push('base ' + sw())
  for (const s of document.querySelectorAll('main > *, .route-transition > * > *')) { const d = s.style.display; s.style.display = 'none'; res.push((s.className || s.tagName) + ' -> ' + sw()); s.style.display = d }
  return res.join('\n')
}))
await b.close()
