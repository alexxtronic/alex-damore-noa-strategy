<script setup lang="ts">
// Who I am: Alex's portrait redrawn as moving lime code (2D canvas, no
// WebGL), with past projects on the right.
// The photo is public/who/me.jpg (or .png / .webp). Until it exists, a
// generic bust stands in so the slide still works.
// Facts from the vault (20 Career): agency note (Boligsiden ~5,000
// prompt variations, co-developed; Novo sentiment dashboard), Renegade note
// (Empire State Building "to 1.6 million followers in one year"), Global
// Citizen note ("7x increase in ROAS"). Supabase edge functions (Boligsiden)
// and the Ahrefs MCP (Novo) were stated by Alex on 24 Nov 2026.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { onSlideEnter, onSlideLeave, useNav, useSlideContext } from '@slidev/client'
import { arrived, departed, onScreen } from '../composables/entrance'

interface Job { who: string, via: string, what: string, body: string, stack: string }

const JOBS: Job[] = [
  {
    who: 'Boligsiden',
    via: 'with my team',
    what: 'AI search visibility (GEO / AEO)',
    body: 'A custom tracker. n8n and Supabase edge functions run about 5,000 controlled prompts across LLMs, an agent scans every answer for Boligsiden, and a dashboard shows the trend.',
    stack: 'n8n · Supabase edge functions · multi-LLM',
  },
  {
    who: 'Novo Nordisk',
    via: '',
    what: 'Brand sentiment',
    body: 'An AI dashboard that tracks how the brand is talked about across the web, built on the Ahrefs MCP.',
    stack: 'Ahrefs MCP · AI dashboard',
  },
]

const LINE = 'What questions do you have?'

// Canvas geometry (CSS px).
const W = 460
const H = 600
const FONT_PX = 7.4
const ROW_H = 8.2
const RAMP = ' .:-=+*#%@'
const GLITCH = '01<>/{}[]$#&*'
const CODE = 'const sov = await geo.scan({ prompts: 5000, models: llms }) '
  + 'supabase.functions.invoke("mentions") n8n.trigger(webhook) '
  + 'ahrefs.mcp.sentiment(brand) dashboard.render({ trend: "weekly" }) '
  + '0x5f 0110 1011 agent.scan(answers).mentions("brand") '

const { isPrintMode } = useNav()
const { $renderContext } = useSlideContext()
const live = computed(() => !isPrintMode.value
  && ['slide', 'presenter'].includes($renderContext?.value ?? 'slide'))
const reduced = typeof window !== 'undefined'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches
const dev = import.meta.env.DEV

const canvas = ref<HTMLCanvasElement>()
const placeholder = ref(false)
const shown = ref(!live.value || reduced || onScreen('s15'))
const typed = ref(shown.value ? LINE.length : 0)

let ctx: CanvasRenderingContext2D | null = null
let cols = 0
let rows = 0
let cellW = 5
let bright = new Float32Array(0)
let edge = new Uint8Array(0)
let seed = new Float32Array(0)
let ready = false
let raf = 0
let t0 = 0
let full = true // draw fully revealed (redraw, print, reduced motion)
const timers: ReturnType<typeof setTimeout>[] = []

function hash(a: number, b: number, c = 0) {
  const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453
  return s - Math.floor(s)
}

// A plain bust, used until the real photo is in public/who/.
function bust(): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = 300
  c.height = 400
  const g = c.getContext('2d')!
  g.fillStyle = '#000'
  g.fillRect(0, 0, 300, 400)
  const head = g.createRadialGradient(130, 130, 10, 150, 150, 110)
  head.addColorStop(0, '#e8e8e8')
  head.addColorStop(1, '#6a6a6a')
  g.fillStyle = head
  g.beginPath()
  g.ellipse(150, 150, 66, 84, 0, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = '#8c8c8c'
  g.fillRect(122, 220, 56, 50)
  const body = g.createRadialGradient(150, 300, 20, 150, 380, 170)
  body.addColorStop(0, '#bdbdbd')
  body.addColorStop(1, '#4a4a4a')
  g.fillStyle = body
  g.beginPath()
  g.ellipse(150, 400, 150, 130, 0, Math.PI, 0)
  g.fill()
  return c
}

