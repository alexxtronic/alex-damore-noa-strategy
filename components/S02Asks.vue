<script setup lang="ts">
// Three jobs in one role, as a pixel shooter. Each creature carries one job
// from the listing. Shoot it and the slot builds what NoA asks for
// (paraphrased) and where I've done it (from my CV).
// Source: noastrategy.teamtailor.com/jobs/8293521, read 1 Dec 2026.
// Each hit is one Slidev click, so arrows and the wheel fire for you.
import PixelShooter from './PixelShooter.vue'
import type { ShooterTarget } from './PixelShooter.vue'

const JOBS = [
  {
    n: '01',
    title: 'Advise',
    ask: 'Advise senior stakeholders on business, commercial and marketing strategy.',
    proof: 'I directed strategy for real estate and financial clients at Renegade.',
    more: 'My dashboards informed C-level decisions for the Empire State Building.',
  },
  {
    n: '02',
    title: 'Translate',
    ask: 'Turn research and analysis into a clear recommendation, working with NoA’s data scientists.',
    proof: 'My team and I ran about 5,000 controlled AI prompts for Boligsiden.',
    more: 'I delivered their AI integration strategy, including GEO and AEO.',
  },
  {
    n: '03',
    title: 'Build',
    ask: 'Help define a newly established unit’s offering, and bring in new business.',
    proof: 'I built a digital strategy practice from scratch at WeThink Social.',
    more: 'As a part-time consultant, around value propositions and audience segments.',
  },
]

// Three lanes across the slide, 352px wide with 24px gaps.
const TARGETS: ShooterTarget[] = JOBS.map((j, i) => ({
  x: 88 + i * 376,
  y: 246,
  w: 352,
  h: 340,
  label: j.title,
}))
</script>

<template>
  <PixelShooter
    :targets="TARGETS" channel="noa-s02" :cell="10"
    gun="bottom" :gun-y="612"
    :hint="{ y: 680, text: 'Aim and click to fire, or just scroll' }"
    :score="{ x: 88, y: 680, label: 'Proof' }"
  >
    <template #reveal="{ i }">
      <div class="job">
        <p class="n">
          {{ JOBS[i].n }} <span>{{ JOBS[i].title }}</span>
        </p>
        <p class="k">
          NoA asks
        </p>
        <p class="ask">
          {{ JOBS[i].ask }}
        </p>
        <p class="k mine">
          My proof
        </p>
        <p class="proof">
          {{ JOBS[i].proof }}
        </p>
        <p class="more">
          {{ JOBS[i].more }}
        </p>
        <p class="src">
          NoA listing · CV
        </p>
      </div>
    </template>
  </PixelShooter>
</template>

<style scoped>
.job {
  height: 100%;
  display: flex;
  flex-direction: column;
  padding-top: 16px;
  border-top: 4px solid var(--lime);
}

.job p {
  margin: 0;
}

.n {
  font-family: 'Silkscreen', monospace;
  font-size: 14px;
  letter-spacing: 0.04em;
  color: var(--lime);
}

.n span {
  margin-left: 6px;
  color: var(--text);
}

.k {
  margin-top: 14px !important;
  font-family: 'IBM Plex Mono', monospace;
  font-size: 10.5px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--grey);
}

.k.mine {
  margin-top: 16px !important;
  color: var(--lime);
}

.ask {
  margin-top: 4px !important;
  min-height: 3.9em;
  font-size: 15.5px;
  font-weight: 300;
  line-height: 1.38;
  color: #b4b8bf;
}

.proof {
  margin-top: 4px !important;
  font-size: 22px;
  font-weight: 600;
  line-height: 1.22;
  letter-spacing: -0.01em;
  color: var(--text);
}

.more {
  margin-top: 10px !important;
  font-size: 15.5px;
  line-height: 1.4;
  color: #d5d8dd;
}

.src {
  margin-top: auto !important;
  font-family: 'IBM Plex Mono', monospace;
  font-size: 10.5px;
  color: rgba(138, 143, 152, 0.85);
}
</style>
