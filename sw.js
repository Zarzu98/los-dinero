// The cache is a copy of the static UI only. It never contains financial
// records, authorizations, Drive responses, or resources belonging to other apps.
const base = self.registration.scope
const prefix = 'los-dinero-shell:' + encodeURIComponent(base) + ':'
const build = '87bb17f9dd2adfd1f700'
const current = prefix + build
const main = new URL('./', base).href
const alternate = new URL('index.html', base).href
const staticFiles = new Set(
  ['manifest.webmanifest', ...["./icon-180.png?v=51ba32bb7c2b","./icon-192.png?v=cec30597d55f","./icon-512.png?v=cccdf728ff84","./assets/DataManager-B9zHquPu.js","./assets/DataManager-CVkilDgG.css","./assets/Finder-CphP-z-o.js","./assets/Import-CQ68sWdm.css","./assets/Import-DB09VnzH.js","./assets/Recurring-B90TAxR1.js","./assets/Recurring-pZJOCXRw.css","./assets/Trash-YU-3Aqnn.js","./assets/index-BZY0mD_2.js","./assets/index-Cx4ceMC6.css","./assets/inter-latin-wght-normal-B-_oQOMI.woff2","./assets/manrope-latin-wght-normal-B6Sd7_ZV.woff2"]].map((file) => new URL(file, base).href),
)
const marker = '<meta name="application-name" content="Los Dinero">'

async function load(url) {
  const response = await fetch(url, {
    cache: 'no-store',
    credentials: 'same-origin',
    redirect: 'error',
  })
  if (response.status !== 200 || response.url !== url) throw Error('Recurso no disponible.')
  const pathname = new URL(url).pathname
  const contentType = response.headers.get('Content-Type') || ''
  if (url === main) {
    // Authentication redirects, 404 pages, HTML error screens and other applications
    // must not replace the last working shell.
    if (
      !contentType.startsWith('text/html') ||
      !(await response.clone().text()).includes(marker)
    )
      throw Error('Página no reconocida.')
  } else if (pathname.endsWith('.png')) {
    if (!contentType.startsWith('image/png')) throw Error('Icono no válido.')
  } else if (pathname.endsWith('manifest.webmanifest')) {
    const manifest = await response.clone().json()
    if (manifest.name !== 'Los Dinero' || manifest.scope !== './')
      throw Error('Manifiesto no válido.')
  } else if (pathname.endsWith('.js')) {
    if (!/(javascript|ecmascript)/i.test(contentType)) throw Error('Script no válido.')
  } else if (pathname.endsWith('.css')) {
    if (!contentType.startsWith('text/css')) throw Error('Estilo no válido.')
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

// Serve the cached shell immediately for instant mobile startup, and refresh
// in the background so meta/config updates still propagate cleanly.
async function refreshMain() {
  try {
    const response = await load(main)
    const cache = await caches.open(current)
    await cache.put(main, response.clone())
    return response
  } catch {
    return null
  }
}

async function navigation(event) {
  const saved = await caches.match(main, { cacheName: current })
  if (saved) {
    event.waitUntil(refreshMain())
    return saved
  }
  const fresh = await load(main)
  try {
    const cache = await caches.open(current)
    await cache.put(main, fresh.clone())
  } catch {
    // A storage quota failure must not block opening the online version.
  }
  return fresh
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
    event.respondWith(navigation(event))
  } else if (staticFiles.has(url)) {
    event.respondWith(
      caches.match(url, { cacheName: current }).then((hit) => hit || fetch(request)),
    )
  }
})

