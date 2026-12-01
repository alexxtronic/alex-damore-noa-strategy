<script setup lang="ts">
// "From analysis to a decision": one piece of work followed from the question
// to the recommendation (Boligsiden, co-developed with my team), then three
// results and my degree. Facts from my CV, wording kept to what it says:
// about 5,000 controlled prompts, n8n and Supabase edge functions, "up to
// 70%" for key accounts, 44% MQL conversion rate for key accounts, 10+ hours
// a week for the sales team.
// Motion: a lime line runs through the four stops, each lights as it passes,
// then the numbers rise and count up (CSS and SVG, no WebGL). Print and
// reduced motion show everything.
import { computed, onBeforeUnmount, ref } from 'vue'
import { onSlideEnter, onSlideLeave, useNav, useSlideContext } from '@slidev/client'
import { arrived, departed, onScreen } from '../composables/entrance'

interface Stop { n: string, k: string, title: string, body: string }
interface Stat { pre?: string, to?: number, post?: string, text?: string, label: string, src: string }

const STOPS: Stop[] = [
  { n: '01', k: 'The question', title: 'Do AI answers mention Boligsiden?', body: 'Asking a chatbot by hand gives you anecdotes, not a benchmark.' },
  { n: '02', k: 'The method', title: 'About 5,000 controlled prompts', body: 'Run across LLMs with n8n and Supabase edge functions. An agent scans every answer.' },
  { n: '03', k: 'The finding', title: 'A trend on a dashboard', body: 'A repeatable benchmark the client can watch, in place of one-off spot checks.' },
  { n: '04', k: 'The recommendation', title: 'An AI integration strategy', body: 'Delivered for Boligsiden, including GEO and AEO.' },
]

const STATS: Stat[] = [
  { to: 44, post: '%', label: 'higher MQL conversion rate for key accounts', src: 'HubSpot and Clay · Sunrise' },
  { pre: 'up to ', to: 70, post: '%', label: 'less manual reporting and lead routing work for key accounts', src: 'n8n automation · Dear Future' },
  { to: 10, post: '+', label: 'hours a week saved for a sales team', src: 'HubSpot lead scoring · Dear Future' },
  { text: 'B.Sc.', label: 'Environmental & Data Science. Enough to ask a data team better questions.', src: 'Kent State University' },
]

const N = STOPS.length
const W = 1104
const GAP = 18
const COL = (W - (N - 1) * GAP) / N

const { isPrintMode } = useNav()
const { $renderContext } = useSlideContext()
const live = computed(() => !isPrintMode.value
  && ['slide', 'presenter'].includes($renderContext?.value ?? 'slide'))
const reduced = typeof window !== 'undefined'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches
const still = !live.value || reduced

// step: -1 nothing, 0..3 stops lit, 4 numbers shown
const step = ref(still || onScreen('s4t') ? N : -1)
const count = ref(step.value >= N ? 1 : 0) // 0 to 1, drives the count-up
const drawn = computed(() => step.value < 0 ? 0 : Math.min(W, (step.value + 1) * (COL + GAP)))

const timers: ReturnType<typeof setTimeout>[] = []
let raf = 0
function clear() {
  timers.forEach(clearTimeout)
  timers.length = 0
  cancelAnimationFrame(raf)
}
function countUp() {
  const t0 = performance.now()
  const tick = (now: number) => {
    const k = Math.min(1, (now - t0) / 1100)
    count.value = 1 - (1 - k) ** 3
    if (k < 1)
      raf = requestAnimationFrame(tick)
  }
  raf = requestAnimationFrame(tick)
}
onSlideEnter(() => {
  clear()
  if (!live.value || reduced || !arrived('s4t')) {
    step.value = N
    count.value = 1
    return
  }
  step.value = -1
  count.value = 0
  for (let i = 0; i < N; i++)
    timers.push(setTimeout(() => (step.value = i), 450 + i * 620))
  timers.push(setTimeout(() => {
    step.value = N
    countUp()
  }, 450 + N * 620 + 150))
})
onSlideLeave(() => {
  clear()
  departed('s4t')
  if (live.value && !reduced) {
    timers.push(setTimeout(() => {
      step.value = -1
      count.value = 0
    }, 1000))
  }
})
onBeforeUnmount(clear)

const shownNumber = (s: Stat) => Math.round((s.to ?? 0) * count.value)
</script>

