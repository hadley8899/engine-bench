import * as THREE from 'three'
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js'

export function createCutawayRenderer(host: HTMLElement) {
  const compact = host.clientWidth < 550 || navigator.hardwareConcurrency <= 4
  const renderer = new THREE.WebGLRenderer({
    // The cutaways have many small edges. Scale the drawing buffer to the
    // available frame time instead of paying for multisampling on every pixel.
    antialias: false,
    alpha: true,
    powerPreference: 'low-power',
  })
  renderer.setPixelRatio(Math.min(devicePixelRatio, compact ? 1 : 1.35))
  renderer.setClearColor(0x101a20, 0)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  host.appendChild(renderer.domElement)
  return renderer
}

/** Reserve enough room even when the cylinder buttons wrap into two rows. */
export function observeCutawaySize(host: HTMLElement, onResize: (width: number, height: number) => void) {
  const controls = host.querySelector<HTMLElement>('.cutaway-controls')!
  const resize = new ResizeObserver(() => onResize(
    Math.max(1, host.clientWidth),
    Math.max(1, host.clientHeight - controls.offsetHeight),
  ))
  resize.observe(host)
  resize.observe(controls)
  return () => resize.disconnect()
}

/** Fit the projected box corners so a long pipe does not force a sphere-sized
 * margin around the rest of the engine. Direction points toward the camera. */
export function fitCutawayBox(
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls,
  box: THREE.Box3,
  direction: THREE.Vector3,
) {
  const target = box.getCenter(controls.target)
  direction.normalize()
  const right = new THREE.Vector3().crossVectors(camera.up, direction).normalize()
  const up = new THREE.Vector3().crossVectors(direction, right)
  const corner = new THREE.Vector3()
  const tanVertical = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
  const tanHorizontal = tanVertical * camera.aspect
  let distance = camera.near
  for (const x of [box.min.x, box.max.x])
    for (const y of [box.min.y, box.max.y])
      for (const z of [box.min.z, box.max.z]) {
        corner.set(x, y, z).sub(target)
        const lateral = Math.abs(right.dot(corner)) / tanHorizontal
        const vertical = Math.abs(up.dot(corner)) / tanVertical
        distance = Math.max(distance, direction.dot(corner) + 1.14 * Math.max(lateral, vertical))
      }
  const extent = box.getSize(corner).length()
  camera.position.copy(target).addScaledVector(direction, distance)
  camera.far = distance + extent * 3
  camera.updateProjectionMatrix()
  controls.minDistance = extent * 0.13
  controls.maxDistance = distance + extent * 3
  controls.update()
}

/** Suppress local drawing when the canvas becomes unavailable. Three can restore
 * its resources after a transient context loss without resetting the bench. */
export function watchCutawayContext(
  canvas: HTMLCanvasElement,
  setUnavailable: (unavailable: boolean) => void,
) {
  const lost = () => {
    canvas.hidden = true
    setUnavailable(true)
  }
  const restored = () => {
    canvas.hidden = false
    setUnavailable(false)
  }
  canvas.addEventListener('webglcontextlost', lost)
  canvas.addEventListener('webglcontextrestored', restored)
  const ready = window.setTimeout(() => setUnavailable(false), 0)
  return () => {
    window.clearTimeout(ready)
    canvas.removeEventListener('webglcontextlost', lost)
    canvas.removeEventListener('webglcontextrestored', restored)
  }
}

/** Draw when the engine is moving or the scene changes. Budget for 30 FPS:
 * sustained misses drop this renderer’s pixel ratio. */
export function startCutawayLoop<T>(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  controls: OrbitControls,
  readState: () => { sample: number | undefined; options: T; moving: boolean },
  updateScene: (now: number, dt: number) => void,
) {
  let frame = 0
  let previous = performance.now()
  let sample: number | undefined
  let options: T | undefined
  let dirty = true
  let slowFrames = 0
  let drawnFrames = 0
  const reductions = [0.8, 0.6]
  let quality = 0
  let drawing = false
  const change = () => { dirty = true }
  const canvas = renderer.domElement
  controls.addEventListener('change', change)
  canvas.addEventListener('webglcontextrestored', change)
  const resize = new ResizeObserver(change)
  resize.observe(canvas)
  const animate = (now: number) => {
    frame = requestAnimationFrame(animate)
    const elapsed = now - previous
    previous = now
    if (document.hidden || canvas.hidden) {
      slowFrames = drawnFrames = 0
      drawing = false
      return
    }
    controls.update()
    const state = readState()
    if (!dirty && !state.moving && sample === state.sample && options === state.options) {
      slowFrames = drawnFrames = 0
      drawing = false
      return
    }
    // A few fast frames between stalls should not mask sustained misses.
    // Keep a bounded window of drawn frames and lower the buffer size without
    // recompiling materials. A fresh view starts at its default scale.
    if (drawing && quality < reductions.length) {
      drawnFrames++
      if (elapsed > 1000 / 30) slowFrames++
      if (drawnFrames >= 12) {
        if (slowFrames >= 5) {
          renderer.setPixelRatio(Math.min(renderer.getPixelRatio(), reductions[quality++]))
        }
        slowFrames = drawnFrames = 0
      }
    }
    dirty = false
    drawing = true
    sample = state.sample
    options = state.options
    updateScene(now, Math.min(elapsed / 1000, 0.05))
    renderer.render(scene, camera)
  }
  frame = requestAnimationFrame(animate)
  return () => {
    cancelAnimationFrame(frame)
    controls.removeEventListener('change', change)
    canvas.removeEventListener('webglcontextrestored', change)
    resize.disconnect()
  }
}

/** Orbit gestures and multi-touch must not select a part on release. */
export function onCutawayTap(canvas: HTMLCanvasElement, select: (event: PointerEvent) => void) {
  let down: { id: number; x: number; y: number } | undefined
  const start = (event: PointerEvent) => {
    down = event.isPrimary && event.button === 0
      ? { id: event.pointerId, x: event.clientX, y: event.clientY }
      : undefined
  }
  const move = (event: PointerEvent) => {
    if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5) down = undefined
  }
  const end = (event: PointerEvent) => {
    if (down?.id === event.pointerId && Math.hypot(event.clientX - down.x, event.clientY - down.y) <= 5)
      select(event)
    down = undefined
  }
  const cancel = () => { down = undefined }
  canvas.addEventListener('pointerdown', start)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', end)
  canvas.addEventListener('pointercancel', cancel)
  return () => {
    canvas.removeEventListener('pointerdown', start)
    canvas.removeEventListener('pointermove', move)
    canvas.removeEventListener('pointerup', end)
    canvas.removeEventListener('pointercancel', cancel)
  }
}
