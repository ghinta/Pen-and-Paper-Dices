import { align, hull, rotation, shape, type Transform } from './geometry'
import { die, felt } from './art'
import type { Piece, Roll } from './roll'
import type { SimulationInput, SimulationResult, SimulationFailure } from './physics'

export function icon(canvas: HTMLCanvasElement, n: Piece['n'] | 100, selected: boolean) {
  const c = canvas.getContext('2d')
  if (!c) return
  c.clearRect(0, 0, 120, 120)
  if (n === 100) {
    die(c, { n: 10, face: 10 }, 40, 46, 41, undefined, true, selected)
    die(c, { n: 10, face: 10 }, 79, 75, 41, undefined, true, selected)
  } else die(c, { n, face: n }, 60, n === 4 ? 71 : 60, 56, undefined, true, selected)
}

function prepare(canvas: HTMLCanvasElement, w: number, h: number) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5)
  canvas.width = Math.round(w * dpr)
  canvas.height = Math.round(h * dpr)
  const c = canvas.getContext('2d')
  c?.setTransform(dpr, 0, 0, dpr, 0, 0)
  return c
}

function shadow(c: CanvasRenderingContext2D, x: number, y: number, r: number, height: number) {
  c.save()
  c.translate(x + r * 0.075, y + r * 0.24)
  c.scale(1, 0.76)
  const s = r * (1.34 + 0.3 * height)
  const grad = c.createRadialGradient(0, 0, 0, 0, 0, s)
  grad.addColorStop(0, 'rgba(0,10,7,' + (0.78 - height * 0.56) + ')')
  grad.addColorStop(0.52, 'rgba(0,12,10,' + (0.58 - height * 0.5) + ')')
  grad.addColorStop(1, '#00150f00')
  c.fillStyle = grad
  c.fillRect(-s, -s, 2 * s, 2 * s)
  c.restore()
}

type Scene = SimulationResult & {
  basis: Transform[]
  angles: number[]
  width: number
  height: number
  length: number
}
type Draw = { i: number; x: number; y: number; r: number; h: number; transform?: Transform }

export class Table {
  private width = 0
  private height = 0
  private worker?: Worker
  private pieces: Piece[] = []
  private keep = -1
  private scene?: Scene
  private frame = 0
  private request = 0
  private timer = 0
  private id = 0
  private complete?: () => void
  private observer: ResizeObserver
  private ctx: CanvasRenderingContext2D | null = null

  constructor(
    private canvas: HTMLCanvasElement,
    private mat: HTMLCanvasElement,
  ) {
    this.observer = new ResizeObserver(() => this.resize())
    this.observer.observe(canvas)
    this.resize()
  }
  private resize() {
    this.width = this.canvas.clientWidth
    this.height = this.canvas.clientHeight
    if (!this.width || !this.height) return
    this.ctx = prepare(this.canvas, this.width, this.height)
    const bg = prepare(this.mat, this.width, this.height)
    if (bg) felt(bg, this.width, this.height)
    this.render()
  }
  private grid(): Draw[] {
    const n = this.pieces.length
    let size = 0,
      cols = 1
    const w = this.width * 0.9,
      h = this.height * 0.91
    for (let c = 1; c <= n; c++) {
      const a = Math.min(w / c, h / Math.ceil(n / c))
      if (a > size) {
        cols = c
        size = a
      }
    }
    const rows = Math.ceil(n / cols)
    const r = size * (n === 1 ? 0.4 : 0.435)
    return this.pieces.map((_, i) => {
      const row = Math.floor(i / cols),
        col = i % cols,
        count = Math.min(n - row * cols, cols)
      return {
        i,
        x: this.width / 2 + (col - (count - 1) / 2) * size,
        y: this.height / 2 + (row - (rows - 1) / 2) * size,
        r,
        h: 0,
      }
    })
  }

