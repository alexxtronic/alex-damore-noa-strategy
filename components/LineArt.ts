// Shared 3D line-art stage for the deck (isometric line art).
//
// The idea, copied from the slide 7 laptop: a 3D object made of hairlines
// moves on arrival and then *lands* on the slide's real HTML layout, which
// takes over. To make landing exact, world units are slide pixels:
//
//   world x = slideX - 640, world y = 360 - slideY, +z points at the viewer
//
// and the camera is orthographic, looking straight down -z. Content lives in
// `stage.root`; tilt it with `stage.orbit(yaw, pitch, zoom, pivot)` and when
// the orbit returns to (0, 0, 1) every front face sits exactly where its
// slide-pixel coordinates say. Hand off to HTML at that moment.
//
// Lifecycle rules (all enforced here, so slides can't get them wrong):
// - Every stage shares ONE WebGL renderer (one context for the whole deck).
//   Each slide's <canvas> is a plain 2D canvas: a frame is rendered on the
//   shared renderer and copied straight into it. Nothing is ever force-lost
//   or restored, so leaving and coming back always works.
// - Only the live slide or the presenter's current slide draws. Overview
//   thumbnails and next-slide previews never touch WebGL.
// - Frames are drawn only while the arrival timeline or a click tween runs,
//   then one still frame stays on the canvas. No idle loops.
// - A slide's scene (geometry, materials) is freed shortly after leaving it.
// - Print mode draws the final state once. Reduced motion jumps straight to
//   the final state.
import { computed, onBeforeUnmount, onMounted, watch } from 'vue'
import type { Ref } from 'vue'
import { onSlideEnter, onSlideLeave, useNav, useSlideContext } from '@slidev/client'
import * as THREE from 'three'

export const W = 1280
export const H = 720

export const INK = {
  bg: 0x08090A,
  line: 0xC9CCD1, // primary hairline
  soft: 0x6C7078, // secondary hairline
  faint: 0x3A3E45,
  white: 0xFFFFFF,
  lime: 0xB8F818,
}

export const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2)
export const easeOut = (x: number) => 1 - (1 - x) ** 3
/** 0..1 progress of t through [a, b], clamped. */
export const span = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)))
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k

export function toWorld(x: number, y: number, z = 0) {
  return new THREE.Vector3(x - W / 2, H / 2 - y, z)
}

export interface Frame {
  /** Seconds since arrival (or `duration` for stills). */
  t: number
  /** Current Slidev click. */
  clicks: number
  /** Seconds since the click count last changed (Infinity for stills). */
  ct: number
  /** True for print, reduced motion and arriving with clicks already spent. */
  still: boolean
}

export interface Stage {
  THREE: typeof THREE
  scene: THREE.Scene
  /** Everything you add goes here; `orbit` tilts it. */
  root: THREE.Group
  /**
   * Tilt the content: yaw (radians, around vertical), pitch (radians, positive
   * looks down on the tops of things), zoom, about a pivot in slide pixels.
   * orbit(0, 0, 1) is the flat, pixel-exact view.
   */
  orbit: (yaw: number, pitch: number, zoom?: number, pivot?: [number, number]) => void
  /** A hairline-outlined solid. Hidden lines are removed by an opaque fill. */
  outline: (geo: THREE.BufferGeometry, opts?: { line?: number, fill?: number | null, angle?: number, opacity?: number }) => THREE.Group
  /**
   * A box whose front face has its top-left corner at slide (x, y), w x h
   * pixels, extending d pixels away from the viewer. The returned group's
   * origin is the box's bottom-left-front corner, so `scale.y` grows it up
   * from the floor and `scale.x` grows it rightwards.
   */
  box: (o: { x: number, y: number, w: number, h: number, d: number, z?: number, line?: number, fill?: number | null }) => THREE.Group
  /** Plain line through slide-pixel points (z optional). */
  polyline: (pts: [number, number, number?][], color?: number) => THREE.Line
  /** Register anything with dispose() to be freed on unmount. */
  keep: <T extends { dispose: () => void }>(x: T) => T
  /** Slide-pixel position of a world point (for HTML labels that track 3D). */
  project: (v: THREE.Vector3) => { x: number, y: number }
}

export interface LineArtOptions {
  canvas: Ref<HTMLCanvasElement | undefined>
  /** Arrival timeline length in seconds. */
  duration: number
  /** How long a click change animates, in seconds (0 = instant redraw). */
  clickDuration?: number
  /** Build the scene once. */
  build: (s: Stage) => void
  /** Pose everything for a frame. Must be a pure function of the frame. */
  update: (f: Frame, s: Stage) => void
  /** Called when the arrival timeline finishes (or immediately for stills). */
  onSettled?: () => void
  /** Called on arrival, before the first frame. Reset HTML hand-off state here. */
  onArrive?: () => void
}

