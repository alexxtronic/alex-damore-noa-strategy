// usage: node shots.mjs <outDir> <slide[?clicks=N]>... [--wait ms] [--port 3030]
// Screenshots slides from the running dev server at 1280x720, after the
// entrance animation settles. Use ?clicks=N to see a slide's finished state.
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
const args = process.argv.slice(2)
const opt = (k, d) => { const i = args.indexOf(k); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v }
const wait = +opt('--wait', 8000)
const port = opt('--port', 3030)
const [out, ...slides] = args
if (!out || !slides.length) { console.error('usage: node shots.mjs <outDir> <slide>...'); process.exit(1) }
mkdirSync(out, { recursive: true })
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const p = await b.newPage({ viewport: { width: 1280, height: 720 } })
p.on('console', m => { if (m.type() === 'error') console.log('ERR', m.text().slice(0, 200)) })
p.on('pageerror', e => console.log('PAGEERROR', e.message))
for (const s of slides) {
  await p.goto(`http://localhost:${port}/${s}`, { waitUntil: 'networkidle' })
  await p.waitForTimeout(wait)
  const f = `${out}/${s.replace(/\W/g, '_')}.png`
  await p.screenshot({ path: f })
  console.log(f)
}
await b.close()
