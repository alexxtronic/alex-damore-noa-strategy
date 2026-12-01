// Small helpers shared by the pixel slides (S04, S10, S11, S14).

export interface Sprite { w: number, h: number, cells: [number, number][] }

/** Turn rows of '#' and '.' into a list of filled cells. */
export function parseSprite(rows: string[]): Sprite {
  const cells: [number, number][] = []
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] === '#')
        cells.push([x, y])
    }
  })
  return { w: Math.max(...rows.map(r => r.length)), h: rows.length, cells }
}

/** Deterministic random numbers, so every render (and the PDF) looks the same. */
export function seeded(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
