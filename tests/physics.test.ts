import test from 'node:test'
import assert from 'node:assert/strict'
import { Quaternion, Vec3 } from 'cannon-es'
import { simulate } from '../src/physics.ts'
import { align, hull, rotation, shape, sub } from '../src/geometry.ts'

const types = [4, 6, 8, 10, 12, 20] as const

for (const n of types) {
  test('D' + n + ' maps every target to each landing without deforming the hull', () => {
    const faces = shape(n)
    const points = [...new Set(faces.flatMap((f) => f.vs))]
    const direction = n === 4 ? -1 : 1
    assert.equal(faces.length, n)
    // Exercise every possible bottom face, not just the one picked by the throw.
    for (const landing of faces) {
      const [x, y, z] = landing.N
      const upright = new Quaternion().setFromVectors(new Vec3(x, -y, z), new Vec3(0, 0, direction))
      for (const yaw of [0, 1.53, 3.09]) {
        const q = new Quaternion().setFromAxisAngle(new Vec3(0, 0, 1), yaw).mult(upright)
        const final = rotation(Float32Array.from(q.toArray()), 0)
        for (const target of faces) {
          const symmetry = align({ n, face: target.id }, final)
          const ids = points.map((point) => {
            const moved = symmetry(point)
            return points.findIndex((p) => Math.hypot(...sub(moved, p)) < 1e-6)
          })
          assert.ok(!ids.includes(-1), 'all transformed vertices are in the original hull')
          assert.equal(new Set(ids).size, points.length, 'vertex map is a permutation')
          assert.ok(final(symmetry(target.N))[2] * direction > 0.99999)
        }
      }
    }
  })
}

for (const n of [1, 2, 8, 20, 40]) {
  test('physical roll ends flat on the tray without overlapping dice, n=' + n, () => {
    const sides = Array.from({ length: n }, (_, i) =>
      n > 20 ? (10 as const) : types[i % types.length]!,
    )
    const dice = sides.map(hull)
    const width = 339,
      height = 237
    const { frames, fps, radius, id } = simulate({ dice, id: n, width, height })
    assert.equal(id, n)
    assert.equal(frames.length % (7 * n), 0)
    assert.ok(frames.every(Number.isFinite))
    const seconds = (frames.length / (7 * n) - 1) / fps
    assert.ok(seconds > 1 && seconds < 2)
    if (n === 1) assert.ok(radius > 100)
    const offsets = frames.slice(-7 * n)
    for (let i = 0; i < n; i++) {
      const o = 7 * i
      const x = offsets[o]!,
        y = offsets[o + 1]!,
        z = offsets[o + 2]!
      assert.ok(frames[o + 2]! > z + radius, 'starts in the air')
      for (let j = 0; j < o; j += 7) {
        assert.ok(Math.hypot(x - offsets[j]!, y - offsets[j + 1]!) >= 2 * radius - 0.001)
      }
      const q = new Quaternion(...offsets.slice(o + 3, o + 7))
      const type = sides[i]!
      const final = rotation(offsets, o + 3)
      const target = shape(type)[i % type]!
      const symmetry = align({ n: type, face: target.id }, final)
      assert.ok(final(symmetry(target.N))[2] * (type === 4 ? -1 : 1) > 0.99999)
      const heights = dice[i]!.vertices.map((p) => {
        const v = q.vmult(new Vec3(...p))
        assert.ok(Math.abs(x + radius * v.x) <= width / 2 + 0.001)
        assert.ok(Math.abs(y + radius * v.y) <= height / 2 + 0.001)
        return z + radius * v.z
      })
      assert.ok(
        heights.every((h) => h > -0.001),
        'no vertex penetrates the floor',
      )
      assert.ok(heights.filter((h) => Math.abs(h) < 0.001).length >= 3, 'bottom face touches the floor')
    }
  })
}

test('a midair collision transfers momentum before either cube can touch the tray', (t) => {
  // With zero jitter both cubes start without spin and fly towards one another.
  t.mock.method(Math, 'random', () => 0.5)
  const { frames, radius } = simulate({
    id: 1,
    width: 400,
    height: 200,
    dice: [hull(6), hull(6)],
  })
  const before = 10 * 14,
    after = 18 * 14
  for (const i of [0, 7]) {
    assert.ok(frames[after + i + 2]! > radius, 'still airborne')
    assert.equal(Math.abs(frames[before + i + 4]!), 0)
    assert.ok(Math.abs(frames[after + i + 4]!) > 0.01, 'spin from contact')
  }
  const speedBefore = frames[before]! - frames[before - 14]!
  const speedAfter = frames[after]! - frames[after - 14]!
  assert.ok(Math.abs(speedAfter) < Math.abs(speedBefore) / 2)
})

test('invalid inputs do not start a simulation', () => {
  const valid = { id: 1, width: 340, height: 190, dice: [hull(6)] }
  assert.throws(() => simulate({ ...valid, width: 0 }), RangeError)
  assert.throws(() => simulate({ ...valid, height: NaN }), RangeError)
  assert.throws(() => simulate({ ...valid, dice: [] }), RangeError)
  assert.throws(() => simulate({ ...valid, dice: Array(41).fill(hull(6)) }), RangeError)
})
