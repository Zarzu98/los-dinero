import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const html = read('index.html').replace(/\r\n?/g, '\n')
const sw = read('sw.js')

test('La PWA, su política de seguridad y el Service Worker coinciden', () => {
  const inlineScripts = [...html.matchAll(/<script\b(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/gi)]
  assert.ok(inlineScripts.length > 0, 'Falta el script inline de registro del SW')
  for (const [, js] of inlineScripts) {
    assert.ok(
      html.includes('sha256-' + createHash('sha256').update(js).digest('base64')),
      'Falta hash SHA-256 en la CSP',
    )
  }
  const build = sw.match(/const build = '([a-f0-9]+)'/)[1]
  assert.ok(html.includes('name="los-dinero-build" content="' + build + '"'))
  const scriptSrc = html.match(/<script\b[^>]*src="\.\/(assets\/index-[^"]+\.js)"/)
  assert.ok(scriptSrc, 'Falta el bundle principal index-*.js en assets/')
  assert.ok(sw.includes('./' + scriptSrc[1]), 'El SW debe precachear el bundle principal')
  assert.ok(
    html.includes('https://los-dinero-auth.charlestonvalde98.workers.dev'),
    'La CSP debe permitir el Worker de autenticación',
  )
  assert.ok(!html.includes('script.google.com'), 'No deben quedar referencias a Apps Script en la CSP')
})
