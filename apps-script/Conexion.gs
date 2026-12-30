// Los Dinero. Archivo nuevo en el proyecto de Atajos. No modifica la clave CLAVE.
// En la primera línea DENTRO de doPost(e) añade lo siguiente
// if (e.parameter.ldsync === '1') return ldSync_(e);

function vincularDispositivo() {
  const who = ldAccount_()
  if (!who || !ldFiles_().some(f => ldPattern_().test(f.name))) {
    throw Error('No encuentro Los Dinero. Revisa la cuenta y el proyecto de Google Cloud.')
  }
  const code = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '')
  ldLocked_(() => PropertiesService.getScriptProperties().setProperties({
    LD_VINCULAR: code, LD_HASTA: String(Date.now() + 15 * 60000), LD_USUARIO: who
  }))
  console.log('Copia LD_VINCULAR desde Propiedades del script. Caduca en 15 minutos y solo sirve para un dispositivo.')
}

// Órbita uses independent, single-use pairing codes and device keys.
function vincularOrbita() {
  const who = ldAccount_()
  if (!who || !ldFiles_(true).length) throw Error('Guarda primero una copia de Órbita en Drive.')
  const code = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '')
  ldLocked_(() => PropertiesService.getScriptProperties().setProperties({
    LD_ORBITA: code, LD_ORBITA_HASTA: String(Date.now() + 15 * 60000), LD_ORBITA_USUARIO: who
  }))
  console.log('Copia LD_ORBITA en Órbita. El código caduca en 15 minutos.')
}
function desvincularDispositivos() {
  ldLocked_(() => {
    const props = PropertiesService.getScriptProperties()
    props.getKeys().filter(k => k.startsWith('LD_')).forEach(k => props.deleteProperty(k))
  })
}
function ldLocked_(fn) {
  const lock = LockService.getScriptLock()
  if (!lock.tryLock(10000)) throw Error('busy')
  try { return fn() } finally { lock.releaseLock() }
}
function ldPattern_() {
  return /^brisa-([0-9]{13}[a-f0-9]{16})(?:-([0-9]{13}[a-f0-9]{16}))?(?:-([0-9]{13}[a-f0-9]{16}))?\.json$/
}
function ldHash_(data) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, data)
    .map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('')
}
function ldFetch_(path, options) {
  // The Apps Script access token is only used on Google's servers.
  const response = UrlFetchApp.fetch('https://www.googleapis.com' + path, {
    ...(options || {}), headers: { ...options?.headers, Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    followRedirects:false, muteHttpExceptions:true, escaping:false
  })
  const status = response.getResponseCode()
  if (status !== 200 && status !== 201 && status !== 204) throw { status: status === 401 ? 403 : status }
  return response
}
function ldAccount_() {
  return JSON.parse(ldFetch_('/drive/v3/about?fields=user(permissionId)').getContentText()).user.permissionId
}
function ldFiles_(orbita) {
  const files = [], seen = new Set()
  let cursor = ''
  do {
    const page = JSON.parse(ldFetch_('/drive/v3/files?spaces=appDataFolder&pageSize=1000&fields=nextPageToken,incompleteSearch,files(id,name,size)' +
      (cursor ? '&pageToken=' + encodeURIComponent(cursor) : '')).getContentText())
    if (page.incompleteSearch || !Array.isArray(page.files)) throw Error('list')
    for (const f of page.files) {
      if (typeof f.name !== 'string' || !/^[A-Za-z0-9_-]+$/.test(f.id)) throw Error('file')
      if (orbita) {
        if (!/^\.?orbita-/i.test(f.name)) continue
        const name = f.name.replace(/^orbita-/, 'brisa-')
        if (!ldPattern_().test(name)) throw Error('list')
        files.push({...f, name})
        continue
      }
      if (/^\.?brisa-[0-9]{8,}/i.test(f.name) && !ldPattern_().test(f.name)) throw Error('list')
      if (ldPattern_().test(f.name) || /^factura-[a-f0-9]{64}$/.test(f.name)) files.push(f)
    }
    cursor = page.nextPageToken
    if (cursor && seen.has(cursor)) throw Error('list')
    seen.add(cursor)
  } while (cursor)
  return files
}
function ldAppend_(name, type, content) {
  const boundary = 'ld-' + Utilities.getUuid()
  const metadata = JSON.stringify({name, parents:['appDataFolder'],mimeType:type})
  const bytes = s => Array.from(Utilities.newBlob(s).getBytes())
  const head = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' +
    metadata + '\r\n--' + boundary + '\r\nContent-Type: ' + type + '\r\n\r\n'
  const body = bytes(head).concat(Array.from(content),bytes('\r\n--'+boundary+'--\r\n'))
  const saved = JSON.parse(ldFetch_('/upload/drive/v3/files?uploadType=multipart&fields=id,name',{
    method:'post',contentType:'multipart/related; boundary='+boundary, payload:body
  }).getContentText())
  if (!saved.id || saved.name !== name) throw Error('write')
  return true
}
function ldMove_(req, orbita) {
  const files = ldFiles_(orbita), pattern = ldPattern_()
  const names = files.map(f => f.name).filter(n => pattern.test(n))
  if (!names.length || new Set(names).size !== names.length) throw {status:409}
  if (req.cmd === 'list') return names
  if (req.cmd === 'prune') {
    const retain = Math.max(20, Number.isInteger(req.keep) ? req.keep : 60)
    const entries = files
      .map(f => ({ file: f, match: pattern.exec(f.name) }))
      .filter(e => e.match)
      .map(e => ({ file: e.file, version: e.match[1], parents: e.match.slice(2).filter(Boolean) }))
    const anc = new Set()
    for (const e of entries) for (const p of e.parents) anc.add(p)
    const heads = entries.filter(e => !anc.has(e.version))
    if (heads.length !== 1 || entries.length <= retain) return 0
    const keepSet = new Set([heads[0].version, ...heads[0].parents])
    entries.sort((a, b) => b.version.localeCompare(a.version))
    const removable = entries.slice(retain).filter(e => !keepSet.has(e.version)).reverse().slice(0, 20)
    let deleted = 0
    for (const item of removable) {
      try {
        ldFetch_('/drive/v3/files/' + item.file.id, { method: 'delete' })
        deleted++
      } catch (e) {
        if (e?.status === 404) continue
        break
      }
    }
    return deleted
  }
  const bill = ['readInvoice','saveInvoice'].includes(req.cmd)
  const name = req.name
  if (typeof name !== 'string' || !(bill ? /^factura-[a-f0-9]{64}$/ : pattern).test(name)) throw {status:400}
  const file = files.find(f => f.name === name)
  if (req.cmd === 'read' || req.cmd === 'readInvoice') {
    if (!file) throw {status:404}
    const result = ldFetch_('/drive/v3/files/' + file.id + '?alt=media')
    return bill ? Utilities.base64Encode(result.getContent()) : result.getContentText('UTF-8')
  }
  if (req.cmd === 'saveInvoice') {
    if (!/^(application\/pdf|image\/(jpeg|png|heic|heif|webp))$/.test(req.type)) throw {status:400}
    const bytes = Utilities.base64Decode(req.content)
    if (!bytes.length || bytes.length > 5000000 || 'factura-' + ldHash_(bytes) !== name) throw {status:400}
    if (file) return Number(file.size) === bytes.length
    return ldAppend_(name, req.type, bytes)
  }
  if (req.cmd !== 'write' || typeof req.content !== 'string') throw {status:400}
  const rows = names.map(n => pattern.exec(n))
  const parents = new Set()
  for (const r of rows) for (const v of r.slice(2)) if (v) parents.add(v)
  const heads = rows.map(r => r[1]).filter(v => !parents.has(v))
  const current = pattern.exec(name)
  const base = current.slice(2).filter(Boolean)
  if (rows.some(r => r[1] === current[1]) || !base.length || base.length !== Math.min(heads.length,2) ||
      new Set(base).size !== base.length || base.some(v => v >= current[1] || !heads.includes(v))) throw {status:409}
  const data = JSON.parse(req.content)
  if (data.format !== 1 || data.version !== current[1] ||
      JSON.stringify(data.parents) !== JSON.stringify(base) || typeof data.operation !== 'string' ||
      (typeof data.gzip === 'string') === (data.data !== undefined)) throw {status:400}
  return ldAppend_(orbita ? name.replace(/^brisa-/, 'orbita-') : name,'application/json',Utilities.newBlob(req.content).getBytes())
}
// Solo espacios de la misma aplicación de Drive. Ninguna URL ni cabecera viene del cliente.
function ldSpaces_(req) {
  const root = '/drive/v3/files'
  const fields = 'id,name,mimeType,appProperties,properties,trashed,ownedByMe,owners(displayName,emailAddress),capabilities(canEdit,canShare),writersCanShare,version,headRevisionId,modifiedTime,size'
  const json = response => JSON.parse(response.getContentText('UTF-8'))
  const check = f => {
    if (!f || f.trashed || f.mimeType !== 'application/json' ||
        (f.appProperties?.losDinero !== 'space-v1' && f.properties?.losDineroSpace !== 'space-v2') ||
        !f.headRevisionId || !f.version) throw {status:404}
    return {...f, appProperties:{losDinero:"space-v1"}}
  }
  function pages(path, key) {
    const rows = [], seen = new Set()
    let cursor = ''
    do {
      const page = json(ldFetch_(path + (cursor ? '&pageToken=' + encodeURIComponent(cursor) : '')))
      if (page.incompleteSearch || !Array.isArray(page[key])) throw {status:503}
      rows.push(...page[key])
      cursor = page.nextPageToken
      if (cursor && seen.has(cursor)) throw {status:503}
      seen.add(cursor)
    } while (cursor)
    return rows
  }
  if (req.action === 'list') {
    const query = "trashed = false and (appProperties has { key='losDinero' and value='space-v1' } or properties has { key='losDineroSpace' and value='space-v2' })"
    return pages(root + '?spaces=drive&pageSize=100&orderBy=modifiedTime%20desc&q=' +
      encodeURIComponent(query) + '&fields=nextPageToken,incompleteSearch,files(' + fields + ')','files').map(check)
  }
  if (!['open','format','write','remove','v2Append'].includes(req.action) || typeof req.id !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,256}$/.test(req.id)) throw {status:422}
  const path = root + '/' + req.id
  const get = () => ldFetch_(path + '?fields=' + fields)
  const response = get()
  if (req.action === 'remove') {
    const file = json(response)
    if (file.id !== req.id || file.mimeType !== 'application/json' || file.trashed) throw {status:404}
    if (!file.ownedByMe) throw {status:403}
    if (!file.version || file.version !== req.version) throw {status:409}
    const data = json(ldFetch_(path + '?alt=media'))
    if (data?.format !== 'space-v1' || typeof data.operation !== 'string' ||
        data.space?.data?.version !== 1 || data.space.id !== 'shared') throw {status:422}
    const latest = json(ldFetch_(path + '?fields=id,ownedByMe,version,trashed'))
    if (latest.id !== req.id || !latest.ownedByMe || latest.trashed || latest.version !== req.version)
      throw {status:409}
    ldFetch_(path, {method:'delete'})
    return true
  }
  const file = check(json(response))
  if (file.id !== req.id || !(Number(file.size) <= 20000000)) throw {status:422}
  const role = file.ownedByMe ? 'owner' : file.capabilities?.canEdit ? 'writer' : 'reader'
  if (req.action === 'format') {
    const data = json(ldFetch_(path + '?alt=media'))
    if (data?.format === 'space-v2') return 'space-v2'
    if (data?.format === 'space-v1' && data.space?.data?.version === 1) return 'space-v1'
    throw {status:422}
  }
  function bundle(pointer, cursor) {
    if (pointer?.format !== 'space-v2' || !/^[a-zA-Z0-9_-]{1,256}$/.test(pointer.folderId) ||
        !/^[a-zA-Z0-9_-]{1,256}$/.test(pointer.baseId)) throw {status:422}
    const folderPath = root + '/' + pointer.folderId
    const folder = json(ldFetch_(folderPath + '?fields=id,mimeType,properties,trashed'))
    if (folder.trashed || folder.mimeType !== 'application/vnd.google-apps.folder' ||
        folder.properties?.losDinero !== 'folder-v2' || folder.properties.space !== req.id) throw {status:404}
    const rows = pages(root + '?q=' + encodeURIComponent("'" + pointer.folderId + "' in parents and trashed = false") +
      '&fields=nextPageToken,incompleteSearch,files(id,version,properties)&pageSize=1000', 'files')
    const ops = rows.filter(f => f.properties?.losDinero === 'operation-v2' && f.properties.space === req.id)
      .sort((a,b) => a.id.localeCompare(b.id))
    const stamp = ldHash_(JSON.stringify(ops.map(f => [f.id, f.version])))
    if (cursor === stamp) return null
    const base = json(ldFetch_(root + '/' + pointer.baseId + '?alt=media'))
    if (base?.format !== 'space-base-v2') throw {status:422}
    const operations = ops.map(f => json(ldFetch_(root + '/' + f.id + '?alt=media')))
    return {file, pointer, base, operations, cursor:stamp}
  }
  if (req.action === 'v2Append') {
    if (!file.capabilities?.canEdit) throw {status:403}
    const pointer = json(ldFetch_(path + '?alt=media'))
    const current = bundle(pointer)
    const op = req.data
    if (op?.format !== 'space-op-v2' || typeof op.id !== 'string' || !/^[a-zA-Z0-9_-]{1,160}$/.test(op.id) ||
        !Array.isArray(op.parents) || !Array.isArray(op.changes) || !Array.isArray(op.resolves)) throw {status:422}
    const prior = current.operations.find(o => o.id === op.id)
    if (prior) {
      if (JSON.stringify(prior) !== JSON.stringify(op)) throw {status:409}
      return current
    }
    if (op.parents.some(p => !current.operations.some(o => o.id === p))) throw {status:409}
    const content = JSON.stringify(op)
    if (Utilities.newBlob(content).getBytes().length > 20000000) throw {status:413}
    const boundary = 'ld-' + Utilities.getUuid()
    const meta = {name:'op-' + op.id + '.json', mimeType:'application/json', parents:[pointer.folderId],
      properties:{losDinero:'operation-v2', space:req.id}}
    const payload = ['--' + boundary,'Content-Type: application/json; charset=UTF-8','',JSON.stringify(meta),
      '--' + boundary,'Content-Type: application/json; charset=UTF-8','',content,'--' + boundary + '--',''].join('\r\n')
    ldFetch_('/upload' + root + '?uploadType=multipart', {
      method:'post', contentType:'multipart/related; boundary=' + boundary, payload
    })
    return bundle(pointer)
  }
  const valid = data => data?.format === 'space-v1' && typeof data.operation === 'string' &&
    data.space?.data?.version === 1 && data.space.id === 'shared'
  function read() {
    const data = json(ldFetch_(path + '?alt=media'))
    if (data?.format === 'space-v2') return bundle(data, req.cursor)
    if (!valid(data)) throw {status:422}
    if (check(json(get())).version !== file.version) throw {status:409}
    return {file, data}
  }
  if (req.action === 'open') {
    if (req.cursor) return read()
    return req.version === file.version && req.role === role ? null : read()
  }
  if (!file.capabilities?.canEdit) throw {status:403}
  if (!valid(req.data)) throw {status:422}
  if (file.version !== req.version || file.headRevisionId !== req.data.parent) {
    const latest = read()
    if (latest.data.operation === req.data.operation) return latest
    throw {status:409}
  }
  const content = JSON.stringify(req.data)
  if (Utilities.newBlob(content).getBytes().length > 20000000) throw {status:413}
  const headers = response.getHeaders()
  const tag = headers.ETag || headers.Etag || headers.etag
  const saved = check(json(ldFetch_('/upload' + path + '?uploadType=media&fields=' + fields, {
    method:'patch', contentType:'application/json; charset=UTF-8', payload:content,
    headers: tag ? {'If-Match':tag} : {}
  })))
  if (saved.id !== file.id || saved.headRevisionId === file.headRevisionId) throw {status:409}
  const revisions = pages(path + '/revisions?pageSize=1000&fields=nextPageToken,revisions(id)','revisions')
  if (revisions[revisions.length-1]?.id !== saved.headRevisionId ||
      revisions[revisions.length-2]?.id !== file.headRevisionId) throw {status:409}
  return {file:saved}
}

