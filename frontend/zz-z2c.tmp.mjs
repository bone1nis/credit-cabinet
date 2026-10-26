import { chromium } from '@playwright/test'
const OUT = 'C:/Users/Glumovsv/AppData/Local/Temp/claude/c--Users-Glumovsv-Documents-alfa-hack/20817648-1341-4468-b792-028d935248a2/scratchpad/shots-z2/'
const [id, status, width, extra] = process.argv.slice(2)
const browser = await chromium.launch()
const page = await (await browser.newContext({ viewport: { width: Number(width), height: 1000 }, locale: 'ru-RU', reducedMotion: 'reduce' })).newPage()
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.route(new RegExp(`/api/applications/${id}$`), async (route) => {
  const res = await route.fetch(); const json = await res.json()
  if (status !== 'same') json.status = status
  if (['counter_offer', 'approved', 'signing', 'issued'].includes(status)) json.offer ??= { amount: 2900000, term: 36, reason: 'dti', comment: 'Предлагаем меньшую сумму, чтобы платёж был посильным.', validUntil: '2026-11-02T00:00:00Z', rate: 0.21, rateBasis: [] }
  if (status === 'declined') json.decline ??= { reasons: ['dti'], comment: 'Нагрузка выше порога.' }
  if (status === 'processing') { json.status = 'scoring' }
  return route.fulfill({ response: res, json })
})
await page.goto(`http://127.0.0.1:5202/client/applications/${id}`, { waitUntil: 'networkidle' })
await page.waitForTimeout(1200)
if (extra) { await eval(`(async () => { ${extra} })()`); await page.waitForTimeout(1500) }
await page.screenshot({ path: `${OUT}app-${status}-${width}${extra ? '-x' : ''}.png`, fullPage: !extra })
await browser.close()