function loadPhoto(): Promise<CanvasImageSource & { width: number, height: number }> {
  const base = import.meta.env.BASE_URL || '/'
  const names = ['me.jpg', 'me.png', 'me.webp']
  return new Promise((resolve) => {
    const next = (i: number) => {
      if (i >= names.length) {
        placeholder.value = true
        resolve(bust())
        return
      }
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => next(i + 1)
      img.src = `${base}who/${names[i]}`
    }
    next(0)
  })
}

// Turn the photo into per-cell brightness, a subject mask and an outline.
function sample(img: CanvasImageSource & { width: number, height: number }) {
  const off = document.createElement('canvas')
  off.width = cols
  off.height = rows
  const g = off.getContext('2d', { willReadFrequently: true })!
  const iw = img.width
  const ih = img.height
  const want = W / H
  let sw = iw
  let sh = ih
  if (iw / ih > want)
    sw = ih * want
  else
    sh = iw / want
  const sx = (iw - sw) / 2
  const sy = (ih - sh) * 0.3
  g.drawImage(img, sx, sy, sw, sh, 0, 0, cols, rows)
  const px = g.getImageData(0, 0, cols, rows).data
  const n = cols * rows
  const lum = new Float32Array(n)
  const rgb = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    const r = px[i * 4]
    const gg = px[i * 4 + 1]
    const b = px[i * 4 + 2]
    rgb[i * 3] = r
    rgb[i * 3 + 1] = gg
    rgb[i * 3 + 2] = b
    lum[i] = (0.2126 * r + 0.7152 * gg + 0.0722 * b) / 255
  }
  // Background guess: the border cells. A plain backdrop gets masked out; a
  // busy one keeps everything and leans on a vignette instead.
  const border: number[] = []
  // Top edge and upper sides only: shoulders usually touch the bottom.
  for (let c = 0; c < cols; c++) border.push(c, cols + c)
  for (let r = 0; r < Math.floor(rows * 0.55); r++) border.push(r * cols, r * cols + 1, r * cols + cols - 1, r * cols + cols - 2)
  const bg = [0, 0, 0]
  for (const i of border) for (let k = 0; k < 3; k++) bg[k] += rgb[i * 3 + k] / border.length
  let spread = 0
  for (const i of border) {
    let d = 0
    for (let k = 0; k < 3; k++) d += (rgb[i * 3 + k] - bg[k]) ** 2
    spread += Math.sqrt(d) / border.length
  }
  const plain = spread < 38
  // Stretch contrast over the subject only (not the masked backdrop), so
  // eyes, brows and mouth separate from skin.
  const subj = Array.from(lum).filter(l => l > 0.04).sort((a, b) => a - b)
  const pool = subj.length > n * 0.1 ? subj : Array.from(lum).sort((a, b) => a - b)
  const lo = pool[Math.floor(pool.length * 0.04)]
  const hi = pool[Math.floor(pool.length * 0.98)]
  const mask = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / cols)
    const c = i % cols
    let m = 1
    if (plain) {
      let d = 0
      for (let k = 0; k < 3; k++) d += (rgb[i * 3 + k] - bg[k]) ** 2
      const x = (Math.sqrt(d) / 441 - 0.07) / 0.14
      m = Math.max(0, Math.min(1, x))
    }
    const vx = (c / cols - 0.5) * 2
    const vy = (r / rows - 0.42) * 2
    const v = Math.max(0, 1 - Math.max(0, Math.hypot(vx * 0.9, vy * 0.75) - 0.7) * 1.6)
    mask[i] = m * v
    const l = Math.max(0, Math.min(1, (lum[i] - lo) / Math.max(0.05, hi - lo)))
    bright[i] = mask[i] * (0.16 + 0.84 * l ** 1.5)
  }
  // Sobel on the masked image: the silhouette plus the face's main lines.
  const mag = new Float32Array(n)
  const at = (r: number, c: number) => {
    const rr = Math.max(0, Math.min(rows - 1, r))
    const cc = Math.max(0, Math.min(cols - 1, c))
    return bright[rr * cols + cc] * 0.6 + mask[rr * cols + cc] * 0.4
  }
  const mags: number[] = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const gx = at(r - 1, c + 1) + 2 * at(r, c + 1) + at(r + 1, c + 1)
        - at(r - 1, c - 1) - 2 * at(r, c - 1) - at(r + 1, c - 1)
      const gy = at(r + 1, c - 1) + 2 * at(r + 1, c) + at(r + 1, c + 1)
        - at(r - 1, c - 1) - 2 * at(r - 1, c) - at(r - 1, c + 1)
      const m = Math.hypot(gx, gy)
      mag[r * cols + c] = m
      if (m > 0.02)
        mags.push(m)
    }
  }
  mags.sort((a, b) => a - b)
  const thr = Math.max(0.12, mags[Math.floor(mags.length * 0.82)] ?? 1)
  for (let i = 0; i < n; i++) edge[i] = mag[i] > thr ? 1 : 0
}

