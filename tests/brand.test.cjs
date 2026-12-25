const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const pngSize = (file) => {
  const data = fs.readFileSync(path.join(root, file));
  assert.equal(data.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  return [data.readUInt32BE(16), data.readUInt32BE(20)];
};

test('approved icon remains byte-identical and all launcher/favicon derivatives have exact sizes', () => {
  const original = fs.readFileSync(path.join(root, 'branding/original/hafizati.png'));
  assert.equal(crypto.createHash('sha256').update(original).digest('hex'), '9e69a3231012c9d438ebcae3b4e3e6e9e095ce856bb037072007be4ce11e7b0a');
  assert.deepEqual(pngSize('branding/original/hafizati.png'), [1254, 1254]);
  for (const size of [16,32,180,192,512]) assert.deepEqual(pngSize('public/assets/icon'+size+'.png'), [size,size]);
  for (const size of [192,512]) assert.deepEqual(pngSize('public/assets/icon-maskable-'+size+'.png'), [size,size]);
});

test('all web identity surfaces point to real new icon derivatives', () => {
  const html = read('public/index.html');
  const manifest = JSON.parse(read('public/manifest.webmanifest'));
  for (const size of [16,32,180,192,512]) assert.match(html,new RegExp('assets/icon'+size+'\\.png'));
  assert.match(html, /property="og:image" content="https:\/\/hafizati.vercel.app\/assets\/icon512\.png"/);
  assert.match(html, /class="brand"><img src="assets\/icon192\.png"/);
  assert.doesNotMatch(html, /assets\/(logo|clipboard)\.svg/);
  assert.match(read('README.md'), /public\/assets\/icon512\.png/);
  assert.deepEqual(manifest.icons.map(i=>[i.src,i.sizes,i.purpose]),[
    ['assets/icon192.png','192x192','any'],['assets/icon512.png','512x512','any'],
    ['assets/icon-maskable-192.png','192x192','maskable'],['assets/icon-maskable-512.png','512x512','maskable']
  ]);
  for(const i of manifest.icons) assert.ok(fs.existsSync(path.join(root,'public',i.src)));
  assert.equal(manifest.share_target, undefined);
});

test('service-worker install includes all derived identity assets and leaves original archive out of cache', async () => {
  const listeners = {}; let installed;
  vm.runInNewContext(read('public/sw.js'), {
    self:{skipWaiting:async()=>{},location:{href:'https://hafizati.vercel.app/sw.js'},addEventListener:(key,fn)=>{listeners[key]=fn;}},
    URL,Set,Request,Response,Headers,caches:{open:async()=>({
      addAll:async(paths)=>{installed=Array.from(paths,r=>'.'+new URL(r.url).pathname)},
      match:async url=>new Response(read('public'+(new URL(url).pathname==='/'?'/index.html':new URL(url).pathname))),
    })},
  });
  let awaited; listeners.install({waitUntil:p=>{awaited=p}}); await awaited;
  for(const size of [16,32,180,192,512]) assert.ok(installed.includes('./assets/icon'+size+'.png'));
  for(const size of [192,512]) assert.ok(installed.includes('./assets/icon-maskable-'+size+'.png'));
  assert.ok(installed.includes('./manifest.webmanifest'));
  assert.ok(installed.every(file=>!file.includes('branding/original')));
  for(const file of installed) assert.ok(fs.existsSync(path.join(root,'public',file)));
});

test('TWA release preserves domain, icons, package and signing identity and uses POST', () => {
  const manifest=JSON.parse(read('twa-manifest.json'));
  assert.equal(manifest.host,'hafizati.vercel.app');
  assert.equal(manifest.packageId,'com.threebot.hafizati');
  assert.equal(manifest.appVersionCode,3);
  assert.equal(manifest.appVersionName,'1.0.2');
  assert.deepEqual(manifest.signingKey,{alias:'hafizati',path:'./android.keystore'});
  assert.equal(manifest.iconUrl,'https://hafizati.vercel.app/assets/icon512.png');
  assert.equal(manifest.maskableIconUrl,'https://hafizati.vercel.app/assets/icon-maskable-512.png');
  assert.equal(manifest.themeColorDark,'#07112E');
  assert.deepEqual(manifest.shareTarget,{action:'https://hafizati.vercel.app/share',method:'POST',enctype:'multipart/form-data',params:{title:'title',text:'text',url:'url'}});
  const target=JSON.parse(read('public/.well-known/assetlinks.json'))[0].target;
  assert.equal(target.package_name,manifest.packageId);
  assert.deepEqual(target.sha256_cert_fingerprints,['C4:79:2F:08:19:8D:00:61:44:B7:28:0F:F3:24:9A:37:2C:B1:DC:52:FF:DD:77:C8:3D:D1:D5:BB:22:3B:30:E2']);
});
