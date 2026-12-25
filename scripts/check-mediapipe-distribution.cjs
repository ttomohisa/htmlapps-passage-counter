'use strict';
// Inspect the delivery artifact independently of the PowerShell encoder.
// No npm install, external requests, or execution of the embedded JavaScript.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { gunzipSync } = require('node:zlib');
const { resolve } = require('node:path');
const root = resolve(__dirname, '..');
const load = name => readFileSync(resolve(root, name));
const json = name => JSON.parse(load(name).toString().replace(/^\uFEFF/, ''));
const hash = data => createHash('sha256').update(data).digest('hex');
const review = json('src/mediapipe-distribution.json');
// Stop a routine version/hash refresh from silently carrying forward a review.
assert.equal(hash(JSON.stringify(review)), '4a63865e369152a0b8e555c99836a1d4049a1c02b0a61d1149c7de573c38469b',
  'Review npm, upstream, notices, privacy and source evidence before changing the distribution');
const config = json('app.config.json');
const html = load(process.argv[2] || config.build.output).toString();
const wrapper = load(process.argv[3] || config.build.selfExtract.output).toString();
for (const page of [html, wrapper]) {
  const meta = page.match(/<meta\b[^>]*http-equiv="Content-Security-Policy"[^>]*>/i)?.[0];
  const policy = meta?.match(/\bcontent="([^"]+)"/i)?.[1];
  assert(policy && /(?:^|;)\s*connect-src blob:\s*(?:;|$)/.test(policy), 'Allow only local blob reads');
  assert(/script-src [^;]*'wasm-unsafe-eval'/.test(policy) && !policy.includes("'unsafe-eval'"),
    'The model needs WebAssembly, not general JS evaluation');
}

const encoded = html.match(/const assetBundle\s*=\s*(\{[^\r\n]+\});/);
assert(encoded, 'Missing assetBundle');
const { dependencies } = JSON.parse(encoded[1]);
const [runtimeId, loaderKey, wasmKey, modelId, modelKey, modelSha] = ['mediapipe', 'simd-loader', 'simd-wasm', 'person-model', 'tflite', '0720bf247bd76e6594ea28fa9c6f7c5242be774818997dbbeffc4da460c723bb'];
const { assets, package: pkg, version } = dependencies[runtimeId];
assert.equal(pkg, review.package);
assert.equal(version, review.version);
assert.deepEqual(Object.keys(assets).sort(), ['module', loaderKey, wasmKey].sort());
function checkBytes(entry, expected, label) {
  const stored = Buffer.from(entry.base64, 'base64');
  assert.equal(stored.length, entry.storedBytes, label);
  assert(['gzip', 'none'].includes(entry.compression), label);
  const bytes = entry.compression === 'gzip' ? gunzipSync(stored) : stored;
  assert.equal(bytes.length, entry.originalBytes, label);
  assert.equal(hash(bytes), expected, label + ' digest differs from review');
  return bytes;
}
const js = checkBytes(assets.module, review.embeddedModuleSha256, 'Modified module').toString();
assert(js.startsWith('/* Modified by Browser Kitty:') && !/odml\.pa\.googleapis\.com|setInterval\(|sourceMappingURL=/.test(js),
  'Missing modification notice or unexpected telemetry/source map');
checkBytes(assets[loaderKey], review.assets.find(x => x.path.endsWith('.js')).sha256, 'Loader');
checkBytes(assets[wasmKey], review.assets.find(x => x.path.endsWith('.wasm')).sha256, 'SIMD WASM');
checkBytes(dependencies[modelId].assets[modelKey], modelSha, 'Model');

const entities = { amp: '&', quot: '"', lt: '<', gt: '>' };
function decode(body) {
  return body.replace(/&(amp|lt|gt|quot|#\d+);/g, (_, part) =>
    part.startsWith('#') ? String.fromCodePoint(Number(part.slice(1))) : entities[part]);
}
for (const [name, doc] of Object.entries(review.documents)) {
  const bytes = load(doc.file);
  assert.equal(hash(bytes), doc.sha256, name + ' must match original package bytes');
  const marker = '<summary>' + pkg + ' ' + version + ' — ' + name + '</summary><pre>';
  const start = html.indexOf(marker);
  assert(start >= 0 && html.indexOf(marker, start + 1) < 0, 'Missing or duplicate ' + name);
  const end = html.indexOf('</pre>', start);
  assert(end > start, 'Unclosed ' + name);
  const text = decode(html.slice(start + marker.length, end)).replace(/\r\n/g, '\n');
  assert.equal(hash(text), hash(bytes.toString().replace(/\r\n/g, '\n').trim()), 'Incorrect Help ' + name);
}
console.log('[vision] Verified embedded JS, loader, WASM, model, offline LICENSE/NOTICE and both CSPs');
