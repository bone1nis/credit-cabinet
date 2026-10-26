import { chromium } from '@playwright/test'
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
await page.goto('http://127.0.0.1:5203/bank'); await page.waitForTimeout(2500)
console.log((await page.locator('[data-test-id=queue-grid] tbody tr').evaluateAll((rs) => rs.map((r) => r.querySelector('a').getAttribute('href') + ' ' + r.innerText.replace(/\s+/g, ' ').slice(0, 120)))).join('\n'))
await browser.close()
