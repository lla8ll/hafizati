const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const {spawnSync} = require('node:child_process');
const root = path.resolve(__dirname,'..');
const read = rel => fs.readFileSync(path.join(root,rel),'utf8');
const android = 'http://schemas.android.com/apk/res/android';

test('generated Android manifest installs exactly one local text receiver and preserves launcher identity', t=>{
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'hafizati-native-test-'));
 t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
 const spec=path.join(base,'twa-manifest.json');
 fs.writeFileSync(spec,read('twa-manifest.json'));
 const manifest=path.join(base,'app/src/main/AndroidManifest.xml');
 fs.mkdirSync(path.dirname(manifest),{recursive:true});
 fs.writeFileSync(manifest,`<manifest xmlns:android="${android}" package="com.threebot.hafizati"><application><activity android:name=".LauncherActivity" android:exported="true"><intent-filter><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LAUNCHER"/></intent-filter></activity></application></manifest>`);
 const run=()=>spawnSync('python3',[path.join(root,'scripts/install-private-share.py'),base],{encoding:'utf8'});
 const first=run();assert.equal(first.status,0,first.stderr);
 const snapshot=fs.readFileSync(manifest,'utf8');
 assert.match(snapshot,/com\.threebot\.hafizati\.PrivateShareActivity/);
 assert.match(snapshot,/android:exported="true"/);
 assert.match(snapshot,/android:mimeType="text\/plain"/);
 assert.match(snapshot,/android.intent.action.MAIN/);
 assert.equal((snapshot.match(/android.intent.action.SEND"/g)||[]).length,1);
 assert.equal(fs.readFileSync(path.join(base,'app/src/main/java/com/threebot/hafizati/PrivateShareActivity.java'),'utf8'),read('android-private-share/PrivateShareActivity.java'));
 assert.equal(fs.readFileSync(path.join(base,'app/src/main/java/com/threebot/hafizati/PrivateShareDraft.java'),'utf8'),read('android-private-share/PrivateShareDraft.java'));
 assert.equal(run().status,0);
 assert.equal(fs.readFileSync(manifest,'utf8'),snapshot);
 // Do not allow a generated network share receiver to coexist with the private one.
 fs.writeFileSync(manifest,snapshot.replace('android.intent.action.MAIN','android.intent.action.SEND'));
 assert.notEqual(run().status,0);
 fs.writeFileSync(manifest,snapshot.replace('</application>','<meta-data android:name="android.support.customtabs.trusted.METADATA_SHARE_TARGET" android:resource="@string/shareTarget"/></application>'));
 assert.notEqual(run().status,0,'legacy POST metadata must abort the build');
});

test('cold, warm and offline native draft keeps Arabic and emoji locally, with no implicit copy/save',()=>{
 const r=spawnSync('java',[path.join(__dirname,'NativeShareDraftTest.java'),path.join(root,'android-private-share/PrivateShareDraft.java')],{encoding:'utf8'});
 assert.equal(r.status,0,r.stderr);
 assert.match(r.stdout,/native draft assertions passed/);
});

test('native receiver uses explicit clipboard and launches a clean MAIN intent; no network payload',()=>{
 const activity=read('android-private-share/PrivateShareActivity.java');
 const workflow=read('.github/workflows/android-twa.yml');
 assert.doesNotMatch(activity,/java\.net\.|okhttp|HttpURLConnection|Uri\.parse|setData\(|putExtra\(Intent\.EXTRA_TEXT/);
 assert.match(activity,/setPrimaryClip/);
 assert.match(activity,/FLAG_SECURE/);
 assert.match(activity,/new Intent\(Intent.ACTION_MAIN\)/);
 assert.match(activity,/onSaveInstanceState/);
 assert.match(workflow,/guarded-bubblewrap\.cjs update --skipVersionUpgrade --fetchEngine=node-fetch\s+python3 scripts\/install-private-share\.py/);
});

test('local paste opens a review draft and never auto-saves; storage key is unchanged',async()=>{
 const app=read('public/app.js');
 assert.match(app,/const key = 'hafizati.items.v1'/);
 const code=app.slice(app.indexOf("$('#paste').onclick"),app.indexOf('function confirmDelete'));
 const button={},drafts=[],commits=[];
 const marker='  عربي 🧪 + &\n  ';
 vm.runInNewContext(code,{$:()=>button,navigator:{clipboard:{readText:async()=>marker}},edit:(...args)=>drafts.push(args),commit:(...args)=>commits.push(args)});
 await button.onclick();assert.equal(drafts[0][0],null);assert.equal(drafts[0][1],marker);assert.deepEqual(commits,[]);
});

test('existing v1 storage schema stays readable without writes or data movement',()=>{
 const app=read('public/app.js');
 const marker=[{id:'synthetic-old',title:'عنوان عربي 🧪',text:'  محتوى قديم ✨\nسطر  ',icon:'file-text',updated:1700000000000,pinned:true}];
 const raw=JSON.stringify(marker),reads=[];
 const symbols=app.slice(app.indexOf('const symbols ='),app.indexOf('const badge ='));
 const valid=app.slice(app.indexOf('const valid ='),app.indexOf('function starterItems()'));
 const source=app.slice(app.indexOf('function readItems()'),app.indexOf('function warn('));
 const key=app.match(/const key = '[^']+';/)[0];
 const result=vm.runInNewContext(symbols+key+'\n'+valid+'\nlet items=[], revision=null;\n'+source+'\nreadItems(); JSON.stringify({items,revision})',{localStorage:{getItem(k){reads.push(k);return raw},setItem(){throw Error('unexpected write')}}});
 const got=JSON.parse(result);
 assert.deepEqual(got.items,marker);assert.equal(got.revision,raw);assert.deepEqual(reads,['hafizati.items.v1']);
});
