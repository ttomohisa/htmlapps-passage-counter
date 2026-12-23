import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {appVersion,isBump,releaseNotes} from './release-plan.mjs';
import {publish} from './publish-release.mjs';

const cfg = version => ({slug:'passage-counter', version});
test('stable app identity, monotonic numeric versions, unique matching notes',()=>{
  assert.equal(appVersion(cfg('1.1.1')), '1.1.1');
  for(const version of ['01.2.3','v1.1.1','1.1.1\nX','1.1.1-rc',null]) assert.throws(()=>appVersion(cfg(version)));
  assert.throws(()=>appVersion({slug:'template',version:'1.2.3'}));
  assert(isBump('1.9.9','1.10.0')); assert(!isBump('1.2.3','1.2.3'));
  assert.throws(()=>isBump('1.1.0','1.0.9'));
  const notes = '## [1.1.1] - date\r\n\r\n- A\r\n\r\n## [1.1.0]\r\n- B\r\n';
  assert.equal(releaseNotes(notes,'1.1.1'),'- A');
  for (const n of ['## [1.1.1]\n',notes+notes,'## [1.1.11]\n- N']) assert.throws(()=>releaseNotes(n,'1.1.1'));
});
test('real git plan: PR read-only, main increase, manual bump recovery, later push/dispatch skipped',()=>{
  const cwd = mkdtempSync(join(tmpdir(),'passage-release-'));
  try {
    const git = (...args) => execFileSync('git',['-c','user.name=CI','-c','user.email=ci@example.invalid','-c','commit.gpgsign=false',...args],{cwd,encoding:'utf8'}).trim();
    git('init','-q');
    const commit = v => {
      writeFileSync(join(cwd,'app.config.json'),JSON.stringify(cfg(v)));
      git('add','app.config.json'); git('commit','--allow-empty','-qm',v);
      return git('rev-parse','HEAD');
    };
    const prev=commit('1.1.0'), sha=commit('1.1.1');
    function run(event, head, before, ref='refs/heads/main') {
      const out = join(cwd,'out'), payload=join(cwd,'payload.json');
      writeFileSync(out,''); writeFileSync(payload,JSON.stringify({before}));
      execFileSync(process.execPath,[fileURLToPath(new URL('./release-plan.mjs',import.meta.url)),'plan'],{
        cwd,stdio:'pipe',env:{...process.env,GITHUB_OUTPUT:out,GITHUB_EVENT_PATH:payload,GITHUB_EVENT_NAME:event,GITHUB_REF:ref,GITHUB_SHA:head}
      });
      return readFileSync(out,'utf8');
    }
    assert.match(run('pull_request',sha,prev,'refs/pull/1/merge'),/publish=false/);
    assert.match(run('push',sha,prev),/^tag=v1\.1\.1\npublish=true/);
    assert.match(run('workflow_dispatch',sha,prev),/publish=true/);
    assert.throws(()=>run('workflow_dispatch',sha,prev,'refs/heads/feature'));
    assert.throws(()=>run('push',prev,prev));
    const follow=commit('1.1.1');
    assert.match(run('push',follow,sha),/publish=false/);
    assert.match(run('workflow_dispatch',follow,sha),/publish=false/);
    const down=commit('1.0.1');
    assert.throws(()=>run('push',down,follow));
  } finally {rmSync(cwd,{recursive:true,force:true});}
});

test('publishing CLI rejects a fork before reading artifacts or making requests',()=>{
  const cwd=mkdtempSync(join(tmpdir(),'passage-fork-'));
  try {
    writeFileSync(join(cwd,'app.config.json'),JSON.stringify(cfg('1.1.1')));
    assert.throws(()=>execFileSync(process.execPath,[fileURLToPath(new URL('./publish-release.mjs',import.meta.url))],{
      cwd,stdio:'pipe',env:{...process.env,GITHUB_REPOSITORY:'unrelated/htmlapps-passage-counter',GITHUB_EVENT_NAME:'push',
        GITHUB_REF:'refs/heads/main',GITHUB_SHA:'a'.repeat(40),RELEASE_TAG:'v1.1.1',GH_TOKEN:''}
    }), /Publishing is limited to the owner repository/);
  } finally {rmSync(cwd,{recursive:true,force:true});}
});

