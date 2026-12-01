<script setup lang="ts">
// Persistent Three.js cube cluster.
// Everything is driven by one scalar, `progress`:
//   0 = assembled cluster (slide 1), 1 = fully burst (slide 2 onward).
// The slide number only sets the target; the render loop tweens toward it,
// so prev reassembles and interrupted navigation never gets stuck.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useNav } from '@slidev/client'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

const { currentSlideNo, isPrintMode, isPresenter } = useNav()

// In the normal play view the canvas covers the whole window (teleported to
// <body>), so bursting cubes are not cut off at the letterbox edge when the
// screen is not 16:9. Presenter and print views keep it inside the slide box.
const fullBleed = computed(() => !isPresenter.value && !isPrintMode.value)

const canvas = ref<HTMLCanvasElement>()
const faded = ref(currentSlideNo.value !== 1)

const BURST_SECONDS = 1.05
const reduced = typeof window !== 'undefined'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches

const state = {
  progress: 1, // start burst: on slide 1 the cubes fly in and settle
  target: currentSlideNo.value === 1 ? 0 : 1,
  mounts: 0,
  frames: 0,
  spinRate: 0.11, // radians per second
  minX: 0, // leftmost cube edge in slide px (debug)
}

if (typeof window !== 'undefined') {
  ;(window as any).__cubes = state
  // First paint on slide 1: let the headline wait for the cubes (see styles).
  if (currentSlideNo.value === 1 && !reduced && !isPrintMode.value) {
    document.documentElement.classList.add('intro')
    setTimeout(() => document.documentElement.classList.remove('intro'), 3200)
  }
}

if (reduced || isPrintMode.value)
  state.progress = state.target

watch(currentSlideNo, (no) => {
  state.target = no === 1 ? 0 : 1
  faded.value = no !== 1
  if (reduced)
    state.progress = state.target // CSS opacity does the fade instead
  wake()
})

// Small seeded PRNG so the cluster looks the same on every load.
function mulberry32(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)
const clamp01 = (t: number) => Math.min(1, Math.max(0, t))

interface Cube {
  mesh: THREE.Mesh
  home: THREE.Vector3
  dir: THREE.Vector3
  dist: number
  delay: number
  spinAxis: THREE.Vector3
  spin: number
  baseQuat: THREE.Quaternion
}

let raf = 0
let running = false
let wake = () => {}
let dispose = () => {}

