const SIDES = [4, 6, 8, 10, 12, 20, 100] as const
const RANGE = 2 ** 32

export type Sides = (typeof SIDES)[number]
export type Mode = 'normal' | 'advantage' | 'disadvantage'
export type Spec = { dice: Sides[]; mode: Mode; modifier: number }
export type Piece = { n: Exclude<Sides, 100>; face: number; kind?: 'tens' | 'ones' }
export type Roll = {
  spec: Spec
  values: number[]
  pieces: Piece[]
  subtotal: number
  total: number
  keep: number
}

export function fairDie(n: number): number {
  if (!Number.isInteger(n) || n < 2 || n > RANGE) throw new RangeError('Ungültige Seitenzahl')
  // Only accept complete blocks of n values, so every face is equally likely.
  const limit = RANGE - (RANGE % n)
  const buffer = new Uint32Array(1)
  let x: number
  do {
    x = crypto.getRandomValues(buffer)[0]!
  } while (x >= limit)
  return (x % n) + 1
}

function validate({ dice, mode, modifier }: Spec) {
  if (
    !Array.isArray(dice) ||
    dice.length < 1 ||
    dice.length > 20 ||
    ![...dice].every((n) => SIDES.includes(n))
  )
    throw new RangeError('Wähle 1 bis 20 gültige Würfel.')
  if (!Number.isInteger(modifier) || Math.abs(modifier) > 99)
    throw new RangeError('Der Modifikator muss eine ganze Zahl zwischen −99 und +99 sein.')
  if (
    mode !== 'normal' &&
    (!(mode === 'advantage' || mode === 'disadvantage') || dice.length !== 1 || dice[0] !== 20)
  )
    throw new RangeError('Vorteil und Nachteil gelten nur für einen W20.')
}

export function roll(input: Spec, draw: (sides: number) => number = fairDie): Roll {
  validate(input)
  const spec = { ...input, dice: [...input.dice] }
  const { mode, modifier } = spec
  const pieces: Piece[] = []
  function toss(n: Piece['n'], kind?: Piece['kind']) {
    const face = draw(n)
    if (!Number.isInteger(face) || face < 1 || face > n) throw new RangeError('Ungültiger Würfelwert')
    pieces.push(kind ? { n, face, kind } : { n, face })
    return face
  }

  const dice: Sides[] = mode === 'normal' ? spec.dice : [20, 20]
  const values = dice.map((n) => {
    if (n !== 100) return toss(n)
    const tens = toss(10, 'tens') % 10
    const ones = toss(10, 'ones') % 10
    return tens * 10 + ones || 100
  })
  const subtotal =
    mode === 'advantage'
      ? Math.max(...values)
      : mode === 'disadvantage'
        ? Math.min(...values)
        : values.reduce((a, b) => a + b, 0)
  const keep = mode === 'normal' ? -1 : values.indexOf(subtotal)
  return { spec, values, pieces, subtotal, total: subtotal + modifier, keep }
}

function bonus(n: number) {
  return n === 0 ? '' : (n < 0 ? ' − ' : ' + ') + Math.abs(n)
}

export function formula(spec: Spec): string {
  validate(spec)
  const { dice, mode, modifier } = spec
  if (mode !== 'normal')
    return (mode === 'advantage' ? '2W20 (Vorteil)' : '2W20 (Nachteil)') + bonus(modifier)
  const counts = new Map<Sides, number>()
  for (const n of dice) counts.set(n, (counts.get(n) ?? 0) + 1)
  return [...counts].map(([n, count]) => count + 'W' + n).join(' + ') + bonus(modifier)
}

export function breakdown({ spec, values, pieces, subtotal }: Roll): string {
  const suffix = bonus(spec.modifier)
  const applied = suffix ? ' → ' + subtotal + suffix : ''
  if (spec.mode !== 'normal') return values.join(' oder ') + applied
  if (spec.dice.length === 1 && spec.dice[0] === 100)
    return (pieces[0]!.face % 10) + '0 und ' + (pieces[1]!.face % 10) + applied
  return values.join(' + ') + suffix
}
