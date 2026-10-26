import { chromium } from '@playwright/test'
import fs from 'node:fs'

const BASE = 'http://127.0.0.1:5204'
const OUT = 'C:/Users/Glumovsv/AppData/Local/Temp/claude/c--Users-Glumovsv-Documents-alfa-hack/20817648-1341-4468-b792-028d935248a2/scratchpad/shots-z4'
fs.mkdirSync(OUT, { recursive: true })
const tag = process.argv[2] ?? 'cur'
const only = process.argv[3]

const seed = (collapsed) => ([c]) => {
  window.sessionStorage.setItem('demo-run', JSON.stringify({
    state: { companyInn: '7701234567', role: 'client', run: { scenarioId: 'alternatives', companyInn: '7701234567', role: 'client', startedAt: '2026-10-22T00:00:00Z', applicationId: null, done: [], collapsed: c, prefill: true } },
    version: 0,
  }))
}

const browser = await chromium.launch()
const widths = [1440, 390]
const shots = {
  async guide(page, w) {
    await page.addInitScript(seed(false), [false])
    await page.goto(BASE + '/client'); await page.waitForTimeout(1500)
    await page.screenshot({ path: `${OUT}/${tag}-guide-${w}.png` })
  },
  async guideMin(page, w) {
    await page.addInitScript(seed(true), [true])
    await page.goto(BASE + '/client'); await page.waitForTimeout(1500)
    await page.screenshot({ path: `${OUT}/${tag}-guidemin-${w}.png` })
  },
  async drawer(page, w) {
    await page.goto(BASE + '/client'); await page.waitForTimeout(1200)
    await page.getByRole('button', { name: 'Как проверить' }).first().click(); await page.waitForTimeout(600)
    await page.screenshot({ path: `${OUT}/${tag}-drawer-${w}.png` })
  },
  async toast(page, w) {
    await page.goto(BASE + '/client'); await page.waitForTimeout(1200)
    await page.evaluate(async () => { const m = await import('/src/shared/ui/toast/context.ts'); m.useToastStore.getState().show('Ответ отправлен — сотрудник увидит его в этой же заявке') })
    await page.waitForTimeout(700)
    await page.screenshot({ path: `${OUT}/${tag}-toast-${w}.png` })
  },
  async bank(page, w) {
    await page.goto(BASE + '/bank'); await page.waitForTimeout(1500)
    await page.screenshot({ path: `${OUT}/${tag}-bank-${w}.png` })
  },
  async modal(page, w) {
    await page.goto(BASE + '/bank/applications/43baeda1-33b8-48d2-ab7b-0116293d3f27'); await page.waitForTimeout(2500)
    await page.getByRole('button', { name: 'Одобрить' }).first().click(); await page.waitForTimeout(800)
    await page.screenshot({ path: `${OUT}/${tag}-modal-${w}.png` })
  },
  async loading(page, w) {
    await page.route((u) => u.pathname.startsWith("/api/"), async (r) => { await new Promise((res) => setTimeout(res, 8000)); await r.continue().catch(() => {}) })
    await page.goto(BASE + '/client'); await page.waitForTimeout(1000)
    await page.screenshot({ path: `${OUT}/${tag}-loading-${w}.png` })
  },
  async error(page, w) {
    await page.route((u) => u.pathname.startsWith("/api/"), (r) => r.fulfill({ status: 500, json: { message: 'Сервер недоступен' } }))
    await page.goto(BASE + '/client'); await page.waitForTimeout(2500)
    await page.screenshot({ path: `${OUT}/${tag}-error-${w}.png` })
  },
  async client(page, w) {
    await page.goto(BASE + '/client'); await page.waitForTimeout(1500)
    await page.screenshot({ path: `${OUT}/${tag}-client-${w}.png` })
  },
  async demo(page, w) {
    await page.goto(BASE + '/demo'); await page.waitForTimeout(1500)
    await page.screenshot({ path: `${OUT}/${tag}-demo-${w}.png` })
  },
}
for (const w of widths) {
  for (const [name, fn] of Object.entries(shots)) {
    if (only && !only.split(',').includes(name)) continue
    const ctx = await browser.newContext({ viewport: { width: w, height: w > 500 ? 900 : 844 }, locale: 'ru-RU', reducedMotion: 'reduce' })
    const page = await ctx.newPage()
    page.on('pageerror', (e) => console.log('pageerror', name, w, e.message))
    try { await fn(page, w) } catch (e) { console.log('fail', name, w, e.message.split('\n')[0]) }
    await ctx.close()
  }
}
await browser.close()
