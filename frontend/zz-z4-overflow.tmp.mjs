import { chromium } from '@playwright/test'
const BASE = 'http://127.0.0.1:5204'
const b = await chromium.launch()
const ctx0 = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p0 = await ctx0.newPage()
await p0.goto(BASE + '/client'); await p0.waitForTimeout(2500)
const clientLinks = [...new Set(await p0.locator('a[href^="/client/applications/"]').evaluateAll(as => as.map(a => a.getAttribute('href'))))]
await p0.goto(BASE + '/bank'); await p0.waitForTimeout(2500)
const bankLinks = [...new Set(await p0.locator('a[href^="/bank/applications/"]').evaluateAll(as => as.map(a => a.getAttribute('href'))))]
await ctx0.close()
const draft = clientLinks.find(h => h.endsWith('/edit')) 
const routes = ['/', '/demo', '/client', '/client/new', ...clientLinks.slice(0, 6), ...(draft ? [1,2,3,4,5].map(s => draft.split('?')[0] + '?step=' + s) : []), '/bank', ...bankLinks.slice(0, 3), '/nope']
console.log('routes', routes.length)
const widths = (process.argv[2] ?? '320,375,390,768,1024,1280,1440').split(',').map(Number)
for (const w of widths) {
  const ctx = await b.newContext({ viewport: { width: w, height: 800 }, reducedMotion: 'reduce' })
  await ctx.addInitScript(() => {
    window.sessionStorage.setItem('demo-run', JSON.stringify({ state: { companyInn: '7701234567', role: 'client', run: { scenarioId: 'alternatives', companyInn: '7701234567', role: 'client', startedAt: '2026-10-22T00:00:00Z', applicationId: null, done: [], collapsed: false, prefill: true } }, version: 0 }))
  })
  const p = await ctx.newPage()
  for (const r of routes) {
    try {
      await p.goto(BASE + r); await p.waitForTimeout(1500)
      const res = await p.evaluate(() => {
        const de = document.documentElement
        const over = de.scrollWidth - de.clientWidth
        const bad = []
        if (over > 0) for (const el of document.querySelectorAll('body *')) { const r = el.getBoundingClientRect(); if (r.right > de.clientWidth + 1 && r.width > 0) { const st = getComputedStyle(el); if (st.position !== 'fixed') bad.push(el.tagName + '.' + String(el.className).slice(0, 60) + ' r=' + Math.round(r.right)) } }
        return { over, bad: bad.slice(0, 6) }
      })
      if (res.over > 0) console.log(w, r, 'OVER', res.over, res.bad.join(' | '))
    } catch (e) { console.log(w, r, 'ERR', e.message.split('\n')[0]) }
  }
  await ctx.close()
}
await b.close()
