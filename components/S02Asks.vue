<script setup lang="ts">
// Three jobs in one role: each card is one ask from the listing (paraphrased,
// with its section), what I hear in it, and one line of proof from my CV.
// Source: noastrategy.teamtailor.com/jobs/8293521, read 1 Dec 2026.
// Arrival: CSS stagger, then the line types in with a blinking cursor.
import { computed, onBeforeUnmount, ref } from 'vue'
import { onSlideEnter, onSlideLeave, useNav, useSlideContext } from '@slidev/client'
import { arrived, departed, onScreen } from '../composables/entrance'

interface Edge {
  n: string
  title: string
  fact: string
  src: string
  dev: string
  add: string
}

const EDGES: Edge[] = [
  {
    n: '01',
    title: 'Advise',
    fact: 'Lead client engagements and advise senior stakeholders on business, commercial and marketing strategy. Define the challenge, set direction, make a clear recommendation.',
    src: 'NoA listing · The position',
    dev: '“Walk in with a recommendation, not a report.”',
    add: 'Directed strategy for real estate and financial clients at Renegade.',
  },
  {
    n: '02',
    title: 'Translate',
    fact: 'Use market insight, research and analysis to inform decisions. Work closely with NoA’s data scientists, and challenge their findings instead of producing them.',
    src: 'NoA listing · The position · Your profile',
    dev: '“Make the analysis mean something to the person paying for it.”',
    add: 'Ran about 5,000 controlled AI prompts for Boligsiden, with my team.',
  },
  {
    n: '03',
    title: 'Build',
    fact: 'The unit is newly established. Help define its offering and commercial direction, develop client relationships and bring in new business.',
    src: 'NoA listing · About NoA · The position',
    dev: '“Build the practice while doing the work.”',
    add: 'Built a digital strategy practice from scratch at WeThink Social.',
  },
]

const LINE = 'Business, marketing and data, in one strategist.'

const { isPrintMode } = useNav()
const { $renderContext } = useSlideContext()
const live = computed(() => !isPrintMode.value
  && ['slide', 'presenter'].includes($renderContext?.value ?? 'slide'))
const reduced = typeof window !== 'undefined'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches

const still = !live.value || reduced
const shown = ref(still || onScreen('s2'))
const typed = ref(shown.value ? LINE.length : 0)
const timers: ReturnType<typeof setTimeout>[] = []
function clear() {
  timers.forEach(clearTimeout)
  timers.length = 0
}
function typeIn() {
  for (let i = 0; i <= LINE.length; i++)
    timers.push(setTimeout(() => (typed.value = i), 1250 + i * 34))
}
onSlideEnter(() => {
  clear()
  if (!live.value || reduced || !arrived('s2')) {
    shown.value = true
    typed.value = LINE.length
    return
  }
  shown.value = false
  typed.value = 0
  timers.push(setTimeout(() => (shown.value = true), 60))
  typeIn()
})
onSlideLeave(() => {
  clear()
  departed('s2')
  if (live.value && !reduced) {
    timers.push(setTimeout(() => {
      shown.value = false
      typed.value = 0
    }, 1000))
  }
})
onBeforeUnmount(clear)
</script>

<template>
  <div class="s2a" :class="{ shown }">
    <div class="cards">
      <article v-for="(e, i) in EDGES" :key="e.n" class="card" :style="{ '--i': i }">
        <p class="n">
          {{ e.n }}
        </p>
        <h3>{{ e.title }}</h3>
        <p class="fact">
          {{ e.fact }}
        </p>
        <p class="src">
          {{ e.src }}
        </p>
        <div class="dev">
          <p class="k">
            What I hear
          </p>
          <p class="q">
            {{ e.dev }}
          </p>
        </div>
        <p class="add">
          <span class="tag">my proof</span> {{ e.add }}
        </p>
      </article>
    </div>
    <p class="line">
      <span class="prompt">&gt;</span> {{ LINE.slice(0, typed) }}<i class="cur">_</i>
    </p>
  </div>
</template>

<style scoped>
.s2a {
  position: absolute;
  left: 88px;
  right: 88px;
  top: 218px;
  bottom: 40px;
  display: flex;
  flex-direction: column;
}

.cards {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 18px;
}

.card {
  display: flex;
  flex-direction: column;
  padding: 18px 20px 16px;
  border: 1px solid var(--line);
  border-top: 3px solid var(--lime);
  border-radius: 10px;
  background: var(--panel);
  opacity: 0;
  transform: translateY(26px);
  transition: opacity 0.5s ease, transform 0.7s cubic-bezier(0.22, 1, 0.36, 1);
  transition-delay: calc(var(--i) * 140ms);
}

.shown .card {
  opacity: 1;
  transform: none;
}

.n {
  margin: 0;
  font-family: 'Silkscreen', monospace;
  font-size: 13px;
  color: var(--lime);
}

h3 {
  margin: 4px 0 0;
  font-size: 24px;
  font-weight: 600;
  line-height: 1.15;
  color: var(--text);
}

.fact {
  margin: 12px 0 0;
  font-size: 16px;
  line-height: 1.42;
  color: #d5d8dd;
}

.src {
  margin: 8px 0 0;
  font-family: 'IBM Plex Mono', monospace;
  font-size: 11.5px;
  color: var(--grey);
}

.dev {
  margin-top: 16px;
  padding: 12px 14px;
  border-radius: 6px;
  background: rgba(184, 248, 24, 0.06);
}

.dev .k {
  margin: 0 0 3px;
  font-family: 'IBM Plex Mono', monospace;
  font-size: 10px;
  color: var(--grey);
}

.dev .q {
  margin: 0;
  font-size: 18px;
  font-weight: 500;
  line-height: 1.3;
  color: var(--lime);
}

.add {
  margin: auto 0 0;
  padding-top: 10px;
  font-size: 14px;
  line-height: 1.4;
  color: #c9ccd1;
}

.tag {
  margin-right: 4px;
  padding: 0 5px;
  border: 1px solid rgba(184, 248, 24, 0.5);
  border-radius: 4px;
  font-family: 'IBM Plex Mono', monospace;
  font-size: 10px;
  color: var(--lime);
}

.line {
  margin: 16px 0 0;
  font-family: 'IBM Plex Mono', monospace;
  font-size: 22px;
  font-weight: 500;
  color: var(--text);
  white-space: nowrap;
}

.prompt {
  color: var(--lime);
}

.cur {
  font-style: normal;
  color: var(--lime);
  animation: s2a-blink 1s steps(1) infinite;
}

@keyframes s2a-blink {
  50% {
    opacity: 0;
  }
}

@media print {
  .card {
    opacity: 1;
    transform: none;
    transition: none;
  }
  .cur {
    animation: none;
  }
}
</style>
