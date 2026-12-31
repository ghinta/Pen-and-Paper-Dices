import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'

const scope = 'https://ghinta.github.io/Pen-and-Paper-Dices/'
const script = fileURLToPath(new URL('../scripts/build-sw.mjs', import.meta.url))

async function project(t) {
  const dir = await mkdtemp(join(tmpdir(), 'dice-pwa-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const dist = join(dir, 'dist')
  await cp(new URL('../public/', import.meta.url), dist, { recursive: true })
  await mkdir(join(dist, 'assets'))
  await writeFile(join(dist, 'index.html'), 'offline home')
  await writeFile(join(dist, 'assets/main.js'), 'dice')
  async function build(physics) {
    await writeFile(join(dist, 'assets/physics-worker.js'), physics)
    execFileSync(process.execPath, [script], { cwd: dir })
    return readFile(join(dist, 'sw.js'), 'utf8')
  }
  return { dist, build }
}

// Only cache.addAll has network access. Any fetch that misses the cache fails.
function load(code, dist, store, missing = '') {
  const events = {}
  let claimed = false
  const self = {
    registration: { scope },
    clients: {
      claim() {
        claimed = true
      },
    },
    addEventListener(type, cb) {
      events[type] = cb
    },
  }
  const caches = {
    async keys() {
      return [...store.keys()]
    },
    async delete(key) {
      store.delete(key)
    },
    async open(key) {
      if (!store.has(key)) store.set(key, new Map())
      const items = store.get(key)
      return {
        async match(url) {
          return items.get(url)
        },
        async addAll(requests) {
          const pending = new Map()
          for (const request of requests) {
            assert.equal(request.cache, 'reload')
            assert.ok(request.url.startsWith(scope))
            const path = request.url.slice(scope.length)
            if (path === missing) throw new Error('incomplete deployment')
            pending.set(request.url, await readFile(join(dist, path)))
          }
          for (const [url, bytes] of pending) items.set(url, bytes)
        },
      }
    },
  }
  runInNewContext(code, {
    self,
    caches,
    Request,
    URL,
    fetch: () => {
      throw new Error('offline')
    },
  })
  return {
    install() {
      return new Promise((resolve) => events.install({ waitUntil: resolve }))
    },
    async activate() {
      await new Promise((resolve) => events.activate({ waitUntil: resolve }))
      assert.ok(claimed)
    },
    async get(path, method = 'GET') {
      let response
      const request = new Request(new URL(path, scope), { method })
      events.fetch({
        request,
        respondWith(promise) {
          response = promise
        },
      })
      return (await response)?.toString()
    },
  }
}

test('Pages app starts offline with manifest, icons, UI and simulation worker', async (t) => {
  const { build, dist } = await project(t)
  const code = await build('roll')
  assert.equal(await build('roll'), code)
  const app = load(code, dist, new Map())
  await app.install()
  await app.activate()
  assert.equal(await app.get('./'), 'offline home')
  assert.equal(await app.get('index.html?from=home'), 'offline home')
  assert.equal(await app.get('assets/main.js'), 'dice')
  assert.equal(await app.get('assets/physics-worker.js'), 'roll')
  const manifest = JSON.parse(await app.get('manifest.webmanifest'))
  assert.equal(new URL(manifest.start_url, scope).href, scope)
  assert.equal(new URL(manifest.scope, scope).href, scope)
  for (const icon of manifest.icons) assert.ok(await app.get(icon.src))
  assert.ok(await app.get('apple-touch-icon.png'))
  assert.equal(await app.get('https://elsewhere.test/'), undefined)
  assert.equal(await app.get('/another-app/index.html'), undefined)
  assert.equal(await app.get('index.html', 'POST'), undefined)
})

test('Upgrades retain old version until activation and leave other apps alone', async (t) => {
  const { build, dist } = await project(t)
  const other = 'wuerfeltisch:https://ghinta.github.io/elsewhere/:1'
  const store = new Map([[other, new Map()]])
  const first = load(await build('v1'), dist, store)
  await first.install()
  await first.activate()
  const code = await build('v2')
  const invalid = load(code, dist, store, 'assets/physics-worker.js')
  await assert.rejects(invalid.install(), /incomplete deployment/)
  assert.equal(await first.get('assets/physics-worker.js'), 'v1')
  const next = load(code, dist, store)
  await next.install()
  assert.equal(await first.get('assets/physics-worker.js'), 'v1')
  await next.activate()
  assert.equal(await next.get('assets/physics-worker.js'), 'v2')
  assert.equal(store.size, 2)
  assert.ok(store.has(other))
})
