import { chromium } from '@playwright/test'
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
await page.goto('http://127.0.0.1:5203' + process.argv[2])
await page.waitForTimeout(2500)
const r = await page.evaluate(([sel, props]) => [...document.querySelectorAll(sel)].slice(0, 3).map((e) => { const c = getComputedStyle(e); const b = e.getBoundingClientRect(); return [e.className, Math.round(b.height), ...props.split(',').map((p) => p + '=' + c.getPropertyValue(p))].join(' | ') }), [process.argv[3], process.argv[4]])
console.log(r.join('\n'))
await browser.close()