onMounted(() => {
  state.mounts++
  const el = canvas.value!
  const renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true, alpha: true })
  renderer.setClearColor(0x000000, 0)
  renderer.toneMapping = THREE.NoToneMapping // keep the lime saturated

  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environment = envTex
  scene.environmentIntensity = 0.3

  const camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.1, 100)
  camera.position.set(0, 0, 15)

  const key = new THREE.DirectionalLight(0xf2ffc0, 1.5)
  key.position.set(4, 6, 8)
  const fill = new THREE.DirectionalLight(0x2bff5a, 0.5)
  fill.position.set(-6, -3, 4)
  scene.add(key, fill, new THREE.AmbientLight(0x1b3a10, 0.4))

  // Glossy lime with a fresnel rim, so rounded edges read brighter
  // without paying for transmission.
  function makeMaterial(color: number, emissive: number) {
    const m = new THREE.MeshPhysicalMaterial({
      color,
      emissive,
      emissiveIntensity: 0.5,
      roughness: 0.3,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.18,
    })
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vLocalPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocalPos = position;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vLocalPos;')
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
        // Bright bevels: on an edge, two of the three local axes sit near the
        // surface, so the middle component of abs(position) is close to 0.5.
        vec3 ap = abs(vLocalPos);
        float mid = ap.x + ap.y + ap.z - max(ap.x, max(ap.y, ap.z)) - min(ap.x, min(ap.y, ap.z));
        float edge = smoothstep(0.37, 0.46, mid);
        float rim = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 3.0);
        totalEmissiveRadiance += vec3(0.78, 1.0, 0.05) * (edge * 0.55 + rim * 0.8);`,
        )
    }
    return m
  }
  const materials = [
    makeMaterial(0x9FDB0A, 0x3a5c00),
    makeMaterial(0x6FCB08, 0x245a00),
    makeMaterial(0x35B506, 0x0f5200),
    makeMaterial(0x1E9E05, 0x084a00),
  ]

  const geometry = new RoundedBoxGeometry(1, 1, 1, 5, 0.14)
  const cluster = new THREE.Group()
  const pivot = new THREE.Group() // slide placement + parallax
  pivot.add(cluster)
  scene.add(pivot)

  const rand = mulberry32(20261123)
  const N = 4
  const STEP = 1.2
  const cubes: Cube[] = []
  for (let x = 0; x < N; x++) {
    for (let y = 0; y < N; y++) {
      for (let z = 0; z < N; z++) {
        if (rand() < 0.3)
          continue // gaps, like the reference
        const home = new THREE.Vector3(
          (x - (N - 1) / 2) * STEP + (rand() - 0.5) * 0.3,
          (y - (N - 1) / 2) * STEP + (rand() - 0.5) * 0.3,
          (z - (N - 1) / 2) * STEP + (rand() - 0.5) * 0.3,
        )
        // Lighter lime toward the bottom, deeper green toward the top.
        const tone = clamp01(y / (N - 1) + (rand() - 0.5) * 0.5)
        const mesh = new THREE.Mesh(geometry, materials[Math.min(3, Math.floor(tone * 4))])
        const s = 0.92 + rand() * 0.16
        mesh.userData.size = s
        mesh.rotation.set((rand() - 0.5) * 0.12, (rand() - 0.5) * 0.12, (rand() - 0.5) * 0.12)
        const dir = home.clone().add(new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(1.4))
        if (dir.lengthSq() < 0.01)
          dir.set(rand() - 0.5, rand() - 0.5, 1)
        dir.normalize()
        cubes.push({
          mesh,
          home,
          dir,
          dist: 9 + rand() * 9,
          delay: (home.length() / 3.2) * 0.12 + rand() * 0.16,
          spinAxis: new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize(),
          spin: (rand() < 0.5 ? -1 : 1) * (2.5 + rand() * 4),
          baseQuat: mesh.quaternion.clone(),
        })
        cluster.add(mesh)
      }
    }
  }
  ;(state as any).count = cubes.length

  const HOME_X = 4.9
  cluster.scale.setScalar(0.76)
  cluster.rotation.set(0.42, -0.62, 0.08)

  // Renderer size follows the on-screen size of the (CSS-scaled) slide box.
  let lastSig = ''
  function fit() {
    const r = el.getBoundingClientRect()
    const w = Math.max(1, Math.round(r.width))
    const h = Math.max(1, Math.round(r.height))
    // The camera always frames the 16:9 slide box; when the canvas is larger
    // than the box (full bleed) the view simply extends past it.
    const box = document.getElementById('slide-content')?.getBoundingClientRect()
    const b = fullBleed.value && box && box.width > 0
      ? { x: box.left - r.left, y: box.top - r.top, w: box.width, h: box.height }
      : { x: 0, y: 0, w, h }
    const sig = `${w}|${h}|${b.x}|${b.y}|${b.w}|${b.h}`
    if (sig === lastSig)
      return
    lastSig = sig
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(w, h, false)
    camera.aspect = b.w / b.h
    camera.setViewOffset(b.w, b.h, -b.x, -b.y, w, h)
    camera.updateProjectionMatrix()
  }

  const mouse = { x: 0, y: 0, sx: 0, sy: 0 }
  function onMove(e: PointerEvent) {
    mouse.x = (e.clientX / window.innerWidth) * 2 - 1
    mouse.y = (e.clientY / window.innerHeight) * 2 - 1
  }
  window.addEventListener('pointermove', onMove, { passive: true })
  window.addEventListener('resize', wakeSoon)

  const q = new THREE.Quaternion()
  let last = performance.now()
  let spinT = 0

  function apply() {
    const p = state.progress
    const span = 0.62 // each cube's own flight takes this share of the timeline
    for (const c of cubes) {
      const local = clamp01((p - c.delay * (1 - span) / 0.4) / span)
      const e = easeInOut(local)
      c.mesh.position.copy(c.home).addScaledVector(c.dir, c.dist * e)
      q.setFromAxisAngle(c.spinAxis, c.spin * e)
      c.mesh.quaternion.copy(c.baseQuat).premultiply(q)
      const s = c.mesh.userData.size * (1 - clamp01((local - 0.35) / 0.65) ** 2)
      c.mesh.scale.setScalar(Math.max(s, 0.0001))
      c.mesh.visible = s > 0.002
    }
    // The whole cluster drifts up as it bursts, the way a page scrolls away.
    pivot.position.set(HOME_X + mouse.sx * 0.18, easeInOut(p) * 2.4 - mouse.sy * 0.14, 0)
    pivot.rotation.set(mouse.sy * 0.1, mouse.sx * 0.16, 0)
    cluster.rotation.y = -0.62 + spinT
    cluster.rotation.x = 0.42 + Math.sin(spinT * 0.7) * 0.08
  }

  // Dev-only: leftmost point of the assembled cluster, in 1280px slide units.
  const v = new THREE.Vector3()
  function leftEdge() {
    let min = Infinity
    for (const c of cubes) {
      for (let i = 0; i < 8; i++) {
        v.set(i & 1 ? 0.5 : -0.5, i & 2 ? 0.5 : -0.5, i & 4 ? 0.5 : -0.5)
        c.mesh.localToWorld(v)
        const z = camera.position.z - v.z
        const halfW = Math.tan(THREE.MathUtils.degToRad(16)) * z * (16 / 9)
        min = Math.min(min, (v.x / halfW * 0.5 + 0.5) * 1280)
      }
    }
    return min
  }

  function frame() {
    raf = 0
    const now = performance.now()
    const dt = Math.min((now - last) / 1000, 0.1)
    last = now
    fit()

    const diff = state.target - state.progress
    if (Math.abs(diff) > 0.0001)
      state.progress += Math.sign(diff) * Math.min(Math.abs(diff), dt / BURST_SECONDS)
    else
      state.progress = state.target

    if (!reduced)
      spinT += dt * state.spinRate
    mouse.sx += (mouse.x - mouse.sx) * Math.min(1, dt * 3)
    mouse.sy += (mouse.y - mouse.sy) * Math.min(1, dt * 3)

    apply()
    renderer.render(scene, camera)
    state.frames++
    if (import.meta.env.DEV)
      state.minX = leftEdge()

    // Nothing to draw once fully burst: stop the loop until we come back.
    if (state.progress >= 1 && state.target >= 1) {
      running = false
      return
    }
    raf = requestAnimationFrame(frame)
  }

  wake = () => {
    if (running)
      return
    running = true
    last = performance.now()
    raf = requestAnimationFrame(frame)
  }
  function wakeSoon() {
    lastSig = ''
    wake()
  }

  wake()

  dispose = () => {
    cancelAnimationFrame(raf)
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('resize', wakeSoon)
    geometry.dispose()
    materials.forEach(m => m.dispose())
    envTex.dispose()
    pmrem.dispose()
    renderer.dispose()
  }
})

onBeforeUnmount(() => dispose())
</script>

<template>
  <Teleport to="body" :disabled="!fullBleed">
    <canvas
      ref="canvas"
      class="cube-field"
      :class="{ 'is-reduced': reduced, 'is-faded': faded, 'is-full': fullBleed, 'is-print': isPrintMode }"
      aria-hidden="true"
    />
  </Teleport>
</template>

<style scoped>
.cube-field {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  pointer-events: none;
}

/* Full bleed: fixed behind the app, above the page background. */
.cube-field.is-full {
  position: fixed;
  z-index: -1;
}

/* Print and PDF export: WebGL does not survive page.pdf(), so slide 1
   shows a still image instead (see slides.md) and the canvas is hidden. */
.cube-field.is-print {
  display: none;
}

/* Reduced motion: no flight, just a fade. */
.cube-field.is-reduced {
  transition: opacity 0.4s ease;
}

.cube-field.is-reduced.is-faded {
  opacity: 0;
}
</style>
