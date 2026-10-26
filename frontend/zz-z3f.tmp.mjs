import { chromium } from '@playwright/test'
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
await page.goto('http://127.0.0.1:5203/bank'); await page.waitForTimeout(2000)
const links = [...new Set(await page.locator('a[href*="/bank/applications/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href'))))]
for (const l of links) {
  await page.goto('http://127.0.0.1:5203' + l.replace('/bank/', '/client/')); await page.waitForTimeout(1500)
  const n = await page.getByRole('region', { name: 'Что будет с деньгами бизнеса' }).count()
  const sl = n ? await page.locator('.cashflow-scenarios__control').first().evaluate((e) => e.innerHTML.slice(0, 1500)) : ''
  console.log(l, n); if (sl) { console.log(sl); break }
}
await browser.close()
