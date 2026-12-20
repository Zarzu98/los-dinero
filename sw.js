// The cache is a copy of the static UI only. It never contains financial
// records, authorizations, Drive responses, or resources belonging to other apps.
const base = self.registration.scope
const prefix = 'los-dinero-shell:' + encodeURIComponent(base) + ':'
const build = 'd3e04a7ad8bcc6e86cd0'
const current = prefix + build
const main = new URL('./', base).href
const alternate = new URL('index.html', base).href
const staticFiles = new Set(
  ['manifest.webmanifest', ...["./icon-180.png?v=51ba32bb7c2b","./icon-192.png?v=cec30597d55f","./icon-512.png?v=cccdf728ff84"]].map((file) => new URL(file, base).href),
)
const marker = '<meta name="application-name" content="Los Dinero">'

async function load(url) {
  const response = await fetch(url, {
    cache: 'no-store',
    credentials: 'same-origin',
    redirect: 'error',
  })
  if (response.status !== 200 || response.url !== url) throw Error('Recurso no disponible.')
  if (url === main) {
    // Authentication redirects, 404 pages, HTML error screens and other applications
    // must not replace the last working shell.
    if (
      !response.headers.get('Content-Type')?.startsWith('text/html') ||
      !(await response.clone().text()).includes(marker)
    )
      throw Error('Página no reconocida.')
  } else if (new URL(url).pathname.endsWith('.png')) {
    if (!response.headers.get('Content-Type')?.startsWith('image/png'))
      throw Error('Icono no válido.')
  } else {
    const manifest = await response.clone().json()
    if (manifest.name !== 'Los Dinero' || manifest.scope !== './')
      throw Error('Manifiesto no válido.')
  }
  return response
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(current)
      await Promise.all([main, ...staticFiles].map(async (url) => cache.put(url, await load(url))))
      // A CDN can briefly serve the new worker alongside the previous HTML.
      const page = await cache.match(main)
      if (!(await page.text()).includes('<meta name="los-dinero-build" content="' + build + '">'))
        throw Error('La nueva página todavía no está disponible.')
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('message', (event) => {
  if (event.data === 'los-dinero:build')
    event.source?.postMessage({ type: 'los-dinero:build', build })
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const old = (await caches.keys()).filter((key) => key.startsWith(prefix) && key !== current)
      await Promise.all(old.map((key) => caches.delete(key)))
      await self.clients.claim()
    })(),
  )
})

// Always refresh the HTML when online, even if only the public OAuth client
// ID changed and the service worker itself has identical bytes.
async function navigation() {
  let response
  try {
    response = await load(main)
  } catch (error) {
    const saved = await caches.match(main, { cacheName: current })
    if (saved) return saved
    throw error
  }
  try {
    const cache = await caches.open(current)
    await cache.put(main, response.clone())
  } catch {
    // A storage quota failure must not block opening the online version.
  }
  return response
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (
    request.method !== 'GET' ||
    request.headers.has('Authorization') ||
    request.headers.has('Range')
  )
    return
  const url = request.url
  if (request.mode === 'navigate' && (url === main || url === alternate)) {
    event.respondWith(navigation())
  } else if (staticFiles.has(url)) {
    event.respondWith(
      caches.match(url, { cacheName: current }).then((hit) => hit || fetch(request)),
    )
  }
})
