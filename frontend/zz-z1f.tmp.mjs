import { chromium } from '@playwright/test'
const out = 'C:/Users/Glumovsv/AppData/Local/Temp/claude/c--Users-Glumovsv-Documents-alfa-hack/20817648-1341-4468-b792-028d935248a2/scratchpad/shots-z1'
const [url, tag, w] = [process.argv[2], process.argv[3], Number(process.argv[4] ?? 1440)]
const b = await chromium.launch()
const p = await b.newPage({ viewport: { width: w, height: w > 800 ? 900 : 844 } })
await p.goto(url)
await p.waitForTimeout(3000)
const H = await p.evaluate(() => document.documentElement.scrollHeight)
for (let y = 0; y < H; y += 400) { await p.evaluate((v) => window.scrollTo(0, v), y); await p.waitForTimeout(50) }
const tops = await p.evaluate(() => [...document.querySelectorAll('main section')].filter(s => !s.parentElement.closest('main section')).map(s => s.getBoundingClientRect().top + window.scrollY))
let i = 0
for (const t of tops) {
  await p.evaluate((v) => window.scrollTo(0, v - 60), t)
  await p.waitForTimeout(700)
  await p.screenshot({ path: `${out}/${tag}-s${i++}.png` })
}
// Середина pinned story
if (tops[1] != null) { await p.evaluate((v) => window.scrollTo(0, v + 2200), tops[1]); await p.waitForTimeout(900); await p.screenshot({ path: `${out}/${tag}-story-mid.png` }) }
console.log(tops.map(Math.round).join(','))
await b.close()
