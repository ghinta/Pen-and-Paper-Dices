import { Body, ConvexPolyhedron, Plane, Quaternion, Vec3, World } from 'cannon-es'

export interface DieGeometry {
  vertices: number[][]
  faces: number[][]
}

export interface SimulationInput {
  id: number
  width: number
  height: number
  dice: DieGeometry[]
}

export interface SimulationResult {
  id: number
  radius: number
  fps: number
  /** Frames in time order. Each die takes seven floats (x, y, z, qx, qy, qz, qw). */
  frames: Float32Array
}

export interface SimulationFailure {
  id: number
  error: string
}

const down = new Vec3(0, 0, -1)
const up = new Vec3(0, 0, 1)
const fps = 60
const tossLength = 84
const settleLength = 14

// Keep the physics in radius units. Only the outgoing coordinates are in CSS pixels.
function layout(width: number, height: number, n: number) {
  let cols = 1
  let size = 0
  for (let c = 1; c <= n; c++) {
    const s = Math.min(width / c, height / Math.ceil(n / c))
    if (s > size) {
      size = s
      cols = c
    }
  }
  const radius = size * (n <= 2 ? 0.45 : n <= 8 ? 0.43 : 0.4)
  const w = width / radius
  const h = height / radius
  const rows = Math.ceil(n / cols)
  const slots: Vec3[] = []
  for (let row = 0; row < rows; row++) {
    const inRow = Math.ceil((n - slots.length) / (rows - row))
    for (let col = 0; col < inRow; col++) {
      slots.push(new Vec3(w * ((col + 0.5) / inRow - 0.5), h * (0.5 - (row + 0.5) / rows), 0))
    }
  }
  return { radius, w, h, slots }
}

function createWorld(w: number, h: number) {
  const world = new World({ gravity: new Vec3(0, 0, -46), allowSleep: true })
  Object.assign(world.defaultContactMaterial, {
    friction: 0.42,
    restitution: 0.32,
    contactEquationStiffness: 1e7,
    contactEquationRelaxation: 3,
  })
  function plane(x: number, y: number, normal: Vec3) {
    const body = new Body({ shape: new Plane(), position: new Vec3(x, y, 0) })
    body.quaternion.setFromVectors(up, normal)
    world.addBody(body)
  }
  plane(0, 0, up)
  plane(-w / 2, 0, new Vec3(1, 0, 0))
  plane(w / 2, 0, new Vec3(-1, 0, 0))
  plane(0, -h / 2, new Vec3(0, 1, 0))
  plane(0, h / 2, new Vec3(0, -1, 0))
  return world
}

// Randomness here only varies the choreography. Game outcomes never depend on the simulation.
function toss(world: World, geometry: DieGeometry, slot: Vec3, index: number, crowded: boolean) {
  const hull = new ConvexPolyhedron({
    vertices: geometry.vertices.map(([x, y, z]) => new Vec3(x, y, z)),
    faces: geometry.faces.map((f) => f.slice()),
  })
  const { x, y } = slot
  const jitter = () => Math.random() * 2 - 1
  const pull = crowded ? 0.65 : 2.2
  const body = new Body({
    mass: 1,
    shape: hull,
    position: new Vec3(x, y, 3.2 + (index % 3) * 0.86 + Math.random()),
    velocity: new Vec3(-pull * x + 5.2 * jitter(), -pull * y + 4.5 * jitter(), -1.5),
    angularVelocity: new Vec3(15 * jitter(), 15 * jitter(), 13 * jitter()),
    linearDamping: 0.41,
    angularDamping: 0.51,
    sleepSpeedLimit: crowded ? 0.28 : 0.15,
    sleepTimeLimit: 0.12,
  })
  body.quaternion.setFromEuler(jitter() * Math.PI, jitter() * Math.PI, jitter() * Math.PI)
  world.addBody(body)
  return { body, hull }
}

type Die = ReturnType<typeof toss>