function setup() {
  const el = canvas.value
  if (!el)
    return false
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  el.width = W * dpr
  el.height = H * dpr
  ctx = el.getContext('2d')
  if (!ctx)
    return false
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.font = `500 ${FONT_PX}px "IBM Plex Mono", ui-monospace, monospace`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  cellW = Math.max(4.4, ctx.measureText('0').width) + 0.6
  cols = Math.floor(W / cellW)
  rows = Math.floor(H / ROW_H)
  const n = cols * rows
  bright = new Float32Array(n)
  edge = new Uint8Array(n)
  seed = new Float32Array(n)
  for (let i = 0; i < n; i++) seed[i] = hash(i % cols, Math.floor(i / cols), 9)
  return true
}

function draw(t: number, still: boolean) {
  if (!ctx || !ready)
    return
  ctx.clearRect(0, 0, W, H)
  const tick = Math.floor(t * 9)
  const scroll = still ? 0 : Math.floor(t * 6)
  const scanY = still ? -99 : ((t % 6) / 6) * (rows + 30) - 15
  for (let r = 0; r < rows; r++) {
    const y = r * ROW_H + ROW_H / 2
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c
      const s = seed[i]
      // Code rain: each column has its own drop speed and phase.
      let rain = 0
      if (!still && hash(c, 3) > 0.45) {
        const speed = 7 + hash(c, 5) * 14
        const head = ((t * speed + hash(c, 7) * 200) % (rows + 24)) - 12
        const d = head - r
        if (d >= 0 && d < 9)
          rain = 1 - d / 9
      }
      const scan = Math.max(0, 1 - Math.abs(r - scanY) / 3)
      const b = bright[i]
      const e = edge[i]
      if (b < 0.05 && !e && rain < 0.05)
        continue
      // Arrival: rows decrypt top to bottom through random glyphs.
      let ch: string
      let alpha: number
      let col = '#b8f818'
      const reveal = 0.1 + (r / rows) * 1.1 + s * 0.4
      if (!still && t < reveal) {
        if (t < reveal - 0.3 || b < 0.05)
          continue
        ch = GLITCH[Math.floor(hash(c, r, tick) * GLITCH.length)]
        ctx.globalAlpha = 0.9
        ctx.fillStyle = '#eaffb0'
        ctx.fillText(ch, c * cellW + cellW / 2, y)
        continue
      }
      if (b < 0.05 && !e) {
        // Background rain only: faint.
        ch = CODE[(i * 7 + scroll * cols) % CODE.length]
        alpha = rain * 0.16
      }
      else if (e) {
        ch = b > 0.55 ? (s > 0.5 ? '@' : '#') : (s > 0.5 ? '0' : '1')
        alpha = 0.95
        col = '#dcff86'
      }
      else if (b > 0.3) {
        // Lit skin: character density follows brightness, so the face reads.
        const k = (b - 0.3) / 0.7
        ch = RAMP[Math.max(1, Math.min(RAMP.length - 1, Math.round(1 + k * (RAMP.length - 2) + (s - 0.5) * 0.8)))]
        alpha = 0.4 + 0.6 * k
      }
      else {
        // Mid tones read as streaming code, so the face is made of it.
        ch = CODE[(i + scroll) % CODE.length]
        alpha = 0.1 + 0.6 * b
      }
      if (!still && hash(c + 17, r, tick) > 0.993) {
        ch = GLITCH[Math.floor(hash(r, c, tick) * GLITCH.length)]
        alpha = 1
        col = '#eaffb0'
      }
      if (rain > 0.05 && b >= 0.05) {
        alpha = Math.min(1, alpha + rain * 0.5)
        if (rain > 0.85) {
          col = '#eaffb0'
          ch = GLITCH[Math.floor(hash(c, r, tick) * GLITCH.length)]
        }
      }
      if (scan > 0 && b >= 0.05) {
        alpha = Math.min(1, alpha + scan * 0.45)
        if (scan > 0.6)
          col = '#eaffb0'
      }
      if (ch === ' ' || alpha < 0.02)
        continue
      ctx.globalAlpha = alpha
      ctx.fillStyle = col
      ctx.fillText(ch, c * cellW + cellW / 2, y)
    }
  }
  ctx.globalAlpha = 1
}

