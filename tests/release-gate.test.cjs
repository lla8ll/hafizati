'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const workflow = fs.readFileSync(path.join(__dirname, '../.github/workflows/android-twa.yml'), 'utf8');
const block = workflow.match(/- name: Check version and release eligibility\n[\s\S]*?run: \|\n((?: {10}[^\n]*\n)+)/)?.[1];
assert.ok(block, 'eligibility run block is present');
const actualGate = block.replace(/^ {10}/gm, '').replaceAll('twa-manifest.json', '-').replaceAll('>> "$GITHUB_OUTPUT"', '>&1');
function gate({ status = 0, raw, body = [[]], approval = 'true', event = 'workflow_dispatch', ref = 'refs/heads/main', actor = 'lla8ll', owner = 'lla8ll', manifest = { appVersion: '1.0.4', appVersionCode: 5 } } = {}) {
  const mock = `gh() {
    if [[ "$*" == 'api --method GET --paginate --slurp repos/lla8ll/hafizati/releases?per_page=100' ]]; then
      printf '%s' "$FAKE_GH_BODY"
    fi
    return "$FAKE_GH_STATUS"
  }`;
  const r = spawnSync('bash', ['-c', mock + '\n' + actualGate], {input:JSON.stringify(manifest),encoding:'utf8',env:{...process.env,GITHUB_OUTPUT:'/dev/stdout',GITHUB_REPOSITORY:'lla8ll/hafizati',GITHUB_EVENT_NAME:event,GITHUB_REF:ref,GITHUB_ACTOR:actor,GITHUB_REPOSITORY_OWNER:owner,PUBLISH_APPROVED:approval,FAKE_GH_STATUS:String(status),FAKE_GH_BODY:raw??JSON.stringify(body)}});
  assert.equal(r.status,0,r.stderr);
  return r.stdout.trim().split('\n').filter(x=>/^publish=/.test(x)).at(-1)==='publish=true';
}
const release=(tag_name,id=1)=>({tag_name,id,draft:false,prerelease:false});
const page=Array.from({length:100},(_,i)=>release('v0.'+i,i+1));
test('explicit approved main dispatch with no releases is eligible',()=>assert.equal(gate(),true));
test('failed GitHub API lookup cannot authorize a release',()=>assert.equal(gate({status:1}),false));
test('rate limit and transport failure cannot authorize a release',()=>assert.equal(gate({status:22}),false));
test('malformed response cannot authorize release',()=>assert.equal(gate({raw:'not json'}),false));
test('no pagination wrapper or pages cannot authorize release',()=>{for(const body of [{},[]])assert.equal(gate({body}),false)});
test('untrusted release shape is rejected',()=>assert.equal(gate({body:[[{tag_name:'v0.9'}]]}),false));
test('incomplete earlier or ambiguous full last page is rejected',()=>{assert.equal(gate({body:[[release('v0.9')],[]]}),false);assert.equal(gate({body:[page]}),false)});
test('existing tag on first page is not eligible',()=>assert.equal(gate({body:[[release('v1.0.4')]]}),false));
test('existing tag on subsequent page is not eligible',()=>assert.equal(gate({body:[page,[release('v1.0.4',101)]]}),false));
test('draft and prerelease existing tag blocks duplicate publication',()=>{for(const state of ['draft','prerelease'])assert.equal(gate({body:[[{...release('v1.0.4'),[state]:true}]]}),false)});
test('complete pagination without target tag is eligible',()=>assert.equal(gate({body:[page,[release('v0.101',101)]]}),true));
test('no approval, non-owner, non-main ref or push cannot publish',()=>{assert.equal(gate({approval:''}),false);assert.equal(gate({approval:'false'}),false);assert.equal(gate({actor:'other'}),false);assert.equal(gate({ref:'refs/heads/topic'}),false);assert.equal(gate({event:'push'}),false)});
test('previous published version is not eligible for this release',()=>assert.equal(gate({manifest:{appVersion:'1.0.3',appVersionCode:4}}),false));
test('existing previous release does not block next version',()=>assert.equal(gate({body:[[release('v1.0.3')]]}),true));
test('mismatched release version cannot authorize publication',()=>assert.equal(gate({manifest:{appVersion:'9.0.0',appVersionCode:999}}),false));
test('workflows cannot automatically publish via push',()=>{assert.match(workflow,/publish_release:\n\s+description:[^\n]+\n\s+required: true\n\s+type: boolean\n\s+default: false/);assert.match(workflow,/publish-1-0-4:\n\s+if: github\.event_name == 'workflow_dispatch' && github\.ref == 'refs\/heads\/main' && github\.actor == github\.repository_owner && inputs\.publish_release == true/)});
