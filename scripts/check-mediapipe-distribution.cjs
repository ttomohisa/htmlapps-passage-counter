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
const { checkInputs } = require('./mediapipe-inputs.cjs');

function verifyDistribution(args = []) {
  const { review, runtimeId, loaderKey, wasmKey, modelId, modelKey, modelSha } = checkInputs();
  if (args.length === 1 && args[0] === '--inputs') {
    console.log('[vision] INPUTS MATCH ' + review.version + ' — 設定・モデル指定・通知が記録と一致。配布HTMLは未検査です。');
    return;
  }
  assert(args.length === 0 || args.length === 2, 'Usage: node scripts/check-mediapipe-distribution.cjs [--inputs | readable.html wrapper.html]');
  const config = json('app.config.json');
  const readable = load(args[0] || config.build.output);
  const html = readable.toString();
  const wrapper = load(args[1] || config.build.selfExtract.output).toString();
  for (const page of [html, wrapper]) {
    const meta = page.match(/<meta\b[^>]*http-equiv="Content-Security-Policy"[^>]*>/i)?.[0];
    const policy = meta?.match(/\bcontent="([^"]+)"/i)?.[1];
    assert(policy && /(?:^|;)\s*connect-src blob:\s*(?:;|$)/.test(policy), 'Allow only local blob reads');
    assert(/script-src [^;]*'wasm-unsafe-eval'/.test(policy) && !policy.includes("'unsafe-eval'"),
      'The model needs WebAssembly, not general JS evaluation');
  }

  const payload = wrapper.match(/<script id="self-extract-payload" type="application\/octet-stream">([A-Za-z0-9+/=\r\n]+)<\/script>/);
  const marker = 'id="self-extract-payload"';
  assert(payload && wrapper.indexOf(marker) === wrapper.lastIndexOf(marker), 'Missing or duplicate self-extract payload');
  let restored;
  try {
    restored = gunzipSync(Buffer.from(payload[1], 'base64'), { maxOutputLength: readable.length });
  } catch (error) {
    throw new Error('Cannot restore the self-extract payload. Check the file pair.', { cause: error });
  }
  assert(restored.equals(readable), 'Self-extract payload differs from the readable HTML. Check the file pair.');
  const encoded = html.match(/const assetBundle\s*=\s*(\{[^\r\n]+\});/);
  assert(encoded, 'Missing assetBundle');
  const { dependencies } = JSON.parse(encoded[1]);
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
  console.log('[vision] DISTRIBUTION MATCH ' + version + ' — MediaPipe 本体・モデル・通知・通信制限が一致。MediaPipe の再承認は不要です。');
}

module.exports = { verifyDistribution };
if (require.main === module) {
  try { verifyDistribution(process.argv.slice(2)); }
  catch (error) {
    console.error('[vision] ' + error.message);
    process.exitCode = 1;
  }
}