let last = 0
function loop(now: number) {
  raf = requestAnimationFrame(loop)
  if (now - last < 1000 / 30)
    return
  last = now
  const t = full ? 99 + now / 1000 : (now - t0) / 1000
  draw(t, false)
}

function stop() {
  cancelAnimationFrame(raf)
  raf = 0
}

function start() {
  stop()
  if (!live.value || reduced) {
    draw(99, true)
    return
  }
  raf = requestAnimationFrame(loop)
}

function clearTimers() {
  timers.forEach(clearTimeout)
  timers.length = 0
}

function typeIn(delay: number) {
  for (let i = 0; i <= LINE.length; i++)
    timers.push(setTimeout(() => (typed.value = i), delay + i * 38))
}

onMounted(async () => {
  if (!setup())
    return
  if (document.fonts?.ready)
    await document.fonts.ready
  setup()
  const img = await loadPhoto()
  sample(img)
  ready = true
  start()
})

onSlideEnter(() => {
  clearTimers()
  const fresh = arrived('s15')
  if (!live.value || reduced || !fresh) {
    full = true
    shown.value = true
    typed.value = LINE.length
    start()
    return
  }
  full = false
  t0 = performance.now()
  shown.value = false
  typed.value = 0
  timers.push(setTimeout(() => (shown.value = true), 300))
  typeIn(1900)
  start()
})

onSlideLeave(() => {
  clearTimers()
  departed('s15')
  timers.push(setTimeout(stop, 900))
})

onBeforeUnmount(() => {
  stop()
  clearTimers()
})
</script>

