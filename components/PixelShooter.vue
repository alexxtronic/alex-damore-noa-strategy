<script setup lang="ts">
// A small, original pixel shooter, used by slide 2.
//
// Each target is a slot on the slide (x, y, w, h in slide pixels). Until it's
// shot, a marching "claim" creature sways inside the slot; once hit it breaks
// into pixels and the slot's `reveal` content builds in its place.
//
// Every hit is one Slidev click (give the page `clicks: <targets.length>`), so
// arrows, the wheel and the other window (presenter / audience) stay in step:
// when the click count rises without a local hit, the gun fires on its own at
// the next target in order. A BroadcastChannel tells the other window which
// target was hit, so both show the same one fall.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { onSlideEnter, onSlideLeave, useNav, useSlideContext } from '@slidev/client'
import { parseSprite, prefersReducedMotion, seeded } from './PixelKit'

export interface ShooterTarget {
  x: number
  y: number
  w: number
  h: number
  label?: string
  tone?: 'lime' | 'grey'
}

const props = withDefaults(defineProps<{
  targets: ShooterTarget[]
  channel: string
  cell?: number // px per sprite cell for the creatures
  gun?: 'bottom' | 'top'
  gunY: number // top edge of the gun sprite
  gunCell?: number
  maxSway?: number
  hint?: { y: number, text: string } | null
  score?: { x: number, y: number, label: string } | null
}>(), {
  cell: 10,
  gun: 'bottom',
  gunCell: 6,
  maxSway: 56,
  hint: null,
  score: null,
})

// Original sprite: a speech bubble with eyes and feet. A claim that walks.
const BODY = [
  '..#########..',
  '.###########.',
  '#############',
  '###..###..###',
  '###..###..###',
  '#############',
  '.###########.',
]
const FRAME_A = parseSprite([...BODY, '.##...##..##.', '##....#....##'])
const FRAME_B = parseSprite([...BODY, '..##..##.##..', '..##...#.##..'])
const GUN = parseSprite([
  '.....#.#.....',
  '.....###.....',
  '...#######...',
  '.###########.',
  '#############',
  '##.#######.##',
])

const W = 1280
const SHOT_LEN = 22
const SHOT_SPEED = 1500 // px per second
const SWAY_STEPS = 4 // steps from centre to either edge

const N = computed(() => props.targets.length)
const AW = computed(() => FRAME_A.w * props.cell)
const AH = computed(() => FRAME_A.h * props.cell)
const LABEL_H = computed(() => Math.round(props.cell * 1.6))
const GW = computed(() => GUN.w * props.gunCell)
const GH = computed(() => GUN.h * props.gunCell)
const down = computed(() => props.gun === 'top')

const rnd = seeded(4)
const scatter = FRAME_A.cells.map(() => ({
  dx: (rnd() - 0.5) * 1.8,
  dy: (rnd() - 0.5) * 1.6 - 0.3,
  d: Math.round(rnd() * 160),
}))

const { isPrintMode } = useNav()
const { $clicksContext, $renderContext } = useSlideContext()
const reduced = prefersReducedMotion()
// Overview thumbnails and the presenter's next-slide preview are stills.
const live = computed(() => !isPrintMode.value
  && ['slide', 'presenter'].includes($renderContext?.value ?? 'slide'))
const clicks = computed(() => Math.max(0, Math.min(N.value, $clicksContext.current || 0)))

const root = ref<HTMLElement>()
const active = ref(false)
const order = ref<number[]>([]) // hit order
const dying = ref<boolean[]>([])
const swayStep = ref(0) // -SWAY_STEPS .. SWAY_STEPS
const walk = ref(0)
const gunX = ref(W / 2)
const shot = ref<{ x: number, y: number, target: number } | null>(null)
const fired = ref(false)

const hits = computed(() => (isPrintMode.value ? N.value : order.value.length))
const cleared = computed(() => hits.value >= N.value)
const isDead = (i: number) => isPrintMode.value || order.value.includes(i)

