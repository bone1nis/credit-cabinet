import { chromium } from '@playwright/test'
const OUT = 'C:/Users/Glumovsv/AppData/Local/Temp/claude/c--Users-Glumovsv-Documents-alfa-hack/20817648-1341-4468-b792-028d935248a2/scratchpad/shots-z3/'
const BASE = 'http://127.0.0.1:5203'
const tag = process.argv[2] || 'a'
const id = '43baeda1-33b8-48d2-ab7b-0116293d3f27'
const browser = await chromium.launch()
for (const [w, h, name] of [[1440, 900, 'desk'], [390, 844, 'mob']]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } })
  const page = await ctx.newPage()
  page.on('console', (m) => { if (m.type() === 'error') console.log('console', m.text()) })
  await page.goto(BASE + '/bank/applications/' + id)
  await page.waitForTimeout(2000)
  for (const [btn, n] of [['Другие условия', 'offer'], ['Запросить документы', 'docs'], ['Одобрить', 'approve'], ['Отказать', 'decline']]) {
    await page.getByRole('button', { name: btn, exact: true }).first().click()
    await page.waitForTimeout(700)
    const dlg = page.getByRole('dialog')
    await dlg.screenshot({ path: OUT + `${tag}-dlg-${n}-${name}.png` }).catch(async () => page.screenshot({ path: OUT + `${tag}-dlg-${n}-${name}.png` }))
    await page.keyboard.press('Escape')
    await page.waitForTimeout(500)
  }
  await ctx.close()
}
await browser.close()
