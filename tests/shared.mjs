import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import vm from 'node:vm'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const html = read('index.html').replace(/\r\n?/g, '\n')
const sw = read('sw.js')
const gs = read('apps-script/Conexion.gs')

test('La PWA, su política de seguridad, el SW y el código copiable coinciden', () => {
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
  const bundle = read(scriptSrc[1])
  assert.ok(sw.includes('./' + scriptSrc[1]), 'El SW debe precachear el bundle principal')
  assert.ok(
    bundle.includes('function ldSpaces_(req)') &&
      bundle.includes('function comprobarCompartidos()') &&
      bundle.includes('Activar espacios compartidos con Apps Script'),
    'El bundle debe incluir la sincronización de espacios compartidos con Apps Script',
  )
  assert.ok(
    bundle.includes("req.cmd === 'prune'") && gs.includes("req.cmd === 'prune'"),
    'Tanto el bundle como Conexion.gs deben incluir prune',
  )
})

test('apps-script/Conexion.gs sincroniza espacios compartidos y respeta permisos y conflictos', () => {
  const file = {
    id: 'space',
    name: 'Los Dinero · Casa.json',
    appProperties: { losDinero: 'space-v1' },
    mimeType: 'application/json',
    headRevisionId: 'r1',
    size: '300',
    version: '1',
    capabilities: { canEdit: true },
  }
  const state = {
    file,
    writes: 0,
    user: 'me',
    valid: true,
    data: {
      format: 'space-v1',
      parent: null,
      operation: 'first',
      space: { id: 'shared', title: 'Casa', data: { version: 1 } },
    },
  }
  const server = vm.createContext({
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (state.valid && k === 'LD_D_00' ? 'me' : null),
      }),
    },
    Utilities: {
      computeDigest: () => [0],
      DigestAlgorithm: {},
      newBlob: (s) => ({ getBytes: () => Buffer.from(s) }),
    },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    ContentService: { MimeType: {}, createTextOutput: (s) => ({ setMimeType: () => JSON.parse(s) }) },
    ScriptApp: { getOAuthToken: () => 'server-only' },
    UrlFetchApp: {
      fetch(url, opts) {
        assert.equal(opts.headers.Authorization, 'Bearer server-only')
        const u = new URL(url)
        assert.equal(u.origin, 'https://www.googleapis.com')
        let body
        if (u.pathname.endsWith('/about')) body = { user: { permissionId: state.user } }
        else if (u.pathname.endsWith('/files')) body = { files: [file] }
        else if (u.pathname.endsWith('/revisions')) body = { revisions: [{ id: 'r1' }, { id: 'r2' }] }
        else if (u.pathname === '/upload/drive/v3/files/space') {
          assert.equal(opts.method, 'patch')
          assert.equal(opts.headers['If-Match'], 'tag')
          state.writes++
          state.data = JSON.parse(opts.payload)
          file.version = '2'
          file.headRevisionId = 'r2'
          body = file
        } else if (u.pathname === '/drive/v3/files/space')
          body = u.searchParams.has('alt') ? state.data : file
        else throw Error('unexpected path: ' + u.pathname)
        return {
          getContentText: () => JSON.stringify(body),
          getResponseCode: () => 200,
          getHeaders: () => ({ ETag: 'tag' }),
        }
      },
    },
  })
  vm.runInContext(gs, server)
  const call = (payload) =>
    server.ldSync_({
      postData: {
        contents: JSON.stringify({ ...payload, key: 'a'.repeat(64), account: 'me' }),
      },
    })
  // list
  assert.equal(call({ cmd: 'spaces', action: 'list' }).value[0].id, 'space')
  // open
  assert.equal(call({ cmd: 'spaces', action: 'open', id: 'space' }).value.data.operation, 'first')
  // write
  const next = { ...state.data, parent: 'r1', operation: 'next' }
  assert.equal(
    call({ cmd: 'spaces', action: 'write', id: 'space', version: '1', data: next }).value.file.version,
    '2',
  )
  // idempotent retry
  assert.equal(
    call({ cmd: 'spaces', action: 'write', id: 'space', version: '1', data: next }).value.data
      .operation,
    'next',
  )
  // conflict
  assert.equal(
    call({
      cmd: 'spaces',
      action: 'write',
      id: 'space',
      version: '1',
      data: { ...next, operation: 'other' },
    }).status,
    409,
  )
  assert.equal(state.writes, 1)
  // reader cannot write
  file.capabilities.canEdit = false
  assert.equal(
    call({ cmd: 'spaces', action: 'write', id: 'space', version: '2', data: { ...next, parent: 'r2', operation: 'denied' } })
      .status,
    403,
  )
  // revoked device fails
  state.valid = false
  assert.equal(call({ cmd: 'spaces', action: 'list' }).status, 401)
})
