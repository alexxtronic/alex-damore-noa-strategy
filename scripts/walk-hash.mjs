// usage: node scripts/walk-hash.mjs <baseUrl> <lastSlide>
// Walks forward with the right arrow and back with the left, in headless
// Chrome, and reports console errors and WebGL contexts. For hash routing.
import { chromium } from 'playwright-core'
const base = process.argv[2]
const last = +process.argv[3]
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const p = await b.newPage({ viewport: { width: 1440, height: 810 } })
await p.addInitScript(() => {
  window.__gl = 0
  const orig = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (type, ...a) {
    const had = this.__c
    const c = orig.call(this, type, ...a)
    if (c && /webgl/.test(type) && !had) { this.__c = 1; window.__gl++ }
    return c
  }
})
const logs = []
const failed = []
p.on('console', m => { if (m.type() === 'error') logs.push(m.text().slice(0, 160)) })
p.on('pageerror', e => logs.push('pageerror ' + e.message))
p.on('response', r => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`) })
const at = () => new URL(p.url()).hash.replace('#/', '').split('?')[0]
await p.goto(`${base}#/1`, { waitUntil: 'networkidle' })
await p.waitForTimeout(3000)
const seen = [at()]
for (let i = 0; i < 20 && at() !== String(last); i++) { await p.keyboard.press('ArrowRight'); await p.waitForTimeout(3200); seen.push(at()) }
const end = at()
for (let i = 0; i < 20 && at() !== '1'; i++) { await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(900) }
const photo = await p.evaluate(async (u) => (await fetch(u)).status, new URL('who/me.jpg', base).href)
console.log('forward', seen.join(' > '), '| end', end, '| back at', at())
console.log('webgl contexts', await p.evaluate(() => window.__gl), '| photo', photo, '| fonts', await p.evaluate(() => [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family).filter((v, i, a) => a.indexOf(v) === i).join(', ')))
console.log('errors', logs.length, logs.slice(0, 10)); console.log('failed requests', failed.length, failed.slice(0, 10))
await b.close()
