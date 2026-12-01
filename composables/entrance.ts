// Entrance builds should play when you arrive on a slide, not when the dev
// server redraws the slide you're already on (it does that on file saves,
// which made slide 15 look like it kept reloading). State lives on window so
// it survives the component being remounted.
type Seen = Record<string, 'in' | 'out'>
function seen(): Seen {
  const w = window as unknown as { __entrance?: Seen }
  return (w.__entrance ??= {})
}

/** True if this slide is already on screen (a redraw, not an arrival). */
export function onScreen(key: string) {
  return typeof window !== 'undefined' && seen()[key] === 'in'
}

/** Call on slide enter. True for a real arrival, false for a redraw. */
export function arrived(key: string) {
  if (typeof window === 'undefined')
    return true
  const fresh = seen()[key] !== 'in' && !skipping()
  seen()[key] = 'in'
  return fresh
}

/** Call on slide leave. */
export function departed(key: string) {
  if (typeof window !== 'undefined')
    seen()[key] = 'out'
}

// The skip strips (global-top.vue) jump straight to the next slide. For a
// moment after that, arrivals count as redraws, so the slide lands finished.
export function skipAhead() {
  if (typeof window !== 'undefined')
    (window as unknown as { __skipUntil?: number }).__skipUntil = performance.now() + 1500
}
function skipping() {
  const until = (window as unknown as { __skipUntil?: number }).__skipUntil ?? 0
  return performance.now() < until
}
