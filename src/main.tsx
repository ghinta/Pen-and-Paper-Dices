import { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Clock3,
  X,
  Plus,
  Minus,
  SlidersHorizontal,
  Check,
  CloudOff,
  RotateCcw,
  Dices,
  ChevronRight,
  CircleCheck,
  Download,
} from 'lucide-react'
import { roll, formula, breakdown, type Roll, type Spec, type Sides, type Mode } from './roll'
import { Table, icon } from './table'
import { registerOffline, type OfflineState } from './offline'
import './styles.css'

const diceTypes: Sides[] = [4, 6, 8, 10, 12, 20, 100]
const modes: Record<Mode, string> = { normal: 'Normal', advantage: 'Vorteil', disadvantage: 'Nachteil' }
const initial: Spec = { dice: [20], modifier: 0, mode: 'normal' }
const statusLabel = {
  installing: 'Offline-Daten laden …',
  ready: 'Offline bereit',
  update: 'Update bereit',
  error: 'Offline-Modus nicht verfügbar',
}
type Entry = { time: number; roll: Roll }

function read(key: string) {
  try {
    return localStorage.getItem('wt-v1-' + key)
  } catch {
    return null
  }
}
function save(key: string, value: string) {
  try {
    localStorage.setItem('wt-v1-' + key, value)
  } catch {
    /* The app also works without storage. */
  }
}
function restore(): Entry[] {
  try {
    const a: Entry[] = JSON.parse(read('history') || '[]')
    return a
      .filter(
        (e) =>
          Number.isFinite(e.time) &&
          Number.isInteger(e.roll.total) &&
          formula(e.roll.spec) &&
          breakdown(e.roll),
      )
      .slice(0, 20)
  } catch {
    return []
  }
}

function DiceButton({
  n,
  selected,
  count,
  onPick,
  disabled,
}: {
  n: Sides
  selected: boolean
  count: number
  onPick: () => void
  disabled: boolean
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => icon(ref.current!, n, selected), [n, selected])
  return (
    <button
      className="die"
      aria-label={'W' + n}
      aria-pressed={selected}
      onClick={onPick}
      disabled={disabled}
    >
      <canvas width="120" height="120" aria-hidden="true" ref={ref} />W{n}
      {count > 0 && <small>{count}</small>}
    </button>
  )
}
function Stepper({
  label,
  value,
  less,
  more,
  low,
  high,
  onReset,
}: {
  label: string
  value: string | number
  less: () => void
  more: () => void
  low: boolean
  high: boolean
  onReset?: () => void
}) {
  return (
    <div className="counter">
      <div className="label">{label}</div>
      <div className="step">
        <button aria-label={label + ' verringern'} onClick={less} disabled={low}>
          <Minus />
        </button>
        {onReset ? (
          <button className="zero" aria-label="Bonus auf null setzen" onClick={onReset}>
            {value}
          </button>
        ) : (
          <output>{value}</output>
        )}
        <button aria-label={label + ' erhöhen'} onClick={more} disabled={high}>
          <Plus />
        </button>
      </div>
    </div>
  )
}
function Toggle({ title, on, toggle }: { title: string; on: boolean; toggle: () => void }) {
  return (
    <button className="toggle" role="switch" aria-checked={on} onClick={toggle}>
      {title}
      <span />
    </button>
  )
}

