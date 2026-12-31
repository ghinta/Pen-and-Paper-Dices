import {
  tau,
  cos,
  sin,
  pose,
  shape,
  dot,
  cross,
  sub,
  scale,
  unit,
  type Vec,
  type Transform,
} from './geometry'
import type { Piece } from './roll'
type Ctx = CanvasRenderingContext2D
function polygon(ctx: Ctx, points: Vec[]) {
  ctx.beginPath()
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  ctx.closePath()
}
export function die(
  ctx: Ctx,
  d: Piece,
  x: number,
  y: number,
  r: number,
  transform?: Transform,
  mini = false,
  bright = false,
  topAngle = 0,
) {
  const { n, face, kind } = d,
    model = shape(n),
    f = model[face - 1],
    s = 0.46
  const tilt = n === 6 ? 0.35 : n === 8 ? 0.21 : n === 4 ? Math.PI - 0.17 : 0.1
  const T =
    transform ??
    pose(
      f,
      tilt,
      n === 6 ? -0.39 : n === 4 ? -0.05 : n === 8 ? -0.22 : 0.035,
      (n === 6 ? -0.16 : n === 4 ? Math.PI : 0) + (s - 0.5) * 0.24,
    )
  const gold = kind === 'tens' || bright,
    hue = gold ? 37 : kind === 'ones' ? 181 : 168
  ctx.save()
  ctx.translate(x, y)
  ctx.lineJoin = 'round'
  const visible = model
    .map((g) => ({ g, norm: T(g.N) }))
    .filter((a) => a.norm[2] > 0.0001)
    .sort((a, b) => a.norm[2] - b.norm[2])
  const ps = (p: Vec) => scale(T(p), r)
  for (const { g, norm } of visible) {
    const nz = norm[2],
      points = g.vs.map(ps),
      p = ps(g.center),
      k = dot(norm, [-0.42, -0.57, 0.7])
    let light = mini ? (gold ? 45 : 24) + k * 18 : (gold ? 25 : 13) + Math.max(-0.32, k) * 19
    const color = (l: number, dh = 0) =>
      'hsl(' + (hue + dh) + ' ' + (gold ? 65 : 55) + '% ' + Math.max(4, l) + '%)'
    const length = g.rad * r * 1.6
    const gradient = ctx.createLinearGradient(
      p[0] - length * 0.58,
      p[1] - length,
      p[0] + length * 0.52,
      p[1] + length,
    )
    gradient.addColorStop(0, color(light + 14, -7))
    gradient.addColorStop(0.52, color(light))
    gradient.addColorStop(1, color(light - 10, 13))
    polygon(ctx, points)
    ctx.fillStyle = gradient
    ctx.fill()
    ctx.strokeStyle = mini ? (gold ? '#ffe5a0' : '#b0c9bb') : '#0b211fe8'
    ctx.lineWidth = mini ? 0.85 : Math.max(0.7, r * 0.044)
    ctx.stroke()
    if (!mini) {
      const border = ctx.createLinearGradient(p[0], p[1] - length, p[0], p[1] + length)
      border.addColorStop(0, '#fff0bb')
      border.addColorStop(0.45, '#ebc780')
      border.addColorStop(1, '#886035')
      ctx.lineWidth = Math.max(0.6, r * 0.017)
      ctx.strokeStyle = border
      ctx.stroke()
      if (r > 43) {
        polygon(
          ctx,
          points.map((q) => q.map((v, i) => v * 0.9 + p[i] * 0.1)),
        )
        ctx.strokeStyle = '#ffecb259'
        ctx.lineWidth = 0.6
        ctx.stroke()
      }
    }
    if (mini || nz < 0.14 || r < 13) continue
    if (n === 4) {
      for (const pt of g.vs) {
        const h = model.find((z) => !z.vs.includes(pt))!,
          axis = unit(sub(g.center, pt))
        const ix = T(cross(axis, g.N)),
          iy = T(axis),
          loc = ps(pt.map((b, k) => b * 0.52 + g.center[k] * 0.48))
        ctx.save()
        ctx.transform(ix[0], ix[1], iy[0], iy[1], loc[0], loc[1])
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.font = 'bold ' + r * 0.38 + 'px Georgia, serif'
        ctx.fillStyle = h === f ? '#fff5cf' : '#f1dab0'
        ctx.fillText(String(h.id), 0, 0)
        ctx.restore()
      }
      continue
    }
    let label =
      kind === 'tens' ? String(g.id % 10) + '0' : kind === 'ones' ? String(g.id % 10) : String(g.id)
    const X = T(g.X),
      Y = T(g.Y)
    ctx.save()
    polygon(ctx, points)
    ctx.clip()
    ctx.transform(X[0], X[1], Y[0], Y[1], p[0], p[1])
    // For the kite-shaped percentile dice, place the numeral once in the
    // tangent plane so it will be upright when the die has come to rest.
    if (g === f && topAngle) ctx.rotate(topAngle)
    const size = g.rad * r * (label.length === 2 ? 1.32 : 1.6)
    ctx.font = 'bold ' + size + 'px Georgia, "Times New Roman", serif'
    ctx.textBaseline = 'alphabetic'
    ctx.textAlign = 'center'
    const met = ctx.measureText(label),
      offset =
        (met.actualBoundingBoxAscent - met.actualBoundingBoxDescent) * 0.5 +
        (n === 10 ? 0.07 : n === 20 || n === 8 ? 0.04 : 0) * size
    ctx.fillStyle = gold ? '#341b0b' : '#001613'
    ctx.fillText(label, 0, offset + Math.max(1, size * 0.04))
    ctx.fillStyle = gold ? '#fff5d5' : g === f ? '#fff1c6' : '#f1dab0db'
    ctx.fillText(label, 0, offset)
    if (label === '6' || label === '9') {
      ctx.fillRect(-size * 0.18, offset + size * 0.095, size * 0.36, Math.max(1, size * 0.038))
    }
    ctx.restore()
  }
  ctx.restore()
}

