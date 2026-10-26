import { chromium } from '@playwright/test'
const OUT = 'C:/Users/Glumovsv/AppData/Local/Temp/claude/c--Users-Glumovsv-Documents-alfa-hack/20817648-1341-4468-b792-028d935248a2/scratchpad/shots-z3/'
const tag = process.argv[2]
const id = process.argv[3]
const browser = await chromium.launch()
for (const [w, h, name] of [[1440, 900, 'desk'], [390, 844, 'mob']]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } })
  page.on('console', (m) => { if (m.type() === 'error') console.log('console', m.text()) })
  await page.goto('http://127.0.0.1:5203/client/applications/' + id); await page.waitForTimeout(2000)
  const H = await page.evaluate(() => document.body.scrollHeight)
  for (let y = 0; y < H; y += 300) { await page.evaluate((yy) => window.scrollTo(0, yy), y); await page.waitForTimeout(120) }
  await page.waitForTimeout(1800)
  for (const [n, sel] of [['scen', '.cashflow-scenarios'], ['gauge', '.risk-gauge'], ['sched', '.payment-schedule']]) {
    const l = page.locator(sel).first()
    if (await l.count()) { await l.scrollIntoViewIfNeeded(); await l.screenshot({ path: OUT + `${tag}-${n}-${name}.png` }) } else console.log('no', sel)
  }
  // hover cashflow
  const hit = page.getByTestId('cashflow-hit').first()
  if (await hit.count()) { const b = await hit.boundingBox(); await page.mouse.move(b.x + b.width * 0.6, b.y + 40); await page.waitForTimeout(300); await page.locator('.cashflow-chart').first().screenshot({ path: OUT + `${tag}-cashhover-${name}.png` }) }
  await page.close()
}
await browser.close()
