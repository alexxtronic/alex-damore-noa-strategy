<script setup lang="ts">
// Wheel / trackpad and click-anywhere navigation. Slidev has neither built in.
// A small nudge moves one full slide. After a step we lock for LOCK_MS.
// macOS inertia keeps sending ever-smaller deltas after a flick, so once the
// lock has passed we unlock as soon as the wheel goes quiet for QUIET_MS, or
// as soon as a delta clearly grows again (a fresh flick on top of inertia).
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { useNav } from '@slidev/client'
import { skipAhead } from './composables/entrance'

const nav = useNav()

// Skip strips: a click on the bottom edge jumps to the next slide, past any
// click steps left on this one; the top edge jumps back a slide. Either way
// the slide lands in its finished state (no entrance build, all steps shown
// when going back). Hidden in print, and each strip hides where it can't go.
const live = computed(() => !nav.isPrintMode.value)
const canNext = computed(() => live.value && nav.currentSlideNo.value < nav.total.value)
const canPrev = computed(() => live.value && nav.currentSlideNo.value > 1)
function forward() {
  skipAhead()
  nav.nextSlide()
}
function back() {
  skipAhead()
  nav.prevSlide(true)
}

// Click to advance: a left click anywhere on the slide, between the two skip
// strips, does what the right arrow does (next click step, then next slide).
// Controls keep their own clicks: buttons, links, iframes, and the canvases
// and rows whose handlers stop the click (cube faces).
// A drag or a text selection doesn't count.
const OWN = 'a, button, input, textarea, select, label, summary, iframe, [role="button"], [role="tab"], [contenteditable], [data-click-ignore]'
let downOk = false
let downX = 0
let downY = 0
function onDown(e: PointerEvent) {
  downOk = e.button === 0
  downX = e.clientX
  downY = e.clientY
}
function onClick(e: MouseEvent) {
  if (!downOk || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
    return
  if (nav.isPrintMode.value || Math.hypot(e.clientX - downX, e.clientY - downY) > 6)
    return
  if (window.getSelection()?.toString())
    return
  const t = e.target as HTMLElement | null
  const page = t?.closest?.('.slidev-page')
  if (!page || t!.closest(OWN))
    return
  // The top and bottom 5% belong to the skip strips, even where a strip is hidden.
  const r = page.getBoundingClientRect()
  const y = (e.clientY - r.top) / r.height
  if (y < 0.05 || y > 0.95)
    return
  nav.next()
}

const LOCK_MS = 420
const QUIET_MS = 90
const THRESHOLD = 6
const NEW_FLICK = 1.6 // delta grows by this factor = a new gesture

let locked = false
let lockedAt = 0
let lastEvent = 0
let acc = 0
let lastAbs = 0
let timer: ReturnType<typeof setTimeout> | undefined

function tryUnlock() {
  const now = performance.now()
  const wait = Math.max(LOCK_MS - (now - lockedAt), QUIET_MS - (now - lastEvent))
  if (wait <= 0) {
    locked = false
    acc = 0
  }
  else {
    timer = setTimeout(tryUnlock, wait + 5)
  }
}

function onWheel(e: WheelEvent) {
  if (e.ctrlKey || e.metaKey)
    return // pinch zoom / browser zoom
  if (nav.isPrintMode.value)
    return
  const target = e.target as HTMLElement | null
  // Scrollable areas keep their native scroll: opted-out slide content,
  // the overview/goto dialogs, and the speaker notes in presenter view.
  if (target?.closest?.('[data-wheel-ignore], .slidev-quick-overview, #slidev-goto-dialog, .slidev-note, .grid-section.note'))
    return

  const now = performance.now()
  const dy = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : 0

  const abs = Math.abs(e.deltaMode === 1 ? dy * 16 : dy)
  if (locked) {
    const freshFlick = now - lockedAt > LOCK_MS && abs > 12 && abs > lastAbs * NEW_FLICK
    lastAbs = abs
    lastEvent = now
    if (!freshFlick)
      return
    locked = false
    clearTimeout(timer)
    acc = 0
  }
  lastAbs = abs

  if (now - lastEvent > 200)
    acc = 0
  lastEvent = now
  acc += e.deltaMode === 1 ? dy * 16 : dy

  if (Math.abs(acc) < THRESHOLD)
    return

  const forward = acc > 0
  acc = 0
  locked = true
  lockedAt = now
  clearTimeout(timer)
  timer = setTimeout(tryUnlock, LOCK_MS)

  if (forward)
    nav.next()
  else
    nav.prev()
}

onMounted(() => {
  window.addEventListener('wheel', onWheel, { passive: true })
  window.addEventListener('pointerdown', onDown, true)
  window.addEventListener('click', onClick)
})
onBeforeUnmount(() => {
  window.removeEventListener('wheel', onWheel)
  window.removeEventListener('pointerdown', onDown, true)
  window.removeEventListener('click', onClick)
  clearTimeout(timer)
})
</script>

<template>
  <button v-if="canPrev" class="skip top" title="Previous slide" aria-label="Previous slide" @pointerdown.stop @click.stop="back">
    <span>&lsaquo; previous slide</span>
  </button>
  <button v-if="canNext" class="skip bottom" title="Next slide" aria-label="Next slide" @pointerdown.stop @click.stop="forward">
    <span>next slide &rsaquo;</span>
  </button>
</template>

<style scoped>
.skip {
  position: absolute;
  left: 0;
  right: 0;
  z-index: 60;
  height: 5%;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}
.skip.top {
  top: 0;
}
.skip.bottom {
  bottom: 0;
}
.skip span {
  position: absolute;
  right: 3%;
  font-family: 'IBM Plex Mono', monospace;
  font-size: 11px;
  color: var(--lime, #b8f818);
  opacity: 0;
  transition: opacity 0.2s ease;
}
.skip.top span {
  top: 30%;
}
.skip.bottom span {
  bottom: 30%;
  right: 7%;
}
.skip:hover {
  background: linear-gradient(to var(--dir, bottom), rgba(184, 248, 24, 0.07), transparent);
}
.skip.bottom:hover {
  --dir: top;
}
.skip:hover span {
  opacity: 0.8;
}
.skip:focus {
  outline: none;
}
@media print {
  .skip {
    display: none;
  }
}
</style>
