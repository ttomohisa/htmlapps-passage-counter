// Run only in the trusted main-branch publish job. Never rewrite a ref, a
// published release or an uploaded asset. Re-running the failed publish job
// reuses the original build artifact (the HTML includes its build time).
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {appVersion} from './release-plan.mjs';

export async function publish({request, tag, sha, files, notes}) {
  const ref = 'git/ref/tags/'+tag, releases = 'releases';
  async function target() {
    let obj = (await request('GET', ref, {optional:true}))?.object;
    if (!obj) return null;
    while (obj.type === 'tag') obj = (await request('GET', 'git/tags/'+obj.sha)).object;
    assert.equal(obj.type, 'commit', 'Tag does not resolve to a commit');
    assert.equal(obj.sha, sha, 'Tag points to a different commit; no changes made');
    return obj.sha;
  }
  const tagged = await target();
  let release = await request('GET', 'releases/tags/'+tag, {optional:true});
  // GitHub's release-by-tag endpoint is for published releases. An interrupted
  // attempt may have left a draft, so also look through drafts visible to us.
  if (!release) {
    for (let page = 1; ; page++) {
      const rows = await request('GET', 'releases?per_page=100&page='+page);
      release = rows.find(r => r.tag_name === tag);
      if (release || rows.length < 100) break;
    }
  }
  assert(!release || tagged, 'Existing release without its expected tag: inspect manually');
  if (!tagged) {
    await request('POST', 'git/refs', {json:{ref:'refs/tags/'+tag, sha}});
    await targetOrFail();
  }
  async function targetOrFail() { assert.equal(await target(), sha, 'Missing expected tag'); }
  const name = 'Passage Counter '+tag;
  if (!release) release = await request('POST', releases, {json:{tag_name:tag, target_commitish:sha, name, body:notes, draft:true}});
  const assetsPath = 'releases/'+release.id+'/assets';
  const assets = await request('GET', assetsPath);
  assert(assets.every(a => Object.hasOwn(files, a.name) && a.state === 'uploaded' && a.size > 0),
    'Unexpected or incomplete release asset; refusing to replace it');
  // The real build UTC is embedded. Compare with the *original* artifact,
  // not a subsequent rebuild that only happens to use the same version.
  for (const asset of assets) {
    const bytes = files[asset.name];
    assert(asset.size === bytes.length && asset.digest === 'sha256:'+createHash('sha256').update(bytes).digest('hex'),
      'Existing release asset differs: re-run the original publish job or inspect manually; nothing was overwritten');
  }
  if (!release.draft) {
    assert.deepEqual(assets.map(a=>a.name).sort(), Object.keys(files).sort(), 'Published release has unexpected or missing files');
    return 'Already published (exact tag and SHA-256 of both audited files verified)';
  }
  assert.equal(release.target_commitish, sha, 'Unrelated draft target; inspect manually');
  assert.equal(release.name, name, 'Unrelated draft title; inspect manually');
  assert.equal(release.body?.replace(/\r\n/g,'\n').trim(), notes, 'Draft notes differ; inspect manually');
  for (const [filename, bytes] of Object.entries(files)) {
    if (!assets.some(a => a.name === filename)) {
      const saved = await request('POST', assetsPath+'?name='+encodeURIComponent(filename), {upload:bytes});
      assert.equal(saved.state, 'uploaded');
      assert.equal(saved.size, bytes.length);
      assert.equal(saved.digest, 'sha256:'+createHash('sha256').update(bytes).digest('hex'));
    }
  }
  await targetOrFail();
  await request('PATCH', 'releases/'+release.id, {json:{draft:false}});
  return 'Published '+tag;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const {GITHUB_REPOSITORY:repo,GITHUB_SHA:sha,RELEASE_TAG:tag,GH_TOKEN:token} = process.env;
  const version = appVersion(JSON.parse(readFileSync('app.config.json','utf8')));
  assert(['push','workflow_dispatch'].includes(process.env.GITHUB_EVENT_NAME));
  assert.equal(process.env.GITHUB_REF,'refs/heads/main');
  assert.equal(repo,'ttomohisa/htmlapps-passage-counter','Publishing is limited to the owner repository');
  assert.match(sha,/^[0-9a-f]{40}$/);
  assert.equal(tag,'v'+version);
  assert(token);
  const notes = readFileSync('release/notes.md','utf8').trim();
  assert(notes);
  const files = {};
  for (const ext of ['.html','.self-extract.html']) {
    const name = 'passage-counter-'+tag+ext;
    files[name] = readFileSync('release/'+name);
    assert(files[name].length > 0);
  }
  async function request(method, path, {optional, json, upload}={}) {
    const host = upload ? 'uploads.github.com' : 'api.github.com';
    const result = await fetch('https://'+host+'/repos/'+repo+'/'+path, {
      method, redirect:'error', headers:{Authorization:'Bearer '+token, Accept:'application/vnd.github+json',
        'Content-Type': upload ? 'text/html' : 'application/json', 'X-GitHub-Api-Version':'2022-11-28'},
      body:upload ?? (json && JSON.stringify(json))
    });
    if (optional && result.status===404) return null;
    assert(result.ok, 'GitHub '+method+' '+path+': HTTP '+result.status+' '+(result.ok?'':await result.text()));
    return result.json();
  }
  console.log(await publish({request,tag,sha,files,notes}));
}
