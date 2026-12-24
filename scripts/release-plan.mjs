// Only an explicit, stable, increasing version is a release. No tag is ever moved.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync, writeFileSync, copyFileSync, mkdirSync, appendFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export function appVersion(config) {
  assert.equal(config.slug, 'passage-counter', 'Unexpected app identity');
  assert.equal(typeof config.version, 'string');
  assert.match(config.version, /^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}$/, 'Expected a stable X.Y.Z version');
  return config.version;
}
export function isBump(before, after) {
  for (let n = 0; n < 3; n++) {
    const a = BigInt(before.split('.')[n]), b = BigInt(after.split('.')[n]);
    assert(b >= a, 'Refusing a version decrease');
    if (b > a) return true;
  }
  return false;
}
export function releaseNotes(changelog, version) {
  const sections = changelog.replace(/\r\n/g, '\n').split(/^## /m).slice(1);
  const matches = sections.filter(s => s.split('\n', 1)[0].match(/^\[([^\]]+)\](?:\s.*)?$/)?.[1] === version);
  assert.equal(matches.length, 1, 'Expected exactly one changelog section for '+version);
  const body = matches[0].split('\n').slice(1).join('\n').trim();
  assert(body, 'Empty release notes');
  return body;
}
const read = path => readFileSync(path, 'utf8');
const git = (...args) => execFileSync('git', args, {encoding:'utf8'}).trim();
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const v = appVersion(JSON.parse(read('app.config.json'))), tag = 'v'+v;
  if (process.argv[2] === 'package') {
    const notes = releaseNotes(read('CHANGELOG.md'), v);
    mkdirSync('release', {recursive:true});
    for (const suffix of ['.html', '.self-extract.html'])
      copyFileSync('dist/index'+suffix, 'release/passage-counter-'+tag+suffix);
    writeFileSync('release/notes.md', notes+'\n');
  } else if (process.argv[2] === 'plan') {
    const event = process.env.GITHUB_EVENT_NAME;
    let publish = false;
    if (event !== 'pull_request') {
      assert(['push', 'workflow_dispatch'].includes(event));
      assert.equal(process.env.GITHUB_REF, 'refs/heads/main');
      const sha = process.env.GITHUB_SHA, payload = JSON.parse(read(process.env.GITHUB_EVENT_PATH));
      assert.match(sha, /^[0-9a-f]{40}$/);
      assert.equal(git('rev-parse', 'HEAD'), sha, 'Checkout does not match the event commit');
      // A manual recovery on a later, same-version main commit must not mint a tag.
      const before = event === 'push' ? payload.before : git('rev-parse', sha+'^1');
      assert.match(before, /^[0-9a-f]{40}$/);
      git('merge-base', '--is-ancestor', before, sha);
      const previous = appVersion(JSON.parse(git('show', before+':app.config.json')));
      publish = isBump(previous, v);
    }
    appendFileSync(process.env.GITHUB_OUTPUT, 'tag='+tag+'\npublish='+publish+'\n');
  } else throw new Error('Expected plan or package');
}