  // Orthographic projection with a slightly tilted view. Depth changes the
  // contact shadow, apparent size, draw order and vertical position.
  private positions(s: Scene): Draw[] {
    const k = Math.min((this.width - 36) / s.width, (this.height * 0.88) / s.height)
    const radius = s.radius * k
    const stride = this.pieces.length * 7
    return this.pieces
      .map((piece, i) => {
        const idx = this.frame * stride + i * 7
        const turn = rotation(s.frames, idx + 3)
        const a = piece.n === 6 ? 0.35 : piece.n === 4 ? 0.18 : 0.135
        const ca = Math.cos(a),
          sa = Math.sin(a)
        const transform: Transform = (p) => {
          const [x, y, z] = turn(s.basis[i](p))
          return [x, ca * y - sa * z, sa * y + ca * z]
        }
        const h = Math.min(1, Math.max(0, (s.frames[idx + 2] / s.radius - 0.8) / 4))
        const x = this.width * 0.5 + s.frames[idx] * k
        const y = this.height * 0.5 - s.frames[idx + 1] * k
        return { i, x, y, r: radius * (1 + h * 0.17), h, transform }
      })
      .sort((a, b) => a.h - b.h || a.y - b.y)
  }

  private render() {
    const c = this.ctx
    if (!c) return
    c.clearRect(0, 0, this.width, this.height)
    const d = this.scene ? this.positions(this.scene) : this.grid()
    for (const p of d) shadow(c, p.x, p.y, p.r, p.h)
    for (const { i, x, y, r, h, transform } of d) {
      c.save()
      if (!this.complete && this.keep >= 0 && i !== this.keep) c.globalAlpha = 0.52
      die(
        c,
        this.pieces[i],
        x,
        y - Math.min(r * 0.32, 26) * h,
        r,
        transform,
        false,
        false,
        this.scene?.angles[i],
      )
      c.restore()
    }
  }
  show(value: Roll) {
    this.scene = undefined
    this.pieces = value.pieces
    this.keep = value.keep
    this.render()
  }
  private play(message: SimulationResult | SimulationFailure, w: number, h: number) {
    if (!this.complete || message.id !== this.id) return
    if ('error' in message) {
      this.finish(false)
      return
    }
    const stride = this.pieces.length * 7
    const length = message.frames.length / stride
    const basis = this.pieces.map((piece, i) =>
      align(piece, rotation(message.frames, (length - 1) * stride + i * 7 + 3)),
    )
    const angles = this.pieces.map((piece, i) => {
      if (piece.n !== 10) return 0
      const end = rotation(message.frames, (length - 1) * stride + i * 7 + 3)
      const [x, y] = end(basis[i](shape(piece.n)[piece.face - 1].X))
      return -Math.atan2(y, x)
    })
    this.scene = { ...message, basis, angles, width: w, height: h, length }
    const start = performance.now()
    const tick = (now: number) => {
      const frame = Math.floor((now - start) * message.fps)
      if (frame >= length - 1) {
        this.finish(true)
        return
      }
      if (frame !== this.frame) {
        this.frame = Math.max(0, frame)
        this.render()
      }
      this.request = requestAnimationFrame(tick)
    }
    this.frame = -1
    this.request = requestAnimationFrame(tick)
  }
  animate(value: Roll, instant: boolean, done: () => void) {
    this.complete = done
    this.pieces = value.pieces
    this.keep = value.keep
    this.scene = undefined
    this.id++
    if (instant || !this.ctx || !this.width || !this.height) {
      this.finish(false)
      return
    }
    const width = this.width * 0.92,
      height = this.height * 0.87
    this.ctx.clearRect(0, 0, this.width, this.height)
    try {
      if (!this.worker)
        this.worker = new Worker(new URL('./physics.worker.ts', import.meta.url), { type: 'module' })
      this.worker.onmessage = (event) => this.play(event.data, width, height)
      this.worker.onerror = () => this.fallback()
      this.timer = window.setTimeout(() => this.fallback(), 4200)
      const data: SimulationInput = {
        id: this.id,
        width,
        height,
        dice: this.pieces.map((p) => hull(p.n)),
      }
      this.worker.postMessage(data)
    } catch {
      this.fallback()
    }
  }
  private fallback() {
    this.worker?.terminate()
    this.worker = undefined
    this.finish(false)
  }
  finish(animated: boolean) {
    const done = this.complete
    if (!done) return
    this.complete = undefined
    window.clearTimeout(this.timer)
    cancelAnimationFrame(this.request)
    if (!animated) this.scene = undefined
    this.frame = this.scene ? this.scene.length - 1 : 0
    this.canvas.dataset.render = this.scene ? 'physics' : 'instant'
    try {
      this.render()
    } finally {
      done()
    }
  }
  dispose() {
    this.complete = undefined
    this.worker?.terminate()
    this.observer.disconnect()
    window.clearTimeout(this.timer)
    cancelAnimationFrame(this.request)
  }
}