// The one renderer every stage draws with. Recreated if the browser ever
// drops its context; scenes re-upload to the new one on their next render.
let shared: THREE.WebGLRenderer | null = null
function sharedRenderer(): THREE.WebGLRenderer | null {
  if (shared && shared.getContext().isContextLost()) {
    shared.dispose()
    shared = null
  }
  if (!shared) {
    try {
      shared = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
      shared.setClearColor(0x000000, 0)
    }
    catch (e) {
      console.warn('[LineArt] no WebGL renderer, showing the HTML instead', e)
      shared = null
    }
  }
  return shared
}

export function useLineArt(opts: LineArtOptions) {
  const { isPrintMode } = useNav()
  const { $clicksContext, $renderContext, $scale } = useSlideContext()
  const reduced = typeof window !== 'undefined'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const live = computed(() => ['slide', 'presenter'].includes($renderContext?.value ?? 'slide'))
  /** True when this instance may draw at all. */
  const drawable = computed(() => live.value || isPrintMode.value)
  const clicks = computed(() => Math.max(0, $clicksContext.current || 0))

  let renderer: THREE.WebGLRenderer | undefined
  let stage: Stage | undefined
  let camera: THREE.OrthographicCamera | undefined
  let pivotG: THREE.Group | undefined
  let disposables: { dispose: () => void }[] = []
  let raf = 0
  let t0 = 0
  let clickT0 = -Infinity
  let active = false
  let stillRun = false
  let unmounted = false
  let leaveTimer: ReturnType<typeof setTimeout> | undefined
  let ctx2d: CanvasRenderingContext2D | null = null
  let pr = 1

  function keep<T extends { dispose: () => void }>(x: T) {
    disposables.push(x)
    return x
  }

  function makeStage(): Stage {
    const scene = new THREE.Scene()
    pivotG = new THREE.Group()
    const root = new THREE.Group()
    pivotG.add(root)
    scene.add(pivotG)
    camera = new THREE.OrthographicCamera(-W / 2, W / 2, H / 2, -H / 2, -6000, 6000)
    camera.position.set(0, 0, 3000)
    camera.lookAt(0, 0, 0)

    const fills = new Map<number, THREE.MeshBasicMaterial>()
    const lines = new Map<string, THREE.LineBasicMaterial>()
    const fillMat = (c: number) => {
      if (!fills.has(c)) {
        fills.set(c, keep(new THREE.MeshBasicMaterial({
          color: c,
          polygonOffset: true,
          polygonOffsetFactor: 1,
          polygonOffsetUnits: 1,
        })))
      }
      return fills.get(c)!
    }
    const lineMat = (c: number, opacity = 1) => {
      const k = `${c}:${opacity}`
      if (!lines.has(k))
        lines.set(k, keep(new THREE.LineBasicMaterial({ color: c, transparent: opacity < 1, opacity })))
      return lines.get(k)!
    }

    const s: Stage = {
      THREE,
      scene,
      root,
      keep,
      orbit(yaw, pitch, zoom = 1, pivot = [W / 2, H / 2]) {
        const p = toWorld(pivot[0], pivot[1])
        pivotG!.position.copy(p)
        root.position.copy(p).negate()
        pivotG!.rotation.set(pitch, yaw, 0, 'XYZ')
        pivotG!.scale.setScalar(zoom)
      },
      outline(geo, o = {}) {
        const g = new THREE.Group()
        keep(geo)
        if (o.fill !== null)
          g.add(new THREE.Mesh(geo, fillMat(o.fill ?? INK.bg)))
        const edges = keep(new THREE.EdgesGeometry(geo, o.angle ?? 20))
        g.add(new THREE.LineSegments(edges, lineMat(o.line ?? INK.line, o.opacity ?? 1)))
        return g
      },
      box({ x, y, w, h, d, z = 0, line, fill }) {
        const geo = new THREE.BoxGeometry(w, h, d)
        geo.translate(w / 2, h / 2, -d / 2)
        const g = s.outline(geo, { line, fill })
        g.position.copy(toWorld(x, y + h, z))
        return g
      },
      polyline(pts, color = INK.line) {
        const geo = keep(new THREE.BufferGeometry().setFromPoints(pts.map(([x, y, z]) => toWorld(x, y, z ?? 0))))
        return new THREE.Line(geo, lineMat(color))
      },
      project(v) {
        const p = v.clone()
        root.localToWorld(p)
        p.project(camera!)
        return { x: (p.x + 1) / 2 * W, y: (1 - p.y) / 2 * H }
      },
    }
    s.orbit(0, 0, 1)
    return s
  }

  function ensure() {
    if (renderer || !opts.canvas.value || unmounted)
      return !!renderer
    const r = sharedRenderer()
    ctx2d = ctx2d ?? opts.canvas.value.getContext('2d')
    if (!r || !ctx2d)
      return false
    renderer = r
    resize()
    stage = makeStage()
    opts.build(stage)
    return true
  }

  function resize() {
    const cv = opts.canvas.value
    if (!cv)
      return
    const scale = Math.max($scale?.value || 1, 0.5)
    pr = Math.min((window.devicePixelRatio || 1) * scale, 3)
    const w = Math.round(W * pr)
    const h = Math.round(H * pr)
    if (cv.width !== w || cv.height !== h) {
      cv.width = w
      cv.height = h
    }
  }

  function draw(f: Frame) {
    if (!renderer || !stage || !camera || !ctx2d)
      return
    opts.update(f, stage)
    // The shared renderer may have been sized by another slide.
    renderer.setPixelRatio(pr)
    renderer.setSize(W, H, false)
    renderer.render(stage.scene, camera)
    const cv = ctx2d.canvas
    ctx2d.clearRect(0, 0, cv.width, cv.height)
    ctx2d.drawImage(renderer.domElement, 0, 0, cv.width, cv.height)
  }

  function frame(now: number) {
    raf = 0
    if (!active)
      return
    const t = (now - t0) / 1000
    const ct = (now - clickT0) / 1000
    draw({ t: Math.min(t, opts.duration), clicks: clicks.value, ct, still: false })
    const arriving = t < opts.duration
    if (arriving || ct < (opts.clickDuration ?? 0) + 0.05)
      raf = requestAnimationFrame(frame)
    if (!arriving && settledPending) {
      settledPending = false
      opts.onSettled?.()
    }
  }
  let settledPending = false

  function drawStill() {
    if (!ensure()) {
      // No renderer (no WebGL): the HTML must still show.
      opts.onSettled?.()
      return
    }
    draw({ t: opts.duration, clicks: clicks.value, ct: Infinity, still: true })
    opts.onSettled?.()
  }

  function play() {
    cancelAnimationFrame(raf)
    raf = 0
    clearTimeout(leaveTimer)
    opts.onArrive?.()
    // Reduced motion, or arriving backwards with clicks already spent.
    stillRun = reduced || clicks.value > 0
    if (stillRun) {
      drawStill()
      return
    }
    if (!ensure()) {
      opts.onSettled?.()
      return
    }
    t0 = performance.now()
    clickT0 = -Infinity
    settledPending = true
    draw({ t: 0, clicks: clicks.value, ct: Infinity, still: false })
    raf = requestAnimationFrame(frame)
  }

  function dispose() {
    cancelAnimationFrame(raf)
    raf = 0
    disposables.forEach(d => d.dispose())
    disposables = []
    if (renderer) {
      // The shared renderer stays alive; only this slide's scene is freed.
      renderer = undefined
    }
    stage = undefined
    camera = undefined
    pivotG = undefined
  }

  watch(clicks, () => {
    if (!active || !renderer)
      return
    clickT0 = performance.now()
    if (!raf)
      raf = requestAnimationFrame(frame)
    if (stillRun) {
      // A still arrival still animates later clicks from the settled state.
      stillRun = false
      t0 = performance.now() - opts.duration * 1000
    }
  })

  function onResize() {
    if (!renderer)
      return
    resize()
    if (!raf)
      draw({ t: opts.duration, clicks: clicks.value, ct: Infinity, still: true })
  }

  onMounted(() => {
    window.addEventListener('resize', onResize)
    if (isPrintMode.value)
      drawStill()
  })

  onSlideEnter(() => {
    if (!live.value || isPrintMode.value)
      return
    active = true
    play()
  })

  onSlideLeave(() => {
    if (!live.value || isPrintMode.value)
      return
    active = false
    cancelAnimationFrame(raf)
    raf = 0
    // Keep the last frame while the slide scrolls away, then free the context.
    clearTimeout(leaveTimer)
    leaveTimer = setTimeout(dispose, 1200)
  })

  onBeforeUnmount(() => {
    unmounted = true
    active = false
    clearTimeout(leaveTimer)
    window.removeEventListener('resize', onResize)
    dispose()
  })

  return { live, drawable, reduced, isPrintMode, clicks }
}
