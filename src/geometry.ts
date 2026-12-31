import type { DieGeometry } from './physics'
import type { Piece } from './roll'
export type Vec = number[]
export type Transform = (v: Vec) => Vec
export type Face = { id: number; X: Vec; Y: Vec; N: Vec; vs: Vec[]; center: Vec; rad: number }
export const tau = Math.PI * 2,
  sin = Math.sin,
  cos = Math.cos
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const sub = (a: Vec, b: Vec) => a.map((v, i) => v - b[i]),
  scale = (a: Vec, k: number) => a.map((v) => v * k),
  unit = (a: Vec) => scale(a, 1 / Math.hypot(...a))
export const cross = ([x, y, z]: Vec, [i, j, k]: Vec) => [y * k - z * j, z * i - x * k, x * j - y * i]
const avg = (a: Vec[]) => a.reduce((s, p) => s.map((v, i) => v + p[i] / a.length), [0, 0, 0])
const models = new Map<number, Face[]>()
export function shape(n: number): Face[] {
  if (models.has(n)) return models.get(n)!
  const phi = (1 + Math.sqrt(5)) / 2,
    sign = [1, -1],
    pts: Vec[] = []
  if (n === 4 || n === 6 || n === 12)
    for (const x of sign)
      for (const y of sign)
        for (const z of sign) {
          if (n !== 4 || x * y * z === 1) pts.push([x, y, z])
        }
  if (n === 8) for (const x of sign) pts.push([x, 0, 0], [0, x, 0], [0, 0, x])
  if (n === 20 || n === 12)
    for (const x of sign)
      for (const y of sign) {
        let a = n === 12 ? x / phi : x,
          b = y * phi
        pts.push([0, a, b], [b, 0, a], [a, b, 0])
      }
  if (n === 10) {
    const H = 1.13,
      h = (H * (1 - cos(tau / 10))) / (1 + cos(tau / 10))
    pts.push([0, 0, H], [0, 0, -H])
    for (let i = 0; i < 10; i++) pts.push([cos((i * tau) / 10), sin((i * tau) / 10), i % 2 ? -h : h])
  }
  // Supporting planes of the convex hull. Order coplanar vertices about their center.
  const m = Math.max(...pts.map((v) => Math.hypot(...v))),
    v = pts.map((p) => scale(p, 1 / m)),
    faces: Face[] = [],
    used = new Set()
  for (let i = 0; i < v.length; i++)
    for (let j = i + 1; j < v.length; j++)
      for (let k = j + 1; k < v.length; k++) {
        let normal = unit(cross(sub(v[j], v[i]), sub(v[k], v[i])))
        if (dot(normal, v[i]) < 0) normal = scale(normal, -1)
        let d = v.map((p) => dot(p, normal) - dot(v[i], normal))
        if (d.some((a) => a > 1e-5)) continue
        const ids = v.map((_, a) => a).filter((a) => Math.abs(d[a]) < 1e-5)
        if (ids.length < 3 || used.has(ids.join())) continue
        used.add(ids.join())
        const vs = ids.map((a) => v[a]),
          center = avg(vs)
        const start = n === 10 ? vs.find((p) => Math.abs(p[2]) > 0.94)! : vs[0]
        let Y = unit(sub(center, start)),
          X = cross(Y, normal)
        if (n === 6) {
          Y = unit(sub(Y, X))
          X = cross(Y, normal)
        }
        const angle = (p: Vec) => Math.atan2(dot(sub(p, center), Y), dot(sub(p, center), X))
        vs.sort((a, b) => angle(a) - angle(b))
        let rad = 2
        vs.forEach((p, a) => {
          const u = unit(sub(vs[(a + 1) % vs.length], p))
          rad = Math.min(rad, Math.hypot(...cross(sub(p, center), u)))
        })
        faces.push({ id: 0, vs, center, X, Y, N: normal, rad })
      }
  let value = 1
  for (const f of faces) {
    if (f.id) continue
    f.id = value++
    if (n !== 4) faces.find((g) => dot(f.N, g.N) < -0.99999)!.id = n + 1 - f.id
  }
  const ordered = faces.sort((a, b) => a.id - b.id)
  models.set(n, ordered)
  return ordered
}
export function pose(f: Face, a: number, b: number, c: number): Transform {
  const ca = cos(a),
    sa = sin(a),
    cb = cos(b),
    sb = sin(b),
    cc = cos(c),
    sc = sin(c)
  return (p) => {
    let x = dot(f.X, p),
      y = dot(f.Y, p),
      z = dot(f.N, p)
    let v = y * ca - z * sa,
      w = y * sa + z * ca,
      u = x * cb + w * sb
    return [u * cc - v * sc, u * sc + v * cc, w * cb - x * sb]
  }
}

// The screen has y pointing down. Reflect the mesh and restore outward winding
// for Cannon's right-handed coordinate system so the two shapes coincide.
export function hull(n: number): DieGeometry {
  const model = shape(n)
  const vs = [...new Set(model.flatMap((f) => f.vs))]
  return {
    vertices: vs.map(([x, y, z]) => [x, -y, z]),
    faces: model.map((f) => f.vs.map((p) => vs.indexOf(p)).reverse()),
  }
}

export function rotation(data: Float32Array, offset: number): Transform {
  const x = -data[offset],
    y = data[offset + 1],
    z = -data[offset + 2],
    w = data[offset + 3]
  const i = [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)]
  const j = [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)]
  const k = [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]
  return (v) => [dot(i, v), dot(j, v), dot(k, v)]
}

// Pick one symmetry of this die BEFORE playback, never swap labels mid-flight.
// A tetrahedron reads the apex opposite the bottom face. On a d10 the long
// point of each kite must stay aligned, on regular faces we can rotate to make
// the number easier to read without changing the physical hull.
export function align(piece: Piece, final: Transform): Transform {
  const faces = shape(piece.n)
  const z = (f: Face) => final(f.N)[2] * (piece.n === 4 ? -1 : 1)
  const b = faces.reduce((best, f) => (z(best) > z(f) ? best : f))
  const a = faces[piece.face - 1]
  const variants = piece.n === 10 ? 1 : a.vs.length
  let x = b.X,
    y = b.Y,
    best = -Infinity
  for (let i = 0; i < variants; i++) {
    const angle = (i * tau) / variants,
      c = cos(angle),
      s = sin(angle)
    const u = b.X.map((v, k) => c * v + s * b.Y[k]),
      v = cross(b.N, u)
    const score = final(u)[0]
    if (score > best) {
      best = score
      x = u
      y = v
    }
  }
  return (p) => {
    const dx = dot(a.X, p),
      dy = dot(a.Y, p),
      dz = dot(a.N, p)
    return x.map((v, k) => v * dx + y[k] * dy + b.N[k] * dz)
  }
}