<template>
  <div class="s4t" :class="{ still }">
    <p class="k lead">
      One piece of work, start to finish <span>· Boligsiden, with my team</span>
    </p>

    <div class="path">
      <svg class="rail" :viewBox="`0 0 ${W} 4`" preserveAspectRatio="none" aria-hidden="true">
        <line class="rail-bg" x1="0" y1="2" :x2="W" y2="2" />
        <line
          class="rail-fg" x1="0" y1="2" :x2="W" y2="2"
          :style="{ strokeDasharray: `${W}`, strokeDashoffset: `${W - drawn}` }"
        />
      </svg>
      <article
        v-for="(s, i) in STOPS" :key="s.n" class="stop" :class="{ on: step >= i, last: i === N - 1 }"
      >
        <p class="kick">
          <span class="n">{{ s.n }}</span>{{ s.k }}
        </p>
        <h3>{{ s.title }}</h3>
        <p class="body">
          {{ s.body }}
        </p>
      </article>
    </div>
    <p class="src under">
      CV: Dear Future, Copenhagen
    </p>

    <p class="k lead two">
      What it looks like when the numbers reach the people who use them
    </p>
    <div class="stats" :class="{ on: step >= N }">
      <article v-for="(s, i) in STATS" :key="s.label" class="stat" :style="{ '--i': i }">
        <p class="big">
          <span v-if="s.pre" class="pre">{{ s.pre }}</span><template v-if="s.text">
            {{ s.text }}
          </template><template v-else>
            {{ shownNumber(s) }}{{ s.post }}
          </template>
        </p>
        <p class="label">
          {{ s.label }}
        </p>
        <p class="src">
          {{ s.src }}
        </p>
      </article>
    </div>
  </div>
</template>

<style scoped>
.s4t {
  position: absolute;
  left: 88px;
  right: 88px;
  top: 222px;
  bottom: 36px;
  display: flex;
  flex-direction: column;
}

.k {
  margin: 0;
  font-family: 'IBM Plex Mono', ui-monospace, monospace;
  font-size: 11.5px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--lime);
}

.k span {
  color: var(--grey);
}

.lead.two {
  margin-top: 34px;
}

.src {
  margin: 0;
  font-family: 'IBM Plex Mono', ui-monospace, monospace;
  font-size: 10.5px;
  letter-spacing: 0.02em;
  color: rgba(138, 143, 152, 0.85);
}

.src.under {
  margin-top: 8px;
}

.path {
  position: relative;
  margin-top: 12px;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 18px;
}

.rail {
  position: absolute;
  left: 0;
  top: -1px;
  width: 100%;
  height: 4px;
  overflow: visible;
  pointer-events: none;
}

.rail-bg,
.rail-fg {
  fill: none;
  stroke-width: 2;
  vector-effect: non-scaling-stroke;
}

.rail-bg {
  stroke: rgba(255, 255, 255, 0.1);
  stroke-dasharray: 3 5;
}

.rail-fg {
  stroke: var(--lime);
  filter: drop-shadow(0 0 6px rgba(184, 248, 24, 0.55));
  transition: stroke-dashoffset 0.6s cubic-bezier(0.22, 1, 0.36, 1);
}

.stop {
  display: flex;
  flex-direction: column;
  min-height: 172px;
  padding: 16px 16px 14px;
  background: var(--panel);
  border: 1px solid var(--line);
  border-top-color: transparent;
  border-radius: 0 0 12px 12px;
  opacity: 0.22;
  transform: translateY(8px);
  transition:
    opacity 0.5s ease 0.2s,
    transform 0.7s cubic-bezier(0.22, 1, 0.36, 1) 0.2s;
}

.stop.on {
  opacity: 1;
  transform: none;
}

.stop.last.on {
  background: linear-gradient(180deg, rgba(184, 248, 24, 0.08), var(--panel) 70%);
}

.stop p,
.stop h3 {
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

.stop h3 {
  margin-top: 8px;
  font-size: 20px;
  font-weight: 500;
  letter-spacing: -0.01em;
  line-height: 1.2;
  color: #fff;
}

.body {
  margin-top: 8px !important;
  font-size: 14.5px;
  font-weight: 300;
  line-height: 1.42;
  color: #e6e8eb;
}

.stats {
  margin-top: 16px;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 18px;
}

.stat {
  display: flex;
  flex-direction: column;
  min-height: 150px;
  padding: 2px 0 2px 16px;
  border-left: 3px solid var(--lime);
  opacity: 0;
  transform: translateY(20px);
  transition: opacity 0.5s ease, transform 0.7s cubic-bezier(0.22, 1, 0.36, 1);
  transition-delay: calc(var(--i) * 120ms);
}

.stats.on .stat {
  opacity: 1;
  transform: none;
}

.stat p {
  margin: 0;
}

.big {
  font-size: 46px;
  font-weight: 500;
  letter-spacing: -0.03em;
  line-height: 1;
  color: var(--lime);
  white-space: nowrap;
}

.big .pre {
  margin-right: 2px;
  font-size: 18px;
  font-weight: 400;
  letter-spacing: 0;
  color: var(--grey);
}

.label {
  margin-top: 8px !important;
  font-size: 15px;
  font-weight: 300;
  line-height: 1.38;
  color: #e6e8eb;
}

.stat .src {
  margin-top: auto;
  padding-top: 10px;
}

.still .stop,
.still .stat,
.still .rail-fg {
  transition: none;
}
</style>