// ---------- geometry ----------
function amp(i: number) {
  return Math.max(0, Math.min(props.maxSway, (props.targets[i].w - AW.value) / 2))
}
function alienX(i: number) {
  const t = props.targets[i]
  return t.x + t.w / 2 - AW.value / 2 + (swayStep.value / SWAY_STEPS) * amp(i)
}
function alienY(i: number) {
  const t = props.targets[i]
  const h = AH.value + (t.label ? LABEL_H.value + props.cell : 0)
  return t.y + Math.max(0, (t.h - h) / 2)
}
const shotStartY = computed(() => (down.value ? props.gunY + GH.value : props.gunY - SHOT_LEN))

// ---------- state sync ----------
function setInstant(n: number) {
  const ord = order.value.slice(0, n)
  for (let i = 0; ord.length < n && i < N.value; i++) {
    if (!ord.includes(i))
      ord.push(i)
  }
  order.value = ord
  dying.value = props.targets.map(() => false)
  shot.value = null
  autoPending = false
  glide = null
}

const timers = new Set<ReturnType<typeof setTimeout>>()
function later(fn: () => void, ms: number) {
  const t = setTimeout(() => {
    timers.delete(t)
    fn()
  }, ms)
  timers.add(t)
}

let bc: BroadcastChannel | null = null
const wanted = new Map<number, number>()

function hit(i: number, fromUser: boolean) {
  if (order.value.includes(i))
    return
  order.value = [...order.value, i]
  dying.value = dying.value.map((d, k) => (k === i ? true : d))
  later(() => {
    dying.value = dying.value.map((d, k) => (k === i ? false : d))
  }, reduced ? 0 : 460)
  if (fromUser) {
    bc?.postMessage({ n: order.value.length, i })
    if (($clicksContext.current || 0) < order.value.length)
      $clicksContext.current = order.value.length
  }
}

let autoPending = false
let glide: { from: number, to: number, t0: number, target: number } | null = null

function autoFire() {
  if (autoPending)
    return
  autoPending = true
  // A short wait lets the other window's "which one" message land first.
  later(() => {
    autoPending = false
    if (!active.value || order.value.length >= clicks.value)
      return
    const n = order.value.length + 1
    const pick = wanted.get(n)
    const target = pick !== undefined && !order.value.includes(pick)
      ? pick
      : [...Array(N.value).keys()].find(i => !order.value.includes(i))
    if (target === undefined)
      return
    shot.value = null
    glide = { from: gunX.value, to: alienX(target) + AW.value / 2, t0: performance.now(), target }
  }, 90)
}

watch(clicks, (n) => {
  if (!active.value || !live.value || n < order.value.length || n > order.value.length + 1) {
    setInstant(n)
    return
  }
  if (n === order.value.length + 1)
    autoFire()
})

// ---------- loop ----------
let raf = 0
let last = 0
let marchAcc = 0
let dir = 1

function marchMs() {
  const left = Math.max(1, N.value - order.value.length)
  return 150 + 270 * (left / N.value) // faster as claims fall
}

function frame(t: number) {
  raf = requestAnimationFrame(frame)
  // Hits are swept along the shot's path, so a long frame can't skip one.
  const dt = last ? Math.min(0.25, (t - last) / 1000) : 0
  last = t

  if (!reduced && !cleared.value) {
    marchAcc += dt * 1000
    if (marchAcc >= marchMs()) {
      marchAcc = 0
      walk.value ^= 1
      if (Math.abs(swayStep.value + dir) > SWAY_STEPS)
        dir = -dir
      swayStep.value += dir
    }
  }

  if (glide) {
    const k = Math.min(1, (t - glide.t0) / 220)
    const e = 1 - (1 - k) ** 3
    gunX.value = glide.from + (glide.to - glide.from) * e
    if (k >= 1) {
      shot.value = { x: gunX.value, y: shotStartY.value, target: glide.target }
      glide = null
    }
  }

  const s = shot.value
  if (!s)
    return
  const y0 = s.y
  const y1 = y0 + (down.value ? 1 : -1) * SHOT_SPEED * dt
  // The shot's tip sweeps this band this frame.
  const tip0 = down.value ? y0 + SHOT_LEN : y0
  const tip1 = down.value ? y1 + SHOT_LEN : y1
  const lo = Math.min(tip0, tip1)
  const hi = Math.max(tip0, tip1)

  let best = -1
  let bestY = 0
  for (let i = 0; i < N.value; i++) {
    if (order.value.includes(i))
      continue
    if (s.target >= 0 && i !== s.target)
      continue
    const ay = alienY(i)
    if (hi < ay || lo > ay + AH.value)
      continue
    if (s.target < 0) {
      const ax = alienX(i)
      if (s.x < ax - 6 || s.x > ax + AW.value + 6)
        continue
    }
    // Nearest to the gun wins.
    if (best < 0 || (down.value ? ay < bestY : ay > bestY)) {
      best = i
      bestY = ay
    }
  }
  if (best >= 0) {
    shot.value = null
    hit(best, s.target < 0)
    return
  }
  shot.value = (y1 < -40 || y1 > 760) ? null : { ...s, y: y1 }
}

