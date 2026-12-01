<script setup lang="ts">
// Three line-art crates ride in on a conveyor, their lids pop open on a lime
// inside, and as the camera lands flat (looking straight down into them) each
// open crate sits exactly on its lime number square. Once they have landed, a
// pixel mosaic blinks over the plan and scatters, leaving the three lines.
// The plan is my proposal; the agency names are from the NoA listing.
import { computed, onBeforeUnmount, ref } from 'vue'
import { onSlideLeave, useNav, useSlideContext } from '@slidev/client'
import * as THREE from 'three'
import { INK, ease, easeOut, lerp, span, toWorld, useLineArt } from './LineArt'
import { prefersReducedMotion, seeded } from './PixelKit'

const ITEMS = [
  { do: 'Listen to the Danish agencies.', check: '&Co, NoA Ignite, Bold, NoA Health and NoA Connect. Check: I can say where each one needs strategy, and where it goes missing today.' },
  { do: 'Name the unit’s first offers.', check: 'Two or three, shaped with the data scientists. Check: each one fits on a page a client can say yes to.' },
  { do: 'Take one to a client.', check: 'Starting with a client NoA already has. Check: one paid engagement that began in the unit.' },
]

const CELL = 44
const COLS = 25
const ROWS = 8
const STEP = 33 // roller spacing on the belt
const TONES = ['#b8f818', '#b8f818', '#b8f818', '#2b2e33', '#3d4148', '#5b6068', '#8a8f98', '#e9ebee']

const rnd = seeded(14)
const squares: { x: number, y: number, c: string, dx: number, dy: number, d: number, a: number }[] = []
for (let y = 0; y < ROWS; y++) {
  for (let x = 0; x < COLS; x++) {
    const r = rnd()
    const tone = TONES[Math.floor(rnd() * TONES.length)]
    const ang = rnd() * Math.PI * 2
    const far = 620 + rnd() * 520
    const d = rnd()
    if (x === 0 && y % 3 === 0)
      continue // the three numbered squares live in the list itself
    // Dense over the text, thinning toward the right edge.
    if (r > 0.82 - (x / COLS) * 0.42)
      continue
    squares.push({
      x: x * CELL,
      y: y * CELL,
      c: tone,
      dx: Math.cos(ang) * far + (x - 6) * 26,
      dy: Math.sin(ang) * far * 0.7,
      d: Math.round(d * 380),
      a: Math.round(rnd() * 420),
    })
  }
}

type Phase = 'pre' | 'mosaic' | 'done'
const { isPrintMode } = useNav()
const { $renderContext } = useSlideContext()
const reduced = prefersReducedMotion()
const live = computed(() => ['slide', 'presenter'].includes($renderContext?.value ?? 'slide'))
const still = computed(() => reduced || isPrintMode.value || !live.value)
// Live slides wait in 'pre' for the crates. Everything else shows the plan.
const phase = ref<Phase>('pre')
const shown = computed<Phase>(() => (still.value ? 'done' : phase.value))
const timers = new Set<ReturnType<typeof setTimeout>>()

function stop() {
  timers.forEach(clearTimeout)
  timers.clear()
}
function later(ms: number, fn: () => void) {
  const t = setTimeout(() => {
    timers.delete(t)
    fn()
  }, ms)
  timers.add(t)
}

// ---------- 3D arrival ----------
// The slide plane is the factory floor: the belt runs down the number column
// and the crates stand on it, so their height points at the viewer. Tilted,
// that reads as an isometric conveyor; flat, it is a view straight down into
// three open crates, which is three lime squares.
const DURATION = 2.35
const MOSAIC_MS = 280 // how long the mosaic holds after the crates land
const canvas = ref<HTMLCanvasElement>()
const SQ = 44 // number square (see `li b` CSS)
const SQ_X = 88
const SQ_Y = (i: number) => 244 + i * 132
const TALL = 38
const BELT_TOP = 208
const BELT_END = 1240 // far off the bottom edge: where crates come from
const PIVOT: [number, number] = [SQ_X + SQ / 2, 398]
const LIME_EDGE = 0x6E9A0A

let world: THREE.Group | undefined
let rollers: THREE.Group | undefined
let beltLine: THREE.LineBasicMaterial | undefined
let edgeLine: THREE.LineBasicMaterial | undefined
const crates: { g: THREE.Group, hinge: THREE.Group }[] = []
const cA = new THREE.Color()
const cB = new THREE.Color()

