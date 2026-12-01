<script setup lang="ts">
// "I've advised the people who decide": three rungs on one staircase, from
// the numbers to the strategy to the story. Facts from my CV (Renegade
// Marketing Agency, Global Citizen), wording kept to what the CV says.
// Motion: a lime line climbs the card tops, one rung at a time on arrival
// (2D SVG, no WebGL). Print and reduced motion show everything.
import { computed, onBeforeUnmount, ref } from 'vue'
import { onSlideEnter, onSlideLeave, useNav, useSlideContext } from '@slidev/client'
import { arrived, departed, onScreen } from '../composables/entrance'

interface Rung { n: string, k: string, title: string, body: string, who: string, src: string }

const RUNGS: Rung[] = [
  {
    n: '01',
    k: 'The numbers',
    title: 'Dashboards for the C-level',
    body: 'Lead analyst and paid ads manager for the Empire State Building and B2B enterprise clients. My dashboards informed C-level decisions.',
    who: 'Renegade',
    src: 'CV',
  },
  {
    n: '02',
    k: 'The strategy',
    title: 'Direction for client teams',
    body: 'Directed strategy for urban real estate and financial clients, managing teams across paid, content and UX.',
    who: 'Renegade',
    src: 'CV',
  },
  {
    n: '03',
    k: 'The story',
    title: 'The pitch and the repositioning',
    body: 'Co-created the client narratives, pitch decks and thought leadership behind brand repositioning and go-to-market campaigns.',
    who: 'Renegade',
    src: 'CV',
  },
]
const N = RUNGS.length // steps 0 to 2 climb the rungs, 3 shows the bottom row

const { isPrintMode } = useNav()
const { $renderContext } = useSlideContext()
const live = computed(() => !isPrintMode.value
  && ['slide', 'presenter'].includes($renderContext?.value ?? 'slide'))
const reduced = typeof window !== 'undefined'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches
const still = !live.value || reduced
const step = ref(still || onScreen('s3') ? N : -1)
const timers: ReturnType<typeof setTimeout>[] = []
function clear() {
  timers.forEach(clearTimeout)
  timers.length = 0
}
onSlideEnter(() => {
  clear()
  if (!live.value || reduced || !arrived('s3')) {
    step.value = N
    return
  }
  step.value = -1
  for (let i = 0; i <= N; i++)
    timers.push(setTimeout(() => (step.value = i), 500 + i * 850))
})
onSlideLeave(() => {
  clear()
  departed('s3')
  // Land finished: the next real arrival replays the climb from the start.
  step.value = N
})
onBeforeUnmount(clear)

// The climbing line runs along the card tops: across rung 1, up to rung 2,
// across, up to rung 3, across. Geometry in this component's own pixels.
const W = 1104
const COL = (W - 2 * 24) / 3
const TOP = [140, 74, 8]
const X = [0, COL + 24, 2 * (COL + 24)]
const PATH = `M 0 ${TOP[0]} H ${X[1] - 12} V ${TOP[1]} H ${X[2] - 12} V ${TOP[2]} H ${W}`
const LEN = (X[1] - 12) + (TOP[0] - TOP[1]) + (X[2] - X[1]) + (TOP[1] - TOP[2]) + (W - X[2] + 12)
const STOPS = [COL, (X[1] - 12) + (TOP[0] - TOP[1]) + (X[2] - 12 - (X[1] - 12)) - 12, LEN]
const drawn = computed(() => step.value < 0 ? 0 : STOPS[Math.min(step.value, N - 1)])
</script>

<template>
  <div class="s3c" :class="{ still }">
    <div class="whole">
      <p class="k">
        The climb
      </p>
      <p class="big">
        From the numbers <b>to the room where it&rsquo;s decided.</b>
      </p>
      <p class="src">
        CV: Renegade Marketing Agency, New York and Copenhagen
      </p>
    </div>

    <svg class="climb" :viewBox="`0 0 ${W} 240`" aria-hidden="true">
      <path class="rail-bg" :d="PATH" />
      <path
        class="rail-fg" :d="PATH"
        :style="{ strokeDasharray: `${LEN}`, strokeDashoffset: `${LEN - drawn}` }"
      />
    </svg>

    <article
      v-for="(r, i) in RUNGS" :key="r.n" class="rung" :class="{ on: step >= i, top: i === N - 1 }"
      :style="{ left: `${X[i]}px`, top: `${TOP[i]}px`, width: `${COL}px` }"
    >
      <p class="kick">
        <span class="n">{{ r.n }}</span>{{ r.k }}
      </p>
      <h3>{{ r.title }}</h3>
      <p class="body">
        {{ r.body }}
      </p>
      <p class="foot">
        <span class="who">{{ r.who }}</span><span class="src">{{ r.src }}</span>
      </p>
    </article>

    <div class="exit" :class="{ on: step >= N }">
      <div>
        <p class="k">
          And at Global Citizen
        </p>
        <p class="t">
          Cross-platform strategies to drive institutional partnerships and corporate engagement, built on audience insight and performance data.
        </p>
        <p class="src">
          CV: Global Citizen, New York
        </p>
      </div>
      <div>
        <p class="k">
          Why the order matters
        </p>
        <p class="t">
          The listing asks for someone who defines the challenge, sets direction and makes a clear recommendation. Each rung taught me one of them.
        </p>
        <p class="src">
          NoA listing · The position
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.s3c {
  position: absolute;
  left: 88px;
  right: 88px;
  top: 222px;
  bottom: 36px;
}