function comprobarCompartidos() {
  const spaces = ldSpaces_({action:'list'})
  console.log('Espacios visibles para Los Dinero: ' + spaces.length)
}

function ldSync_(e) {
  const reply = data => ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON)
  try {
    if (!e.postData || e.postData.contents.length > 20100000) throw {status:400}
    const req = JSON.parse(e.postData.contents)
    if (req.cmd !== 'spaces' && e.postData.contents.length > 12000000) throw {status:400}
    const valid = s => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s)
    if (!valid(req.key)) throw {status:401}
    const props = PropertiesService.getScriptProperties()
    const orbita = req.cmd === 'orbita'
    if (orbita) {
      if (!['pair','list','read','write','prune','unlink'].includes(req.action)) throw {status:400}
      req.cmd = req.action
    }
    const slot = (orbita ? 'LD_O_' : 'LD_D_') + ldHash_(req.key)
    const pairing = orbita ? 'LD_ORBITA' : 'LD_VINCULAR'
    if (req.cmd === 'pair') {
      if (!valid(req.code) || props.getProperty(pairing) !== req.code) throw {status:401}
      return ldLocked_(() => {
        if (!valid(req.code) || props.getProperty(pairing) !== req.code ||
            !(Number(props.getProperty(orbita ? 'LD_ORBITA_HASTA' : 'LD_HASTA')) > Date.now())) throw {status:401}
        const user = ldAccount_()
        if (!user || props.getProperty(orbita ? 'LD_ORBITA_USUARIO' : 'LD_USUARIO') !== user) throw {status:412}
        const versions = ldFiles_(orbita).map(f => ldPattern_().exec(f.name)?.[1]).filter(Boolean)
        if (!versions.length) throw {status:412}
        props.deleteProperty(pairing)
        props.setProperty(slot,user)
        return reply({ok:true,account:user,value:versions})
      })
    }
    const user = props.getProperty(slot)
    if (!user || user !== req.account) throw {status:401}
    if (req.cmd === 'unlink') {
      props.deleteProperty(slot)
      return reply({ok:true,account:user,value:true})
    }
    if (user !== ldAccount_()) throw {status:401}
    if (req.cmd === 'spaces') {
      const run = () => {
        if (props.getProperty(slot) !== user) throw {status:401}
        return ldSpaces_(req)
      }
      const value = ['write','remove','v2Append'].includes(req.action) ? ldLocked_(run) : run()
      return reply({ok:true,account:user,value})
    }
    const value = ['write','saveInvoice','prune'].includes(req.cmd) ? ldLocked_(() => {
      if (props.getProperty(slot) !== user) throw {status:401}
      return ldMove_(req, orbita)
    }) : ldMove_(req, orbita)
    return reply({ok:true,account:user,value})
  } catch (error) {
    return reply({ok:false,status:Number(error?.status) || 503})
  }
}