useLineArt({
  canvas,
  duration: DURATION,
  build(s) {
    beltLine = s.keep(new THREE.LineBasicMaterial({ color: INK.soft, transparent: true }))
    edgeLine = s.keep(new THREE.LineBasicMaterial({ color: INK.line }))
    const off = { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }
    const wall = s.keep(new THREE.MeshBasicMaterial({ color: INK.bg, side: THREE.DoubleSide, ...off }))
    const lime = s.keep(new THREE.MeshBasicMaterial({ color: INK.lime, ...off }))
    const none = s.keep(new THREE.MeshBasicMaterial({ visible: false }))

    // `world` spins about the number column; s.orbit adds the pitch.
    const p = toWorld(PIVOT[0], PIVOT[1])
    world = new THREE.Group()
    const inner = new THREE.Group()
    inner.position.copy(p).negate()
    world.add(inner)
    s.root.add(world)

    // Belt: two rails, a lower pair for thickness, and rollers that scroll.
    const seg = (pts: [number, number, number][]) =>
      new THREE.Line(s.keep(new THREE.BufferGeometry().setFromPoints(pts.map(q => toWorld(q[0], q[1], q[2])))), beltLine!)
    const L = SQ_X - 10
    const R = SQ_X + SQ + 10
    for (const z of [0, -10]) {
      inner.add(seg([[L, BELT_TOP, z], [L, BELT_END, z]]))
      inner.add(seg([[R, BELT_TOP, z], [R, BELT_END, z]]))
    }
    inner.add(seg([[L, BELT_TOP, 0], [R, BELT_TOP, 0], [R, BELT_TOP, -10], [L, BELT_TOP, -10], [L, BELT_TOP, 0]]))
    rollers = new THREE.Group()
    for (let y = BELT_TOP + STEP; y < BELT_END; y += STEP)
      rollers.add(seg([[L, y, 0], [R, y, 0]]))
    inner.add(rollers)

    // Crates: open boxes with a lime floor and a lid hinged on the far edge.
    const body = s.keep(new THREE.BoxGeometry(SQ, SQ, TALL))
    body.translate(SQ / 2, SQ / 2, TALL / 2)
    const bodyEdges = s.keep(new THREE.EdgesGeometry(body))
    const base = s.keep(new THREE.PlaneGeometry(SQ, SQ))
    base.translate(SQ / 2, SQ / 2, TALL - 7) // filled nearly to the brim
    const lid = s.keep(new THREE.PlaneGeometry(SQ, SQ))
    lid.translate(SQ / 2, -SQ / 2, 0)
    const lidEdges = s.keep(new THREE.EdgesGeometry(lid))
    ITEMS.forEach((_, i) => {
      const g = new THREE.Group()
      g.add(new THREE.Mesh(body, [wall, wall, wall, wall, none, none]))
      g.add(new THREE.Mesh(base, lime))
      g.add(new THREE.LineSegments(bodyEdges, edgeLine!))
      const hinge = new THREE.Group()
      hinge.position.set(0, SQ, TALL)
      hinge.add(new THREE.Mesh(lid, wall))
      hinge.add(new THREE.LineSegments(lidEdges, edgeLine!))
      g.add(hinge)
      inner.add(g)
      crates[i] = { g, hinge }
    })
  },
  update({ t }, s) {
    const k = ease(span(t, 1.4, 2.3)) // landing
    s.orbit(0, lerp(-0.95, 0, k), lerp(1.8, 1, k), PIVOT)
    const p = toWorld(PIVOT[0], PIVOT[1])
    world!.position.set(p.x + lerp(300, 0, k), p.y + lerp(-70, 0, k), 0)
    world!.rotation.z = lerp(0.62, 0, k)

    beltLine!.opacity = easeOut(span(t, 0, 0.3)) * (1 - span(k, 0.35, 0.9))
    // Rollers scroll while anything is still travelling.
    const run = easeOut(span(t, 0.1, 1.25)) * 900
    rollers!.position.y = run % STEP

    edgeLine!.color.copy(cA.set(INK.line).lerp(cB.set(LIME_EDGE), span(k, 0.5, 1)))
    crates.forEach((c, i) => {
      const start = 0.12 + i * 0.2
      const ride = easeOut(span(t, start, start + 0.7))
      const y = lerp(BELT_END, SQ_Y(i), ride)
      c.g.position.copy(toWorld(SQ_X, y + SQ))
      c.g.visible = t >= start
      // Lid pops past upright, then rests exactly upright (edge-on when flat).
      const pop = span(t, start + 0.72, start + 1.04)
      const back = 1 + 2.2 * (pop - 1) ** 3 + 1.2 * (pop - 1) ** 2
      c.hinge.rotation.x = -Math.PI / 2 * (pop <= 0 ? 0 : back)
    })
  },
  onArrive() {
    stop()
    phase.value = 'pre'
    // Safety net: never leave the plan hidden if the stage cannot draw.
    later((DURATION + 0.8) * 1000, () => (phase.value = 'done'))
  },
  onSettled() {
    stop()
    if (still.value || phase.value !== 'pre') {
      phase.value = 'done'
      return
    }
    // Crates have landed: the lime squares take over, the mosaic blinks over
    // the plan and scatters.
    phase.value = 'mosaic'
    later(MOSAIC_MS, () => (phase.value = 'done'))
  },
})

