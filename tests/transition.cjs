// Run from the repository root with CHROME set to a local Chrome for Testing binary.
const {chromium,devices}=require('playwright-core')
const http=require('node:http'), fs=require('node:fs'), assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process'), path=require('node:path'), os=require('node:os')
const headers=require(path.resolve('vercel.json')).headers
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'share-transition-'))
const tag='LAB99', value='تجربة 🧪 LAB99 & + <b>\nنص'
let phase='old', seen=[], base, browser
const server=http.createServer(async(req,res)=>{
  let body=''
  for await(const part of req) body+=part
  const url=new URL(req.url,'http://localhost'), key=url.pathname
  if(req.method==='POST'||req.url.includes(tag)||JSON.stringify(req.headers).includes(tag)){
    seen.push([req.method,key,body.includes(tag)])
    res.writeHead(405);return res.end()
  }
  if(key==='/sender'){
    res.setHeader('content-type','text/html;charset=utf-8')
    return res.end('<form method="post" enctype="multipart/form-data"><textarea name="text"></textarea><button>send</button></form><a href="/?text=LAB99">legacy</a>')
  }
  const name=key==='/'?'index.html':key.slice(1)
  if(!/^(assets\/)?[\w.-]+$/.test(name)){res.writeHead(404);return res.end()}
  const source=phase==='old'||(phase==='mixed'&&name==='app.js')?path.join(tmp,'public'):'public'
  const file=path.join(source,name)
  if(!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end()}
  for(const h of headers)if(h.source==='/(.*)'||h.source===key)
    for(const e of h.headers)res.setHeader(e.key,e.value)
  res.setHeader('Content-Type',({html:'text/html;charset=utf-8',js:'text/javascript',css:'text/css',png:'image/png',svg:'image/svg+xml',webmanifest:'application/manifest+json',woff2:'font/woff2'})[name.split('.').pop()]||'application/octet-stream')
  res.end(fs.readFileSync(file))
})
async function target(page){
  return page.evaluate(async()=> (await (await fetch('/manifest.webmanifest',{cache:'no-store'})).json()).share_target)
}
async function scenario(mobile,offline,mixed=false){
  const ctx=await browser.newContext(mobile?devices['Pixel 7']:{})
  try{
    seen=[];phase='old'
    const p=await ctx.newPage()
    p.setDefaultTimeout(6000)
    await p.goto(base)
    await p.waitForFunction(()=>navigator.serviceWorker.controller?.state==='activated')
    assert.equal((await target(p)).method,'GET')
    await p.evaluate(()=>{window.draftSentinel='unchanged'})
    phase=mixed?'mixed':'new'
    assert.equal((await (await fetch(base+'manifest.webmanifest')).json()).share_target,undefined)
    assert.equal(await target(p),undefined)
    await p.evaluate(async()=>{
      window.taken=false
      navigator.serviceWorker.addEventListener('controllerchange',()=>{window.taken=true})
      const reg=await navigator.serviceWorker.ready
      await reg.update()
      const next=reg.installing||reg.waiting
      if(next)await new Promise(resolve=>{
        function check(){if(['activated','redundant'].includes(next.state))resolve()}
        next.addEventListener('statechange',check);check()
      })
    })
    if(mixed){
      assert.equal(await target(p),undefined)
      assert.equal(await p.evaluate(()=>window.taken),false)
    }else{
      await p.waitForFunction(()=>window.taken&&navigator.serviceWorker.controller.state==='activated')
    }
    assert.equal(await p.evaluate(()=>window.draftSentinel),'unchanged')
    const q=await ctx.newPage()
    q.setDefaultTimeout(5000)
    await q.goto(base+'sender')
    if(offline)await ctx.setOffline(true)
    if(mixed)await q.locator('a').click()
    else {
      const share=await target(q)
      assert.equal(share.method,'POST')
      assert.equal(share.action,'./share')
      assert.equal(share.enctype,'multipart/form-data')
      await q.locator('form').evaluate((form,url)=>form.action=url,share.action)
      await q.locator('textarea').fill(value)
      await q.locator('button').click()
    }
    assert.equal(await q.locator('dialog[open] #content').inputValue(),mixed?tag:value)
    assert.equal(q.url(),base)
    assert.deepEqual(seen,[])
    assert.equal(await q.evaluate(t=>JSON.stringify(localStorage).includes(t),tag),false)
    console.log('PASS',mobile?'Pixel7 emulation':'desktop',offline?'offline':'online',mixed?'mixed assets: legacy GET':'active POST')
  } finally {await ctx.close()}
}
async function main(){
  fs.cpSync('public',path.join(tmp,'public'),{recursive:true})
  // Replay the last GET-only release from the repository's history.
  for (const name of ['sw.js','app.js','manifest.webmanifest','index.html']) {
    const previous=execFileSync('git',['show','4f8e216a012971c7c38bda0e20bbdbf1a0bd12a2:public/'+name])
    fs.writeFileSync(path.join(tmp,'public',name),previous)
  }
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  base='http://127.0.0.1:'+server.address().port+'/'
  browser=await chromium.launch({executablePath:process.env.CHROME})
  console.log(browser.version())
  for(const mobile of [false,true]){
    for(let i=0;i<3;i++)for(const offline of [false,true])await scenario(mobile,offline)
    await scenario(mobile,true,true)
  }
}
main().catch(err=>{console.error(err);process.exitCode=1}).finally(async()=>{
  await browser?.close();server.close();fs.rmSync(tmp,{recursive:true,force:true})
})
