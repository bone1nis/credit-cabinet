import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const out = 'C:/Users/Glumovsv/AppData/Local/Temp/claude/c--Users-Glumovsv-Documents-alfa-hack/20817648-1341-4468-b792-028d935248a2/scratchpad/shots-z1'
mkdirSync(out, { recursive: true })
const base = process.env.BASE ?? 'http://127.0.0.1:5201'
const tag = process.env.TAG ?? 'a'
const pages = (process.env.PAGES ?? '/,/demo').split(',')
const widths = (process.env.WIDTHS ?? '1440,390').split(',').map(Number)
const reduced = process.env.REDUCED === '1'

const browser = await chromium.launch()
for (const w of widths) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w > 800 ? 900 : 844 }, reducedMotion: reduced ? 'reduce' : 'no-preference' })
  const page = await ctx.newPage()
  page.on('console', (m) => { if (m.type() === 'error') console.log('console', w, m.text()) })
  page.on('pageerror', (e) => console.log('pageerror', w, e.message))
  for (const p of pages) {
    await page.goto(base + p)
    await page.waitForTimeout(3200)
    // Прокручиваем, чтобы сработали reveal и сцены.
    const h = await page.evaluate(() => document.documentElement.scrollHeight)
    for (let y = 0; y < h; y += 500) { await page.evaluate((v) => window.scrollTo(0, v), y); await page.waitForTimeout(60) }
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.waitForTimeout(600)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    console.log(p, w, 'height', h, 'overflow', overflow)
    const name = `${tag}-${p === '/' ? 'home' : p.slice(1).replace(/\//g, '_')}-${w}`
    await page.screenshot({ path: `${out}/${name}-top.png` })
    if (process.env.FULL !== '0') await page.screenshot({ path: `${out}/${name}-full.png`, fullPage: true })
  }
  await ctx.close()
}
await browser.close()