function start() {
  cancelAnimationFrame(raf)
  last = 0
  raf = requestAnimationFrame(frame)
}
function stop() {
  cancelAnimationFrame(raf)
  raf = 0
  timers.forEach(clearTimeout)
  timers.clear()
  glide = null
  autoPending = false
}

// ---------- input ----------
function toSlideX(e: PointerEvent) {
  const r = root.value?.getBoundingClientRect()
  if (!r || !r.width)
    return gunX.value
  return Math.max(48, Math.min(W - 48, ((e.clientX - r.left) / r.width) * W))
}
function onMove(e: PointerEvent) {
  if (!active.value || !live.value || glide || cleared.value)
    return
  gunX.value = toSlideX(e)
}
function onDown(e: PointerEvent) {
  if (e.button !== 0 || !active.value || !live.value || cleared.value)
    return
  if (shot.value || glide || autoPending)
    return
  gunX.value = toSlideX(e)
  shot.value = { x: gunX.value, y: shotStartY.value, target: -1 }
  fired.value = true
}

// ---------- lifecycle ----------
onMounted(() => {
  setInstant(clicks.value)
  if (typeof BroadcastChannel !== 'undefined' && live.value) {
    bc = new BroadcastChannel(props.channel)
    bc.onmessage = (ev) => {
      const { n, i } = ev.data ?? {}
      if (typeof n === 'number' && typeof i === 'number')
        wanted.set(n, i)
    }
  }
})

onSlideEnter(() => {
  if (!live.value)
    return
  stop()
  wanted.clear()
  setInstant(clicks.value)
  swayStep.value = 0
  dir = 1
  marchAcc = 0
  gunX.value = W / 2
  fired.value = order.value.length > 0
  active.value = true
  start()
})
onSlideLeave(() => {
  active.value = false
  stop()
  setInstant(clicks.value)
})
onBeforeUnmount(() => {
  stop()
  bc?.close()
  bc = null
})

// For headless checks.
defineExpose({ order, alienX, alienY })
</script>

