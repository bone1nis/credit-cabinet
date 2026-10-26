import { chromium } from '@playwright/test'
const OUT = 'C:/Users/Glumovsv/AppData/Local/Temp/claude/c--Users-Glumovsv-Documents-alfa-hack/20817648-1341-4468-b792-028d935248a2/scratchpad/shots-z2/'
const base = process.env.BASE ?? 'http://127.0.0.1:5202'
// usage: node zz-z2.tmp.mjs name path width [full] [evalScript]
const [name, path, width, full, script] = process.argv.slice(2)
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: Number(width), height: Number(width) < 600 ? 844 : 1000 }, locale: 'ru-RU', reducedMotion: 'reduce' })
const page = await ctx.newPage()
page.on('console', (m) => { if (m.type() === 'error') console.log('console error:', m.text()) })
await page.goto(base + '/' + path, { waitUntil: 'networkidle' })
await page.waitForTimeout(800)
if (script) { const fn = new Function('page', `return (async () => { ${script} })()`); console.log(await fn(page)); await page.waitForTimeout(800) }
await page.screenshot({ path: OUT + name + '.png', fullPage: full === '1' })
console.log('url', page.url())
await browser.close()