.k {
  margin: 0;
  font-family: 'IBM Plex Mono', ui-monospace, monospace;
  font-size: 11.5px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--lime);
}

.src {
  margin: 0;
  font-family: 'IBM Plex Mono', ui-monospace, monospace;
  font-size: 10.5px;
  letter-spacing: 0.02em;
  color: rgba(138, 143, 152, 0.85);
}

.whole {
  position: absolute;
  left: 0;
  top: 0;
  width: 700px;
}

.whole .big {
  margin: 6px 0 6px;
  font-size: 28px;
  font-weight: 400;
  letter-spacing: -0.02em;
  line-height: 1.15;
  color: #fff;
}

.whole .big b {
  font-weight: 500;
  color: var(--lime);
}

.climb {
  position: absolute;
  left: 0;
  top: 0;
  width: 1104px;
  height: 240px;
  overflow: visible;
  pointer-events: none;
}

.rail-bg,
.rail-fg {
  fill: none;
  stroke-width: 2;
}

.rail-bg {
  stroke: rgba(255, 255, 255, 0.1);
  stroke-dasharray: 3 5;
}

.rail-fg {
  stroke: var(--lime);
  filter: drop-shadow(0 0 6px rgba(184, 248, 24, 0.55));
  transition: stroke-dashoffset 0.9s cubic-bezier(0.22, 1, 0.36, 1);
}

.rung {
  position: absolute;
  height: 176px;
  display: flex;
  flex-direction: column;
  padding: 16px 18px 14px;
  background: var(--panel);
  border: 1px solid var(--line);
  border-top-color: transparent;
  border-radius: 0 0 12px 12px;
  opacity: 0.22;
  transform: translateY(8px);
  transition:
    opacity 0.5s ease 0.35s,
    transform 0.7s cubic-bezier(0.22, 1, 0.36, 1) 0.35s;
}

.rung.on {
  opacity: 1;
  transform: none;
}

.rung.top.on {
  background: linear-gradient(180deg, rgba(184, 248, 24, 0.08), var(--panel) 70%);
}

.rung p,
.rung h3 {
  margin: 0;
}

.kick {
  font-family: 'IBM Plex Mono', ui-monospace, monospace;
  font-size: 11.5px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--grey);
}

.kick .n {
  margin-right: 10px;
  color: var(--lime);
}

.rung h3 {
  margin-top: 8px;
  font-size: 22px;
  font-weight: 500;
  letter-spacing: -0.01em;
  color: #fff;
}

.body {
  margin-top: 8px !important;
  font-size: 14.5px;
  font-weight: 300;
  line-height: 1.42;
  color: #e6e8eb;
}

.foot {
  margin-top: auto !important;
  padding-top: 8px;
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}

.who {
  font-family: 'IBM Plex Mono', ui-monospace, monospace;
  font-size: 11px;
  padding: 3px 7px;
  border: 1px solid rgba(184, 248, 24, 0.4);
  border-radius: 5px;
  color: var(--lime);
  white-space: nowrap;
}

.foot .src {
  text-align: right;
  white-space: nowrap;
}

.exit {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 24px;
  padding-top: 16px;
  border-top: 1px dashed rgba(184, 248, 24, 0.35);
  opacity: 0;
  transform: translateY(8px);
  transition:
    opacity 0.5s ease,
    transform 0.7s cubic-bezier(0.22, 1, 0.36, 1);
}

.exit.on {
  opacity: 1;
  transform: none;
}

.exit .t {
  margin: 6px 0 5px;
  font-size: 15px;
  font-weight: 300;
  line-height: 1.42;
  color: #e6e8eb;
}

.exit .t b {
  font-weight: 500;
  color: #fff;
}

.still .rung,
.still .exit,
.still .rail-fg {
  transition: none;
}
</style>