export function felt(ctx: Ctx, W: number, H: number) {
  const cx = W / 2,
    cy = H / 2,
    R = Math.min(W * 0.365, H * 0.37)
  ctx.clearRect(0, 0, W, H)
  ctx.save()
  ctx.translate(cx, cy)
  let z = 31231
  const rand = () => (z = (z * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < Math.min((W * H) / 5, 40000); i++) {
    ctx.fillStyle = i % 2 ? '#ffffff0d' : '#0014141f'
    ctx.fillRect((rand() - 0.5) * W, (rand() - 0.5) * H, 0.85, 0.85)
  }
  function line(pts: Vec[], alpha = 0.3, thick = 0.8) {
    ctx.strokeStyle = 'rgba(233,202,134,' + alpha + ')'
    ctx.lineWidth = thick
    ctx.beginPath()
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    ctx.stroke()
  }
  const pt = (a: number, r: number) => [cos(a) * r, sin(a) * r]
  function ring(r: number, alpha: number) {
    ctx.strokeStyle = 'rgba(233,202,134,' + alpha + ')'
    ctx.lineWidth = 0.7
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, tau)
    ctx.stroke()
  }
  ring(R, 0.28)
  ring(R * 0.95, 0.19)
  ring(R * 0.81, 0.25)
  for (let i = 0; i < 96; i++) {
    const a = (tau * i) / 96
    line([pt(a, R * 0.95), pt(a, R * (i % 4 ? 0.92 : 0.865))], i % 4 ? 0.25 : 0.52)
  }
  for (let i = 0; i < 3; i++) {
    let p = Array.from({ length: 5 }, (_, k) => pt((i * tau) / 12 + (k * tau) / 4, R * 0.91))
    line(p, 0.19)
  }
  function star(x: number, y: number, r: number, alpha: number) {
    const pts = Array.from({ length: 8 }, (_, j) => {
      let [a, b] = pt((j * tau) / 8, j % 2 ? r * 0.24 : r)
      return [x + a, y + b * 1.16]
    })
    polygon(ctx, pts)
    ctx.fillStyle = 'rgba(255,221,149,' + alpha + ')'
    ctx.fill()
  }
  for (let j = 0; j < 2; j++) {
    let s = j ? 1 : -1
    line(
      [
        [s * R, 0],
        [s * (W / 2 - 24), 0],
      ],
      0.43,
    )
    for (let i = 0; i < 2; i++) {
      let h = i ? -1 : 1
      line(
        [
          [s * R * 0.94, 0],
          [s * (R + 16), h * 9],
          [s * (R + 32), 0],
        ],
        0.49,
      )
      line(
        [
          [s * (W / 2 - 33), h * (H / 2 - 9)],
          [s * (W / 2 - 9), h * (H / 2 - 33)],
        ],
        0.54,
      )
      star(s * R * 0.77, h * R * 0.64, 3, 0.6)
    }
    star(s * (R + 16), 0, 5, 0.9)
    star(s * (W / 2 - 22), 0, 3.8, 0.7)
    for (let l = 0; l < 21; l++) {
      let x = R + rand() * (W / 2 - R - 18),
        y = R * (rand() - 0.5) * 1.6
      if (Math.abs(y) > 12) star(s * x, y, l % 7 === 0 ? 2.9 : 1.1, 0.2 + rand() * 0.45)
    }
  }
  ctx.restore()
}
