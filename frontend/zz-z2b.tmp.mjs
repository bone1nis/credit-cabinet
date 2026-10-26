import { chromium } from '@playwright/test'
const OUT = 'C:/Users/Glumovsv/AppData/Local/Temp/claude/c--Users-Glumovsv-Documents-alfa-hack/20817648-1341-4468-b792-028d935248a2/scratchpad/shots-z2/'
const width = Number(process.argv[2] ?? 1440)
const browser = await chromium.launch()
const page = await (await browser.newContext({ viewport: { width, height: 1000 }, locale: 'ru-RU', reducedMotion: 'reduce' })).newPage()
page.on('pageerror', (e) => console.log('pageerror', e.message))
const id = crypto.randomUUID()
await page.goto(`http://127.0.0.1:5202/client/applications/${id}/edit?product=equipment`, { waitUntil: 'networkidle' })
for (let step = 1; step <= 5; step++) {
  await page.getByRole('button', { name: 'Заполнить демо-данными' }).click()
  await page.waitForTimeout(step === 4 || step === 2 ? 3000 : 800)
  await page.screenshot({ path: `${OUT}step${step}-${width}.png`, fullPage: true })
  if (step < 5) { await page.getByRole('button', { name: /^(Далее|К проверке)$/ }).click(); await page.waitForTimeout(1500) }
}
console.log(page.url())
await browser.close()
