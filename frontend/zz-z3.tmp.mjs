import { chromium } from '@playwright/test'
const OUT = 'C:/Users/Glumovsv/AppData/Local/Temp/claude/c--Users-Glumovsv-Documents-alfa-hack/20817648-1341-4468-b792-028d935248a2/scratchpad/shots-z3/'
const BASE = 'http://127.0.0.1:5203'
const tag = process.argv[2] || 'a'
const browser = await chromium.launch()
for (const [w, h, name] of [[1440, 900, 'desk'], [390, 844, 'mob']]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } })
  const page = await ctx.newPage()
  page.on('console', (m) => { if (m.type() === 'error') console.log('console', m.text()) })
  await page.goto(BASE + '/bank')
  await page.waitForTimeout(2500)
  await page.screenshot({ path: OUT + `${tag}-queue-${name}.png`, fullPage: true })
  const links = await page.locator('a[href*="/bank/applications/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')))
  console.log(name, 'links', [...new Set(links)].slice(0, 6))
  if (links.length) {
    await page.goto(BASE + links[0])
    await page.waitForTimeout(2500)
    // scroll through to trigger charts
    const H = await page.evaluate(() => document.body.scrollHeight)
    for (let y = 0; y < H; y += 400) { await page.evaluate((yy) => window.scrollTo(0, yy), y); await page.waitForTimeout(150) }
    await page.waitForTimeout(1500)
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: OUT + `${tag}-detail-${name}.png`, fullPage: true })
  }
  await ctx.close()
}
await browser.close()