onSlideLeave(() => {
  stop()
  // Re-arm after the slide has scrolled away, so the next arrival starts clean.
  later(1000, () => (phase.value = 'pre'))
})
onBeforeUnmount(stop)
</script>

<template>
  <canvas ref="canvas" class="s14-3d" :class="{ gone: shown !== 'pre' }" aria-hidden="true" />
  <div class="s14" :class="[`is-${shown}`, { still }]">
    <ol>
      <li v-for="(item, i) in ITEMS" :key="i" :style="{ '--i': i }">
        <b aria-hidden="true">{{ i + 1 }}</b>
        <div>
          <h3>{{ item.do }}</h3>
          <p>{{ item.check }}</p>
        </div>
      </li>
    </ol>
    <div class="mosaic" aria-hidden="true">
      <i
        v-for="(s, i) in squares" :key="i"
        :style="{ 'left': `${s.x}px`, 'top': `${s.y}px`, 'background': s.c, '--dx': `${s.dx}px`, '--dy': `${s.dy}px`, '--d': `${s.d}ms`, '--a': `${s.a}ms` }"
      />
    </div>
  </div>
</template>

<style>
.p-14 .head h1 {
  font-size: 60px;
}

.p-14 .head h2 {
  margin-top: 16px;
  font-size: 24px;
  color: var(--grey);
}
</style>

<style scoped>
.s14-3d {
  position: absolute;
  left: 0;
  top: 0;
  width: 1280px;
  height: 720px;
  pointer-events: none;
  transition: opacity 0.3s ease 0.15s;
}

.s14-3d.gone {
  opacity: 0;
}

.s14 {
  position: absolute;
  left: 88px;
  top: 244px;
  width: 1100px;
  height: 352px;
}

ol {
  margin: 0;
  padding: 0;
  list-style: none;
}

li {
  position: absolute;
  left: 0;
  top: calc(var(--i) * 132px);
  display: flex;
  gap: 30px;
  align-items: flex-start;
}

li b {
  flex: none;
  width: 44px;
  height: 44px;
  background: var(--lime);
  color: #08090a;
  font-family: 'Silkscreen', monospace;
  font-size: 22px;
  font-weight: 400;
  line-height: 44px;
  text-align: center;
}

li div {
  transition: opacity 0.45s ease 0.25s;
}

/* The lime squares take over from the crates the moment they land. */
li b {
  transition: opacity 0.1s linear;
}

li h3 {
  margin: -3px 0 0;
  font-size: 34px;
  font-weight: 400;
  letter-spacing: -0.02em;
  line-height: 1.15;
  color: var(--text);
}

li p {
  margin: 8px 0 0;
  font-size: 18px;
  font-weight: 300;
  line-height: 1.35;
  color: var(--grey);
}

.mosaic i {
  position: absolute;
  width: 44px;
  height: 44px;
  transform: translate(var(--dx), var(--dy));
  opacity: 0;
  transition:
    transform 0.85s cubic-bezier(0.5, 0, 0.2, 1) calc(var(--d) * 0.5),
    opacity 0.4s steps(4) calc(var(--d) * 0.5 + 350ms);
}

/* Before the scatter: squares sit on the grid and hide the text. */
.is-pre li div,
.is-mosaic li div {
  opacity: 0;
  transition: none;
}

.is-pre li b {
  opacity: 0;
  transition: none;
}

.is-pre .mosaic i,
.is-mosaic .mosaic i {
  transform: none;
  transition: opacity 0.16s steps(2) calc(var(--a) * 0.5);
}

.is-mosaic .mosaic i {
  opacity: 1;
}

.still li div,
.still li b,
.still .mosaic i {
  transition: none;
}

@media (prefers-reduced-motion: reduce) {
  li div,
  .mosaic i {
    transition: none !important;
  }
}
</style>
