import { chromium } from '@playwright/test'
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
await page.goto('http://127.0.0.1:5203' + process.argv[2])
await page.waitForTimeout(2500)
console.log(await page.locator(process.argv[3]).first().evaluate((e, n) => e.outerHTML.slice(0, n), +process.argv[4] || 4000))
await browser.close()
