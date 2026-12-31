import assert from 'node:assert/strict'
import { test } from 'node:test'
import { breakdown, fairDie, formula, roll, type Mode, type Sides, type Spec } from '../src/roll'

const spec = (dice: Sides[], modifier = 0, mode: Mode = 'normal'): Spec => ({ dice, modifier, mode })
const draws =
  (...faces: number[]) =>
  () =>
    faces.shift()!

test('rejection sampling discards the incomplete final block of 32-bit values', (t) => {
  for (const n of [4, 6, 8, 10, 12, 20, 100, 2 ** 32]) {
    const range = 2 ** 32
    const limit = range - (range % n)
    const sequence = limit === range ? [0, limit - 1] : [limit, range - 1, 0, limit - 1]
    const rng = t.mock.method(crypto, 'getRandomValues', (buf: Uint32Array) => {
      assert.ok(sequence.length)
      buf[0] = sequence.shift()!
      return buf
    })
    assert.equal(fairDie(n), 1)
    assert.equal(fairDie(n), n)
    assert.equal(sequence.length, 0)
    rng.mock.restore()
  }
})

test('all 100 percentile pairs are unique and only 00 and 0 give 100', () => {
  const sums = new Set<number>()
  for (let a = 0; a < 10; a++)
    for (let b = 0; b < 10; b++) {
      const r = roll(spec([100]), draws(a || 10, b || 10))
      assert.equal(r.total, Number(String(a) + b) || 100)
      assert.equal(breakdown(r), a + '0 und ' + b)
      assert.deepEqual(r.pieces, [
        { n: 10, face: a || 10, kind: 'tens' },
        { n: 10, face: b || 10, kind: 'ones' },
      ])
      sums.add(r.total)
    }
  assert.equal(sums.size, 100)
  assert.equal(roll(spec([10]), () => 10).total, 10)
})

test('all 36 pairs of W6 give the triangular sum distribution', () => {
  const counts = Array(13).fill(0)
  for (let a = 1; a <= 6; a++)
    for (let b = 1; b <= 6; b++) counts[roll(spec([6, 6]), draws(a, b)).total]++
  assert.deepEqual(counts.slice(2), [1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1])
})

test('all 400 W20 pairs in normal, advantage and disadvantage modes', () => {
  for (let a = 1; a <= 20; a++)
    for (let b = 1; b <= 20; b++) {
      const high = roll(spec([20], 3, 'advantage'), draws(a, b))
      const low = roll(spec([20], -1, 'disadvantage'), draws(a, b))
      const both = roll(spec([20, 20], 4), draws(a, b))
      assert.equal(high.keep, a >= b ? 0 : 1)
      assert.equal(high.total, Math.max(a, b) + 3)
      assert.equal(low.keep, a <= b ? 0 : 1)
      assert.equal(low.total, Math.min(a, b) - 1)
      assert.equal(both.keep, -1)
      assert.equal(both.total, a + b + 4)
    }
})

test('rolls retain the original choices and show the applied modifier once', () => {
  const input = spec([6, 6, 8], 3)
  const r = roll(input, draws(1, 3, 7))
  input.dice.pop()
  input.modifier = 0
  assert.equal(formula(r.spec), '2W6 + 1W8 + 3')
  assert.equal(breakdown(r), '1 + 3 + 7 + 3')
  assert.equal(r.total, 14)
  assert.equal(breakdown(roll(spec([20], 3, 'advantage'), draws(17, 8))), '17 oder 8 → 17 + 3')
  assert.equal(breakdown(roll(spec([100], -2), draws(10, 10))), '00 und 0 → 100 − 2')
  const mixed = roll(spec([4, 6, 8, 10, 12, 20, 100, 100]), (n) => n)
  assert.deepEqual(mixed.values, [4, 6, 8, 10, 12, 20, 100, 100])
  const max = roll(spec(Array(20).fill(100), 99), (n) => n)
  assert.equal(max.pieces.length, 40)
  assert.equal(max.total, 2099)
})

test('invalid inputs never trigger a random draw', () => {
  for (const input of [
    spec([]),
    spec(Array(21).fill(6)),
    spec([6], 100),
    spec([6], -100),
    spec([6], 1.1),
    spec([0 as Sides]),
    spec([20, 20], 0, 'advantage'),
    spec([6], 0, 'disadvantage'),
    spec([20], 0, 'bad' as Mode),
  ]) {
    assert.throws(() => roll(input, () => assert.fail('unexpected draw')), RangeError)
    assert.throws(() => formula(input), RangeError)
  }
  for (const n of [0, 1, 2.5, 2 ** 32 + 1, NaN]) assert.throws(() => fairDie(n), RangeError)
  for (const value of [0, 7, 4.5, NaN]) assert.throws(() => roll(spec([6]), () => value), RangeError)
})
