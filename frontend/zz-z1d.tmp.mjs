import { chromium } from '@playwright/test'
const b = await chromium.launch()
const p = await b.newPage({ viewport: { width: 390, height: 844 } })
await p.goto('http://127.0.0.1:5201/' + (process.argv[2] ?? ''))
await p.waitForTimeout(1500)
const H = await p.evaluate(() => document.documentElement.scrollHeight)
for (let y = 0; y < H; y += 500) { await p.evaluate((v) => window.scrollTo(0, v), y); await p.waitForTimeout(60) }
console.log(await p.evaluate(() => [...document.querySelectorAll('.route-transition *')].filter(e => { const r = e.getBoundingClientRect(); if (r.right <= 391) return false; let a = e.parentElement; while (a && !a.classList.contains('route-transition')) { if (getComputedStyle(a).overflowX !== 'visible') return false; a = a.parentElement } return true }).map(e => { let a = e.parentElement; const ch = []; while (a && !a.classList.contains('route-transition')) { ch.push((a.className?.baseVal ?? a.className) + ':' + getComputedStyle(a).overflowX); a = a.parentElement } return e.tagName + '.' + (e.className?.baseVal ?? e.className) + ' ' + Math.round(e.getBoundingClientRect().right) + ' | ' + ch.slice(0, 4).join(' < ') }).slice(0, 15).join('\n')))
await b.close()
