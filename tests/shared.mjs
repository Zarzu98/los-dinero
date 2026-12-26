import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import vm from 'node:vm'

const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8')
const html = read('index.html').replace(/\r\n/g,'\n')
const gs = read('apps-script/Conexion.gs')
function between(start,end) {
  const pos = html.indexOf(start), stop = html.indexOf(end,pos+start.length)
  assert.ok(pos >= 0 && stop > pos,start)
  return html.slice(pos,stop)
}
test('La PWA, su política de seguridad y el código copiable coinciden',()=>{
  const module = between('<script type="module" crossorigin>','</script>').split('crossorigin>')[1]
  assert.ok(html.includes('sha256-'+createHash('sha256').update(module).digest('base64')))
  const build = read('sw.js').match(/const build = '([a-f0-9]+)'/)[1]
  assert.ok(html.includes('name="los-dinero-build" content="'+build+'"'))
  assert.equal(vm.runInNewContext(between('var bq=',',xq=')+';bq'),gs)
})

async function setup() {
  const link={key:'a'.repeat(64),account:'me',url:'https://script.google.com/macros/s/'+'x'.repeat(40)+'/exec'}
  const file={id:'space',name:'Los Dinero · Casa.json',appProperties:{losDinero:'space-v1'},
    mimeType:'application/json',headRevisionId:'r1',size:'300',version:'1',capabilities:{canEdit:true}}
  const state={file, writes:0, user:'me', valid:true, now:10,
    data:{format:'space-v1',parent:null,operation:'first',space:{id:'shared',title:'Casa',data:{version:1}}}}
  const server=vm.createContext({
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>state.valid && k==='LD_D_00'?'me':null})},
    Utilities:{computeDigest:()=>[0],DigestAlgorithm:{},newBlob:s=>({getBytes:()=>Buffer.from(s)})},
    LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
    ContentService:{MimeType:{},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})},
    ScriptApp:{getOAuthToken:()=>'server-only'},
    UrlFetchApp:{fetch(url,opts){
      assert.equal(opts.headers.Authorization,'Bearer server-only')
      const u=new URL(url)
      assert.equal(u.origin,'https://www.googleapis.com')
      let body
      if(u.pathname.endsWith('/about')) body={user:{permissionId:state.user}}
      else if(u.pathname.endsWith('/files')) body={files:[file]}
      else if(u.pathname.endsWith('/revisions')) body={revisions:[{id:'r1'},{id:'r2'}]}
      else if(u.pathname==='/upload/drive/v3/files/space'){
        assert.equal(opts.method,'patch')
        assert.equal(opts.headers['If-Match'],'tag')
        state.writes++
        state.data=JSON.parse(opts.payload)
        file.version='2'
        file.headRevisionId='r2'
        body=file
      } else if(u.pathname==='/drive/v3/files/space') body=u.searchParams.has('alt')?state.data:file
      else throw Error('unexpected path')
      return {getContentText:()=>JSON.stringify(body),getResponseCode:()=>200,getHeaders:()=>({ETag:'tag'})}
    }}
  })
  vm.runInContext(gs,server)
  const cy={link,restore:()=>({token:'test',expires:20,user:{account:'me',sharedFiles:true},record:{data:{}}})}
  const client=vm.createContext({cy,Blob,AbortController,setTimeout,clearTimeout,Date:{now:()=>state.now},
    n6:()=>true,i6(){},e6:()=>()=>{},e3:x=>x,fetch:async(url,opts)=>{
      if(url.startsWith('https://www.googleapis.com'))return {status:401}
      assert.equal(url,link.url+'?ldsync=1')
      const reply=server.ldSync_({postData:{contents:opts.body}})
      assert.ok(!JSON.stringify(reply).includes('server-only'))
      return {ok:true,json:()=>reply}
    }})
  vm.runInContext(between('var f2=','async function v2(')+between('var i3=','var v3=')+
    between('function linkedSpaces(', '}(i6,e6,cy)')+'}(i6,e6,cy)',client)
  await client.Z.resume('client')
  return {state,api:client.Z.shared,Z:client.Z,cy}
}

test('Caduca con el espacio abierto, guarda una sola vez y detecta conflictos',async()=>{
  const {state,api,Z}=await setup()
  state.now=21
  assert.equal(api,Z.shared)
  assert.equal((await api.list())[0].role,'writer')
  const {file,space}=await api.open('space')
  assert.equal(await api.open('space',file),null)
  assert.equal((await api.write(file,space,'next')).file.version,'2')
  assert.equal((await api.write(file,space,'next')).operation,'next')
  await assert.rejects(api.write(file,space,'other'),{status:409})
  assert.equal(state.writes,1)
})
test('401 anticipado, cambios de permisos y revocación del dispositivo',async()=>{
  const {state,api,cy}=await setup()
  const {file,space}=await api.open('space')
  state.file.capabilities.canEdit=false
  assert.equal((await api.open('space',file)).file.role,'reader')
  await assert.rejects(api.write(file,space,'denied'),{status:403})
  await assert.rejects(api.grant('space','reader'),{status:401})
  state.file.appProperties={}
  await assert.rejects(api.open('space'),{status:404})
  state.user='other'
  await assert.rejects(api.list(),{status:401})
  state.user='me'
  state.valid=false
  await assert.rejects(api.list(),{status:401})
  cy.link=null
  await assert.rejects(api.list(),{status:401})
  assert.equal(state.writes,0)
})
