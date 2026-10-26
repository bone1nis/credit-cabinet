import { chromium } from '@playwright/test'
const OUT = 'C:/Users/Glumovsv/AppData/Local/Temp/claude/c--Users-Glumovsv-Documents-alfa-hack/20817648-1341-4468-b792-028d935248a2/scratchpad/shots-z3/'
const url = 'http://127.0.0.1:5203/client/applications/43baeda1-33b8-48d2-ab7b-0116293d3f27'
const browser = await chromium.launch()
const probe = (page) => page.evaluate(() => {
  const g = (s) => document.querySelector(s)
  const draw = g('.cashflow-chart__draw'); const arc = g('.risk-gauge__zone_positive'); const needle = g('.risk-gauge__needle'); const lb = g('.load-bar__fill')
  return {
    draw: draw && getComputedStyle(draw).transform,
    arc: arc && getComputedStyle(arc).strokeDashoffset,
    needle: needle && getComputedStyle(needle).transform,
    score: g('.risk-gauge__score b')?.textContent,
    load: lb && getComputedStyle(lb).width,
  }
})
for (const reduced of ['no-preference', 'reduce']) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: reduced })
  const page = await ctx.newPage()
  await page.goto(url); await page.waitForTimeout(2500)
  console.log(reduced, 'before scroll', JSON.stringify(await probe(page)))
  await page.locator('.risk-gauge').scrollIntoViewIfNeeded()
  await page.waitForTimeout(250); console.log(reduced, 'gauge +250ms', JSON.stringify(await probe(page)))
  await page.waitForTimeout(2200); console.log(reduced, 'gauge +2.4s', JSON.stringify(await probe(page)))
  await page.locator('.cashflow-chart').scrollIntoViewIfNeeded()
  await page.waitForTimeout(300); console.log(reduced, 'cash +300ms', JSON.stringify(await probe(page)))
  if (reduced === 'no-preference') await page.locator('.cashflow-chart').screenshot({ path: OUT + 'anim-cash-300.png' })
  await page.waitForTimeout(1500); console.log(reduced, 'cash +1.8s', JSON.stringify(await probe(page)))
  if (reduced === 'no-preference') await page.locator('.cashflow-chart').screenshot({ path: OUT + 'anim-cash-end.png' })
  // повторный показ: уход на список и назад по SPA
  if (reduced === 'no-preference') {
    await page.evaluate(() => { history.pushState({}, '', '/client'); dispatchEvent(new PopStateEvent('popstate')) }); await page.waitForTimeout(1200)
    await page.evaluate((u) => { history.pushState({}, '', new URL(u).pathname); dispatchEvent(new PopStateEvent('popstate')) }, url); await page.waitForTimeout(1500)
    await page.locator('.risk-gauge').scrollIntoViewIfNeeded()
    const durs = await page.evaluate(() => [document.querySelector('.risk-gauge__needle')?.style.transitionDuration, document.querySelector('.cashflow-chart__draw')?.style.transitionDuration])
    console.log('repeat durations', durs)
  }
  await ctx.close()
}
await browser.close()