<template>
  <div class="s15" :class="{ shown }">
    <div class="frame">
      <p class="whoami">
        <span class="lime">&gt;</span> whoami
      </p>
      <canvas ref="canvas" class="pic" aria-label="Portrait of Alex D'Amore drawn in code characters" role="img" />
      <p v-if="placeholder && dev" class="drop">
        placeholder: save the portrait as public/who/me.jpg
      </p>
    </div>
    <div class="col">
      <article v-for="(j, i) in JOBS" :key="j.who" class="job" :style="{ '--i': i }">
        <p class="who">
          {{ j.who }} <span v-if="j.via" class="via">{{ j.via }}</span>
        </p>
        <h3>{{ j.what }}</h3>
        <p class="body">
          {{ j.body }}
        </p>
        <p class="stack">
          {{ j.stack }}
        </p>
      </article>
      <div class="earlier" style="--i: 2">
        <p class="k">
          Before that, growth
        </p>
        <p class="row">
          <span class="big">1.6M</span> TikTok followers in one year for the Empire State Building
        </p>
        <p class="row">
          <span class="big">7x</span> increase in ROAS at Global Citizen
        </p>
      </div>
      <p class="line">
        <span class="lime">&gt;</span> {{ LINE.slice(0, typed) }}<i class="cur">_</i>
      </p>
    </div>
  </div>
</template>

<style>
.p-15 .head {
  margin-left: 520px;
}

.p-15 .head h1 {
  font-size: 60px;
}

.p-15 .head h2 {
  margin-top: 14px;
  font-size: 24px;
  color: var(--grey);
}
</style>

<style scoped>
.frame {
  position: absolute;
  left: 52px;
  top: 64px;
  width: 460px;
  height: 640px;
}

.whoami {
  margin: 0 0 10px;
  font-family: 'IBM Plex Mono', monospace;
  font-size: 13px;
  color: var(--grey);
}

.pic {
  display: block;
  width: 460px;
  height: 600px;
}

.drop {
  position: absolute;
  left: 0;
  bottom: -18px;
  margin: 0;
  font-family: 'IBM Plex Mono', monospace;
  font-size: 10px;
  color: #f2b84b;
}

.col {
  position: absolute;
  left: 608px;
  right: 88px;
  top: 232px;
  bottom: 36px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.job,
.earlier {
  opacity: 0;
  transform: translateY(20px);
  transition: opacity 0.5s ease, transform 0.7s cubic-bezier(0.22, 1, 0.36, 1);
  transition-delay: calc(0.5s + var(--i) * 160ms);
}

.shown .job,
.shown .earlier {
  opacity: 1;
  transform: none;
}

.job {
  padding: 14px 18px 12px;
  border: 1px solid var(--line);
  border-left: 3px solid var(--lime);
  border-radius: 10px;
  background: var(--panel);
}

.who {
  margin: 0;
  font-family: 'IBM Plex Mono', monospace;
  font-size: 13px;
  color: var(--lime);
}

.via {
  margin-left: 6px;
  color: var(--grey);
}

h3 {
  margin: 2px 0 0;
  font-size: 22px;
  font-weight: 600;
  line-height: 1.2;
  color: var(--text);
}

.body {
  margin: 6px 0 0;
  font-size: 15.5px;
  line-height: 1.42;
  color: #d5d8dd;
}

.stack {
  margin: 6px 0 0;
  font-family: 'IBM Plex Mono', monospace;
  font-size: 11px;
  color: var(--grey);
}

.earlier .k {
  margin: 0 0 4px;
  font-family: 'IBM Plex Mono', monospace;
  font-size: 11px;
  color: var(--grey);
}

.row {
  margin: 2px 0 0;
  font-size: 16px;
  color: #d5d8dd;
}

.big {
  display: inline-block;
  min-width: 58px;
  font-size: 22px;
  font-weight: 600;
  color: var(--lime);
}

.line {
  margin: auto 0 0;
  font-family: 'IBM Plex Mono', monospace;
  font-size: 22px;
  font-weight: 500;
  color: var(--text);
  white-space: nowrap;
}

.cur {
  font-style: normal;
  color: var(--lime);
  animation: s15-blink 1s steps(1) infinite;
}

@keyframes s15-blink {
  50% {
    opacity: 0;
  }
}

@media print {
  .job,
  .earlier {
    opacity: 1;
    transform: none;
    transition: none;
  }
  .cur {
    animation: none;
  }
}
</style>