// A tilted or wedged die settles on the nearest bottom face. Using the bottom
// face rather than the top also handles a tetrahedron, which rests on a face
// and is read at the opposite vertex.
function restPose({ body, hull }: Die, w: number, h: number) {
  const q = body.quaternion
  const normals = hull.faceNormals.map((n) => q.vmult(n))
  const bottom = normals.reduce((a, b) => (a.z < b.z ? a : b))
  const orientation = new Quaternion().setFromVectors(bottom, down).mult(q)
  orientation.normalize()
  const position = body.position.clone()
  const vertices = hull.vertices.map((p) => orientation.vmult(p))
  position.z = Math.max(...vertices.map((v) => -v.z))
  // Avoid pushing a solitary die off the wall after it has already stopped.
  // Its actual footprint can be quite a bit smaller than its bounding sphere.
  for (const axis of ['x', 'y'] as const) {
    const half = (axis === 'x' ? w : h) / 2
    const limits = vertices.map((v) => v[axis])
    position[axis] = Math.min(
      half - Math.max(...limits),
      Math.max(-half - Math.min(...limits), position[axis]),
    )
  }
  return { position, orientation }
}

// Preserve the landing positions where possible. If a throw ends with dice
// stacked on one another, separate their projected bounding circles.
function spread(points: Vec3[], slots: Vec3[], w: number, h: number) {
  if (
    points.every((p, i) => points.every((q, j) => i === j || Math.hypot(p.x - q.x, p.y - q.y) >= 2.01))
  )
    return
  function clamp(p: Vec3) {
    p.x = Math.min(w / 2 - 1, Math.max(1 - w / 2, p.x))
    p.y = Math.min(h / 2 - 1, Math.max(1 - h / 2, p.y))
  }
  points.forEach(clamp)
  for (let step = 0; step < 100; step++) {
    let clear = true
    for (let i = 0; i < points.length; i++) {
      const p = points[i]!
      for (let j = 0; j < i; j++) {
        const other = points[j]!
        const dx = p.x - other.x
        const dy = p.y - other.y
        const length = Math.hypot(dx, dy)
        if (length >= 2.01) continue
        clear = false
        const push = (2.03 - length) / 2
        const a = length ? dx / length : 1
        const b = length ? dy / length : 0
        p.x += push * a
        p.y += push * b
        other.x -= push * a
        other.y -= push * b
        clamp(p)
        clamp(other)
      }
    }
    if (clear) return
  }
  // In a packed tray, match dice to slots by row, preserving left-to-right order.
  const sorted = points.slice().sort((a, b) => b.y - a.y)
  for (let start = 0; start < slots.length;) {
    let end = start + 1
    while (end < slots.length && slots[end]!.y === slots[start]!.y) end++
    sorted
      .slice(start, end)
      .sort((a, b) => a.x - b.x)
      .forEach((p, index) => {
        p.x = slots[start + index]!.x
        p.y = slots[start + index]!.y
      })
    start = end
  }
}

export function simulate({ id, width, height, dice }: SimulationInput): SimulationResult {
  if (!Number.isFinite(width + height) || width <= 0 || height <= 0 || !dice.length || dice.length > 40)
    throw new RangeError('Ungültiger Würfeltisch')
  const { radius, w, h, slots } = layout(width, height, dice.length)
  const world = createWorld(w, h)
  const crowded = dice.length > 8
  const actors = dice.map((g, i) => toss(world, g, slots[i]!, i, crowded))
  const frames = new Float32Array((tossLength + settleLength + 1) * actors.length * 7)
  let cursor = 0
  function save(p: Vec3, q: Quaternion) {
    frames[cursor++] = p.x * radius
    frames[cursor++] = p.y * radius
    frames[cursor++] = p.z * radius
    frames[cursor++] = q.x
    frames[cursor++] = q.y
    frames[cursor++] = q.z
    frames[cursor++] = q.w
  }
  const substeps = crowded ? 1 : 2
  for (let frame = 0; frame <= tossLength; frame++) {
    if (frame) for (let i = 0; i < substeps; i++) world.step(1 / (fps * substeps))
    for (const { body } of actors) save(body.position, body.quaternion)
    if (frame > 55 && actors.every(({ body }) => body.sleepState === Body.SLEEPING)) break
  }
  const poses = actors.map((actor) => restPose(actor, w, h))
  spread(
    poses.map((p) => p.position),
    slots,
    w,
    h,
  )
  const p = new Vec3(),
    q = new Quaternion()
  for (let frame = 1; frame <= settleLength; frame++) {
    const u = frame / settleLength
    const t = u * u * (3 - 2 * u)
    actors.forEach(({ body }, i) => {
      const target = poses[i]!
      body.position.lerp(target.position, t, p)
      body.quaternion.slerp(target.orientation, t, q)
      q.normalize()
      save(p, q)
    })
  }
  const data = frames.subarray(0, cursor)
  if (!data.every(Number.isFinite)) throw new Error('Ungültige Würfelbewegung')
  return { id, radius, frames: data, fps }
}