const tag='v1.1.1', sha='a'.repeat(40), other='b'.repeat(40), notes='- Release notes';
const files=Object.fromEntries(['.html','.self-extract.html'].map(ext=>['passage-counter-'+tag+ext, Buffer.from('HTML '+ext)]));
const inventory=Object.entries(files).map(([name,bytes])=>({name,size:bytes.length,state:'uploaded',digest:'sha256:'+createHash('sha256').update(bytes).digest('hex')}));
const existing={id:3, tag_name:tag,target_commitish:sha,name:'Passage Counter '+tag,body:notes,draft:true};
function fixture({obj=null, release=null, assets=[],failLookup=false, failUpload=false}={}) {
  const writes=[];
  async function request(method,path,{json,upload}={}) {
    if (method === 'GET') {
      if (failLookup) throw Error('HTTP 403');
      if (path.startsWith('git/ref/tags/')) return obj && {object:obj};
      if (path.startsWith('git/tags/')) return {object:{type:'commit',sha}};
      if (path.startsWith('releases/tags/')) return release && !release.draft ? release:null;
      if (path.startsWith('releases?')) return release ? [release]:[];
      if (path.endsWith('/assets')) return assets;
    } else {
      writes.push([method,path]);
      if (path==='git/refs') {assert.deepEqual(json,{ref:'refs/tags/'+tag,sha});obj={type:'commit',sha};return {};}
      if (path==='releases') {assert.deepEqual(json,{tag_name:tag,target_commitish:sha,name:existing.name,body:notes,draft:true});return release={...json,id:3};}
      if (path.includes('/assets?name=')) {
        if (failUpload) throw Error('HTTP 502');
        const name=decodeURIComponent(path.split('name=')[1]);
        assert.deepEqual(upload,files[name]);
        return inventory.find(a=>a.name===name);
      }
      if (method==='PATCH') {assert.deepEqual(json,{draft:false});return {};}
    }
    assert.fail('Unexpected API request: '+method+' '+path);
  }
  return {run:()=>publish({request,tag,sha,files,notes}),writes};
}
test('fresh tag targets event commit; draft publishes only after both audited files upload',async()=>{
  const f=fixture(); await f.run();
  assert.deepEqual(f.writes.map(([m,p])=>m+' '+p),['POST git/refs','POST releases',...inventory.map(a=>'POST releases/3/assets?name='+a.name),'PATCH releases/3']);
});
test('annotated matching tag + byte-identical published inventory: no writes',async()=>{
  const f=fixture({obj:{type:'tag',sha:other},release:{...existing,draft:false},assets:inventory});await f.run();assert.deepEqual(f.writes,[]);
});
test('different commit, orphan release, incomplete published edition, API errors: fail closed',async()=>{
  for (const spec of [{obj:{type:'commit',sha:other},release:{...existing,draft:false}}, {release:existing}, {obj:{type:'commit',sha},release:{...existing,draft:false},assets:[inventory[0]]}, {failLookup:true}]) {
    const f=fixture(spec);await assert.rejects(f.run());assert.deepEqual(f.writes,[]);
  }
});
test('published release with matching names but wrong/missing digest or wrong length fails without mutation',async()=>{
  for (const change of [{digest:'sha256:'+'0'.repeat(64)}, {digest:null}, {size:1}]) {
    const f=fixture({obj:{type:'commit',sha},release:{...existing,draft:false},assets:[inventory[0],{...inventory[1],...change}]});
    await assert.rejects(f.run(),/Existing release asset differs/);
    assert.deepEqual(f.writes,[]);
  }
});
test('resume exact partial draft without overwriting existing uploads',async()=>{
  const f=fixture({obj:{type:'commit',sha},release:existing,assets:[inventory[0]]});await f.run();
  assert.deepEqual(f.writes,[['POST','releases/3/assets?name='+inventory[1].name],['PATCH','releases/3']]);
});
test('foreign drafts, digest mismatch or failed upload never trigger publication',async()=>{
  for (const options of [{release:{...existing,target_commitish:other}}, {assets:[{...inventory[0],digest:'wrong'}]}, {assets:[{...inventory[0],name:'other.txt'}]}, {failUpload:true}]) {
    const f=fixture({obj:{type:'commit',sha},release:existing,...options});await assert.rejects(f.run());
    assert(!f.writes.some(([method])=>method==='PATCH'));
  }
});