function App() {
  const [spec, setSpec] = useState(initial)
  const [active, setActive] = useState<Sides>(20)
  const [mixed, setMixed] = useState(false)
  const [history, setHistory] = useState<Entry[]>(restore)
  const [result, setResult] = useState<Roll>()
  const [error, setError] = useState('')
  const [rolling, setRolling] = useState(false)
  const [offline, setOffline] = useState<OfflineState>('installing')
  const [instant, setInstant] = useState(() => read('instant') === 'true')
  const [panel, setPanel] = useState<'history' | 'settings'>('history')
  const table = useRef<Table>()
  const dialog = useRef<HTMLDialogElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const mat = useRef<HTMLCanvasElement>(null)
  const pending = useRef(false)
  const { dice, mode, modifier } = spec
  const count = (n: Sides) => dice.filter((v) => v === n).length
  const haveOne20 = dice.length === 1 && active === 20
  const ready = offline === 'ready' || offline === 'update'
  const expression = useMemo(() => formula(spec), [spec])
  const preview = useMemo(() => roll(spec, (n) => n), [spec])
  const details = result ? breakdown(result) : ''
  const single =
    result && result.values.length === 1 && !result.spec.modifier && result.pieces.length === 1

  useEffect(() => registerOffline(setOffline), [])
  useLayoutEffect(() => {
    const t = new Table(canvas.current!, mat.current!)
    table.current = t
    const onHide = () => {
      if (document.hidden) t.finish(true)
    }
    document.addEventListener('visibilitychange', onHide)
    return () => {
      t.dispose()
      document.removeEventListener('visibilitychange', onHide)
    }
  }, [])
  useLayoutEffect(() => {
    table.current?.show(preview)
  }, [preview])

  function edit(next: Spec) {
    if (pending.current) return
    if (next.dice.length !== 1 || next.dice[0] !== 20) next.mode = 'normal'
    setResult(undefined)
    setError('')
    setSpec(next)
  }
  function pick(n: Sides) {
    if (mixed && count(n)) {
      setActive(n)
      return
    }
    setActive(n)
    edit({ ...spec, dice: mixed ? [...dice, n] : [n] })
  }
  function mix() {
    if (mixed) edit({ ...spec, dice: dice.filter((n) => n === active) })
    setMixed(!mixed)
  }
  function adjust(direction: 1 | -1) {
    const next = [...dice]
    const index = next.lastIndexOf(active)
    if (direction === 1) next.splice(index + 1, 0, active)
    else next.splice(index, 1)
    if (!next.includes(active)) setActive(next[next.length - 1])
    edit({ ...spec, dice: next })
  }
  function reset() {
    setActive(20)
    setMixed(false)
    edit({ ...initial })
  }
  function throwDice() {
    if (pending.current) return
    let current: Roll
    try {
      current = roll(spec)
    } catch {
      setError('Zufallsquelle nicht verfügbar.')
      return
    }
    const updated = [{ roll: current, time: Date.now() }, ...history].slice(0, 20)
    save('history', JSON.stringify(updated))
    pending.current = true
    setError('')
    setRolling(true)
    setResult(undefined)
    table.current!.animate(
      current,
      instant || matchMedia('(prefers-reduced-motion: reduce)').matches,
      () => {
        pending.current = false
        setHistory(updated)
        setRolling(false)
        setResult(current)
      },
    )
  }
  function show(which: 'history' | 'settings') {
    setPanel(which)
    dialog.current?.showModal()
  }
  function reuse(entry: Entry) {
    const next = entry.roll.spec
    setActive(next.dice[0])
    setMixed(new Set(next.dice).size > 1)
    edit({ ...next })
    dialog.current?.close()
  }
  return (
    <main>
      <div className="app">
        <section className="felt" aria-label="Würfeltisch">
          <header>
            <button aria-label="Verlauf öffnen" onClick={() => show('history')} disabled={rolling}>
              <Clock3 />
            </button>
            <h1>Würfeltisch</h1>
            <button aria-label="Einstellungen" onClick={() => show('settings')} disabled={rolling}>
              <SlidersHorizontal />
            </button>
          </header>
          <div className="space">
            <canvas className="mat" aria-hidden="true" ref={mat} />
            <canvas
              aria-label={(result ? 'Wurf ' : rolling ? 'Würfelt ' : 'Vorschau ') + expression}
              ref={canvas}
            />
          </div>
          <div className="result" aria-live="polite" aria-atomic="true">
            {error ? (
              <span>{error}</span>
            ) : result ? (
              <>
                <span className={details.length > 28 ? 'small' : ''}>
                  {single ? 'Ergebnis' : details + ' ='}
                </span>
                <b>{result.total}</b>
              </>
            ) : (
              <span className="caption">{rolling ? 'Würfelt …' : 'Vorschau'}</span>
            )}
          </div>
        </section>
        <div className="controls">
          <fieldset disabled={rolling}>
            <div className="row">
              <h2>Würfel wählen</h2>
              <Toggle title="Mischen" on={mixed} toggle={mix} />
            </div>
            <div className="picker">
              {diceTypes.map((n) => (
                <DiceButton
                  key={n}
                  n={n}
                  selected={active === n}
                  onPick={() => pick(n)}
                  count={mixed ? count(n) : 0}
                  disabled={mixed && dice.length >= 20 && !count(n)}
                />
              ))}
            </div>
            <div className="counters">
              <Stepper
                label={mixed ? 'Anzahl W' + active : 'Anzahl'}
                value={count(active)}
                less={() => adjust(-1)}
                more={() => adjust(1)}
                low={dice.length === 1}
                high={dice.length >= 20}
              />
              <Stepper
                label="Bonus / Malus"
                value={modifier > 0 ? '+' + modifier : modifier}
                less={() => edit({ ...spec, modifier: modifier - 1 })}
                more={() => edit({ ...spec, modifier: modifier + 1 })}
                low={modifier <= -99}
                high={modifier >= 99}
                onReset={() => edit({ ...spec, modifier: 0 })}
              />
            </div>
            {haveOne20 ? (
              <div className="modes" role="group" aria-label="W20-Probe">
                {(Object.keys(modes) as Mode[]).map((k) => (
                  <button key={k} aria-pressed={k === mode} onClick={() => edit({ ...spec, mode: k })}>
                    {modes[k]}
                  </button>
                ))}
              </div>
            ) : (
              <div className="summary">
                <span>{expression}</span>
                <button aria-label="Auswahl zurücksetzen" onClick={reset}>
                  <RotateCcw />
                </button>
              </div>
            )}
            <button className="roll" onClick={throwDice}>
              <Dices />
              <strong>{rolling ? 'Würfelt …' : result ? 'Nochmal' : 'Würfeln'}</strong>
              {expression.length < 21 && <span>{expression}</span>}
            </button>
          </fieldset>
          <footer>
            <button disabled={rolling} onClick={() => show('settings')}>
              {ready ? <CircleCheck /> : offline === 'error' ? <CloudOff /> : <Download />}
              {statusLabel[offline]}
            </button>
            <button disabled={rolling} onClick={() => show('history')}>
              Verlauf <ChevronRight />
            </button>
          </footer>
        </div>
      </div>
      <dialog
        ref={dialog}
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close()
        }}
        aria-label={panel === 'history' ? 'Verlauf' : 'Einstellungen'}
      >
        <div className="sheet">
          <div className="row">
            <h2>{panel === 'history' ? 'Verlauf' : 'Einstellungen'}</h2>
            <button className="close" aria-label="Schließen" onClick={() => dialog.current?.close()}>
              <X />
            </button>
          </div>
          {panel === 'history' ? (
            <>
              {!history.length ? (
                <p>Deine letzten 20 Würfe erscheinen hier.</p>
              ) : (
                <>
                  <p>Antippen, um die Würfel erneut auszuwählen.</p>
                  {history.map((e, i) => (
                    <button className="entry" key={i} onClick={() => reuse(e)}>
                      <time>
                        {new Date(e.time).toLocaleTimeString('de-AT', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </time>
                      <span>
                        {formula(e.roll.spec)}
                        <small>{breakdown(e.roll)}</small>
                      </span>
                      <b>{e.roll.total}</b>
                      <ChevronRight />
                    </button>
                  ))}
                </>
              )}
            </>
          ) : (
            <>
              <Toggle
                title="Sofort würfeln"
                on={instant}
                toggle={() => {
                  save('instant', String(!instant))
                  setInstant(!instant)
                }}
              />
              <p>
                Zeigt den Wurf ohne Animation. Die Systemeinstellung „Bewegung reduzieren“ hat Vorrang.
              </p>
              <h3>Würfel kombinieren</h3>
              <p>
                Aktiviere „Mischen“ und tippe weitere Würfel an. Mit + und − änderst du die Anzahl des
                markierten Typs. Für W100 zeigt Gold die Zehner, Türkis die Einer. 00 und 0 ergeben 100.
              </p>
              <h3>
                {ready && <Check />}
                {statusLabel[offline]}
              </h3>
              <p>
                {offline === 'update'
                  ? 'Schließe alle Fenster der App und öffne sie erneut, um die neue Version zu nutzen.'
                  : offline === 'error'
                    ? 'Öffne die Seite einmal online in Safari. Prüfe, ob Website-Daten gespeichert werden dürfen.'
                    : 'Auf dem iPhone in Safari „Teilen“ und „Zum Home-Bildschirm“ wählen. Öffne das Symbol einmal online und warte auf „Offline bereit“.'}
              </p>
              <p>
                Würfe und Verlauf bleiben auf diesem Gerät. Die App bestimmt jedes Ergebnis per Web
                Crypto vor der 3D-Simulation.
              </p>
            </>
          )}
        </div>
      </dialog>
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
