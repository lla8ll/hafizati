const vm = require('node:vm')
const fs = require('node:fs')
const assert = require('node:assert/strict')
const http = require('node:http')
const {test} = require('node:test')
const read=p=>fs.readFileSync(__dirname+'/../public/'+p,'utf8')
const app=read('app.js'), html=read('index.html'), origin='https://test.invalid/'
const run=app.slice(app.indexOf('function handleSharedText()'),app.indexOf('handleSharedText();')+19)
let handler, network=[], cached=true, installed, skipped=0, mixed=false
const fakeCache={
  async addAll(entries){assert(entries.every(r=>r.cache==='reload'))},
  async match(key){
    if(!cached)return
    if(key===origin+'app.js')return new Response(mixed?'old':app)
    if(key===origin+'manifest.webmanifest')return new Response(read('manifest.webmanifest'))
    if(key===origin)return new Response(html,{headers:{'Content-Security-Policy':"script-src 'self'"}})
  }
}
const context={URL,URLSearchParams,Request,Response,Headers,Blob,btoa,self:{
 location:{href:origin+'sw.js'},
 skipWaiting(){skipped++},
 addEventListener(k,v){if(k==='fetch')handler=v;if(k==='install')installed=v}},
 caches:{open:async()=>fakeCache},
 fetch:async url=>{network.push(url);throw Error('offline')}}
vm.runInNewContext(read('sw.js'),context)
function send(body,path='share',mode='navigate',withoutStream=false){
 const r=new Request(origin+path,body?{method:'POST',body}:{})
 if (withoutStream) Object.defineProperty(r,'body',{value:undefined})
 Object.defineProperty(r,'mode',{value:mode})
 let result
 handler({request:r,respondWith(v){result=v}})
 return result
}
function form(obj){
 const f=new FormData()
 for(const [k,v] of Object.entries(obj))f.append(k,v)
 return f
}
async function draft(response,search='',items=[]){
 assert.equal(response.status,200)
 assert.equal(response.headers.get('cache-control'),'no-store')
 assert.equal(response.headers.get('referrer-policy'),'no-referrer')
 assert.equal(response.headers.get('content-security-policy'),"script-src 'self'")
 const page=await response.text(), token=page.match(/id="incoming-share" content="([^"]+)"/)?.[1]
 let removed=false,result,clean
 if(!search)assert(token)
 vm.runInNewContext(run,{atob,URLSearchParams,document:{getElementById:()=>token?{content:token,remove(){removed=true}}:null},
 location:{pathname:'/',search,hash:''},history:{replaceState(a,b,c){clean=c}},items,edit:(a,b,c,d)=>{result=[b,d]},toast:()=>{result='toast'}})
 assert.equal(clean,search?'/':'./')
 assert.equal(removed,!search)
 return result
}
function install(){
 let promise
 installed({waitUntil(p){promise=p}})
 return promise
}
test('uncontrolled manifest exposes no share target',()=>{
 assert.equal(JSON.parse(read('manifest.webmanifest')).share_target,undefined)
})
test('mixed assets cannot take over or advertise POST',async()=>{
 mixed=true
 try{
  const before=skipped
  await assert.rejects(install(), /Mixed share assets/)
  assert.equal(skipped,before)
  assert.equal((await send(null,'manifest.webmanifest')).status,503)
 }finally{mixed=false}
})
test('complete install can take over without waiting for old tabs',async()=>{
 const before=skipped
 await install()
 assert.equal(skipped,before+1)
})
test('controlled manifest pair',async()=>{
 const response=await send(null,'manifest.webmanifest')
 assert.equal(response.headers.get('cache-control'),'no-store')
 const a=(await response.json()).share_target,b=JSON.parse(fs.readFileSync(__dirname+'/../twa-manifest.json')).shareTarget
 assert.deepEqual((await (await send(null,'manifest.webmanifest?receiver=9')).json()).share_target,a)
 assert.deepEqual({...a,action:new URL(a.action,'https://hafizati.vercel.app/').href},b)
 assert.equal(a.method,'POST');assert.equal(a.enctype,'multipart/form-data')
})
const text='LAB99 عربي 🧪 + & </head> " \nسطر',url='https://example.invalid/?a=1&b=2'
test('offline multipart review',async()=>assert.deepEqual(await draft(await send(form({title:'تجربة',text,url}))),[text+'\n'+url,'تجربة']))
test('urlencoded no duplicate link',async()=>assert.deepEqual(await draft(await send(new URLSearchParams({text:url,url}))),[url,'']))
test('URL only',async()=>assert.deepEqual(await draft(await send(form({url}))),[url,'']))
test('existing item',async()=>assert.equal(await draft(await send(form({text})),'',[{text}]),'toast'))
test('two independent shares',async()=>assert.deepEqual(await Promise.all(['A','B'].map(async text=>draft(await send(form({text}))))),[['A',''],['B','']]))
for(const path of ['','index.html'])test('legacy '+path,async()=>{
 const q='?text=LAB99'
 assert.deepEqual(await draft(await send(null,path+q),q),['LAB99',''])
})
for(const [name,body,status,path,mode] of [
 ['empty',form({text:' '}),400],['extra',form({text,other:'1'}),400],['duplicate',new URLSearchParams('text=a&text=b'),400],
 ['file',form({text:new Blob(['x'])}),400],['too large',form({text:'x'.repeat(262145)}),413],
 ['plain',text,415],['query',form({text}),400,'share?x=1'],['non-navigation',form({text}),400,'share','cors']
])test(name,async()=>assert.equal((await send(body,path,mode)).status,status))
test('multipart review without Request.body', async () => {
  const response = await send(form({text}), 'share', 'navigate', true)
  assert.deepEqual(await draft(response), [text, ''])
})
test('oversized body without stream or declared length', async () => {
  const response = await send(form({text:'x'.repeat(262145)}), 'share', 'navigate', true)
  assert.equal(response.status, 413)
})
test('render and clear cards without replaceChildren', () => {
  const helper = app.slice(app.indexOf('function replaceNodes('), app.indexOf('function toast('))
  const replace = vm.runInNewContext(helper + '\nreplaceNodes')
  const target = {
    children: ['old'],
    set textContent(value) { assert.equal(value, ''); this.children = [] },
    append(...nodes) { this.children.push(...nodes) }
  }
  replace(target, 'first', 'second')
  assert.deepEqual(target.children, ['first', 'second'])
  replace(target)
  assert.deepEqual(target.children, [])
})
test('no shell, no forwarding',async()=>{cached=false;assert.equal((await send(form({text}))).status,503);assert.deepEqual(network,[])})
test('without worker: loopback receives body even on rejection',async()=>{
 let observed
 const server=http.createServer(async(req,res)=>{let s='';for await(const chunk of req)s+=chunk;observed=[req.url,s.includes('LAB99')];res.writeHead(405);res.end()})
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 try{
 const response=await fetch('http://127.0.0.1:'+server.address().port+'/share',{method:'POST',body:form({text})})
 assert.equal(response.status,405);assert.deepEqual(observed,['/share',true])
 }finally{server.close()}
})