<template>
  <div
    ref="root" class="shooter" :class="{ live: live && active, cleared }"
    :style="{ '--cell': `${cell}px` }"
    :data-click-ignore="live && active && !cleared ? '' : null"
    @pointermove="onMove" @pointerdown="onDown"
  >
    <template v-for="(t, i) in targets" :key="i">
      <div
        v-if="!isDead(i) || dying[i]"
        class="claim" :class="[t.tone ?? 'lime', { dying: dying[i] }]"
        :style="{ left: `${alienX(i)}px`, top: `${alienY(i)}px`, width: `${AW}px` }"
        aria-hidden="true"
      >
        <svg :viewBox="`0 0 ${FRAME_A.w} ${FRAME_A.h}`" :width="AW" :height="AH" shape-rendering="crispEdges">
          <g v-show="walk === 0 || dying[i]">
            <rect
              v-for="(c, k) in FRAME_A.cells" :key="k" :x="c[0]" :y="c[1]" width="1.03" height="1.03"
              :style="{ '--dx': scatter[k].dx * (i % 2 ? 1 : -1), '--dy': scatter[k].dy, '--d': `${scatter[k].d}ms` }"
            />
          </g>
          <g v-show="walk === 1 && !dying[i]">
            <rect v-for="(c, k) in FRAME_B.cells" :key="k" :x="c[0]" :y="c[1]" width="1.03" height="1.03" />
          </g>
        </svg>
        <span v-if="t.label" :style="{ marginTop: `${cell}px`, fontSize: `${LABEL_H}px` }">{{ t.label }}</span>
      </div>

      <div
        v-if="isDead(i) && !dying[i]" class="reveal"
        :style="{ left: `${t.x}px`, top: `${t.y}px`, width: `${t.w}px`, height: `${t.h}px` }"
      >
        <slot name="reveal" :i="i" />
      </div>
    </template>

    <i v-if="shot" class="shot" :style="{ left: `${shot.x}px`, top: `${shot.y}px`, height: `${SHOT_LEN}px` }" />

    <svg
      class="gun" :class="{ flip: down }" :viewBox="`0 0 ${GUN.w} ${GUN.h}`" shape-rendering="crispEdges"
      :width="GW" :height="GH"
      :style="{ left: `${gunX - GW / 2}px`, top: `${gunY}px` }" aria-hidden="true"
    >
      <rect v-for="(c, k) in GUN.cells" :key="k" :x="c[0]" :y="c[1]" width="1.03" height="1.03" />
    </svg>

    <p v-if="hint" class="hint" :class="{ off: fired || cleared }" :style="{ top: `${hint.y}px` }">
      {{ hint.text }}
    </p>
    <p v-if="score" class="score" :class="{ done: cleared }" :style="{ left: `${score.x}px`, top: `${score.y}px` }">
      {{ score.label }} {{ hits }}/{{ N }}
    </p>
  </div>
</template>

<style scoped>
.shooter {
  position: absolute;
  inset: 0;
  overflow: hidden;
  user-select: none;
}

.shooter.live:not(.cleared) {
  cursor: crosshair;
}

svg {
  display: block;
  overflow: visible;
}

.claim {
  position: absolute;
  pointer-events: none;
}

.claim.lime svg {
  fill: var(--lime);
}

.claim.grey svg {
  fill: var(--grey);
}

.claim span {
  display: block;
  font-family: 'Silkscreen', monospace;
  line-height: 1;
  letter-spacing: 0.04em;
  text-align: center;
  color: var(--grey);
  transition: opacity 0.2s steps(2);
}

.claim rect {
  transition:
    transform 0.42s cubic-bezier(0.3, 0, 0.7, 1) var(--d),
    opacity 0.3s steps(3) var(--d);
}

/* --dx / --dy are in sprite cells. */
.claim.dying rect {
  transform: translate(calc(var(--dx) * 10px), calc(var(--dy) * 10px));
  opacity: 0;
}

.claim.dying span {
  opacity: 0;
}

.reveal {
  position: absolute;
  animation: build 0.5s steps(6) both;
}

@keyframes build {
  from {
    clip-path: inset(0 100% 0 0);
  }
  to {
    clip-path: inset(0 0 0 0);
  }
}

.gun {
  position: absolute;
  fill: var(--lime);
  pointer-events: none;
  transition: opacity 0.5s steps(4);
}

.gun.flip {
  transform: scaleY(-1);
}

.cleared .gun {
  opacity: 0;
}

.shot {
  position: absolute;
  width: 6px;
  margin-left: -3px;
  background: var(--lime);
  pointer-events: none;
}

.hint,
.score {
  position: absolute;
  margin: 0;
  font-family: 'Silkscreen', monospace;
  font-size: 15px;
  line-height: 1;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  pointer-events: none;
}

.hint {
  left: 0;
  right: 0;
  text-align: center;
  color: var(--grey);
  transition: opacity 0.3s steps(3);
}

.hint.off {
  opacity: 0;
}

.score {
  color: var(--lime);
}

.live .score.done {
  animation: blink 0.9s steps(1) 3;
}

@keyframes blink {
  50% {
    opacity: 0;
  }
}

/* Print and stills: just the answers. */
.shooter:not(.live) .gun,
.shooter:not(.live) .hint,
.shooter:not(.live) .shot {
  display: none;
}

@media (prefers-reduced-motion: reduce) {
  .reveal,
  .live .score.done {
    animation: none;
  }
}
</style>
