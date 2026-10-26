import { chromium } from '@playwright/test'
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
page.on('console', (m) => { if (m.type() === 'error') console.log('console', m.text().slice(0, 300)) })
page.on('pageerror', (e) => console.log('pageerror', e.message.slice(0, 300)))
await page.goto('http://127.0.0.1:5203' + process.argv[2]); await page.waitForTimeout(3000)
console.log((await page.locator('main').innerText().catch(() => 'NO MAIN')).slice(0, 800))
await page.screenshot({ path: 'C:/Users/Glumovsv/AppData/Local/Temp/claude/c--Users-Glumovsv-Documents-alfa-hack/20817648-1341-4468-b792-028d935248a2/scratchpad/shots-z3/probe.png' })
await browser.close()
