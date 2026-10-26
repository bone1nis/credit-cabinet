import { chromium } from '@playwright/test'
const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 390, height: 900 } })).newPage()
await p.goto('http://127.0.0.1:5204/client'); await p.waitForTimeout(2000)
const html = await p.locator('.app-shell__demobar').evaluate(e => { const walk = (n, d) => ' '.repeat(d) + n.tagName + '.' + n.className + ' w=' + n.getBoundingClientRect().width + '\n' + [...n.children].map(c => walk(c, d + 1)).join(''); return walk(e, 0) })
console.log(html)
await b.close()
