import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'

// Calculate the manifest from the final Vite output, including dynamically
// imported modules, the simulation worker, and every public asset.
const root = 'dist'
async function list(dir) {
  const paths = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) paths.push(...(await list(path)))
    else if (entry.isFile()) paths.push(relative(root, path).split(sep).join('/'))
  }
  return paths
}

const version = createHash('sha256').update(worker.toString())
const assets = (await list(root))
  .filter((name) => name !== 'sw.js' && !name.endsWith('.map') && !name.startsWith('.'))
  .sort()
if (!assets.includes('index.html')) throw new Error('Missing built index.html')
for (const name of assets) {
  version.update(name).update(
    createHash('sha256')
      .update(await readFile(join(root, name)))
      .digest(),
  )
}
const digest = version.digest('hex').slice(0, 20)
const source = '(' + worker.toString() + ')(' + JSON.stringify(assets) + ', "' + digest + '")\n'
await writeFile(join(root, 'sw.js'), source)
console.log('Offline cache', digest, '·', assets.length, 'files')

// This function is serialized into sw.js. It runs in a ServiceWorkerGlobalScope.
function worker(files, version) {
  const scope = self.registration.scope
  const prefix = 'wuerfeltisch:' + scope + ':'
  const name = prefix + version
  const index = new URL('index.html', scope).href
  const urls = new Set(files.map((path) => new URL(path, scope).href))

  self.addEventListener('install', (event) => {
    // A failed download aborts the entire install, leaving the active app intact.
    // Wait for existing windows to close before switching their assets.
    const requests = Array.from(urls, (url) => new Request(url, { cache: 'reload' }))
    event.waitUntil(caches.open(name).then((cache) => cache.addAll(requests)))
  })

  self.addEventListener('activate', (event) => {
    event.waitUntil(
      (async () => {
        for (const key of await caches.keys()) {
          if (key.startsWith(prefix) && key !== name) await caches.delete(key)
        }
        await self.clients.claim()
      })(),
    )
  })

  self.addEventListener('fetch', (event) => {
    const request = event.request
    if (request.method !== 'GET') return
    const url = new URL(request.url)
    url.search = ''
    url.hash = ''
    const key = url.href === scope ? index : url.href
    if (!urls.has(key)) return
    event.respondWith(
      (async () => {
        const cache = await caches.open(name)
        return (await cache.match(key)) || fetch(request)
      })(),
    )
  })
}
