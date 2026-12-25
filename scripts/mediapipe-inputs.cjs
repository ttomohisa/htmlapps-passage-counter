'use strict';
// Compare component inputs only. No build, npm access, app version or release decision.
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const load = file => readFileSync(resolve(__dirname, '..', file));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

const runtimeId = 'mediapipe', loaderKey = 'simd-loader', wasmKey = 'simd-wasm';
const modelId = 'person-model', modelKey = 'tflite', modelVersion = '1';
const modelUrl = 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite';
const modelSha = '0720bf247bd76e6594ea28fa9c6f7c5242be774818997dbbeffc4da460c723bb';
const getModel = json => json('model.config.json');

// This is the existing reviewed manifest pin. A lock refresh cannot replace it.
const reviewDigest = '4a63865e369152a0b8e555c99836a1d4049a1c02b0a61d1149c7de573c38469b';
function checkInputs(read = load) {
  const problems = new Set();
  function expect(ok, label) { if (!ok) problems.add(label); }
  function bytes(file) {
    try { return read(file); }
    catch (error) { problems.add(file + ' (' + error.code + ')'); return Buffer.alloc(0); }
  }
  function json(file) {
    try { return JSON.parse(bytes(file).toString().replace(/^\uFEFF/, '')); }
    catch { problems.add(file); return {}; }
  }
  const review = json('src/mediapipe-distribution.json');
  expect(hash(JSON.stringify(review)) === reviewDigest, 'src/mediapipe-distribution.json (review)');
  const deps = json('dependencies.json');
  const lock = json('dependencies.lock.json');
  for (const [data, file] of [[deps, 'dependencies.json'], [lock, 'dependencies.lock.json']]) {
    const matching = (data.dependencies || []).filter(d => d.id === runtimeId || d.package === review.package);
    const entry = matching[0];
    expect(matching.length === 1 && entry.id === runtimeId &&
      entry.package === review.package && entry.version === review.version, file + ' (SDK)');
    if (data === lock) {
      expect(entry?.tarballSha256 === review.tarballSha256, file + ' (archive)');
    } else {
      const keys = ['module', loaderKey, wasmKey];
      expect(entry?.license === 'Apache-2.0' && entry.assets?.length === keys.length &&
        keys.every((key, i) => entry.assets.some(a => a.key === key && a.path === review.assets?.[i]?.path &&
          (key !== 'module' || a.stripSourceMapComment === true))), file + ' (license or assets)');
    }
  }
  const model = getModel(json, deps);
  expect(model?.id === modelId && model.license === 'Apache-2.0' && model.version === modelVersion &&
    model.url === modelUrl && model.sha256 === modelSha, 'model (source, license, version or SHA-256)');

  const about = json('src/app-info.json');
  const component = review.package + ' ' + review.version;
  const sources = (about.sources || []).filter(x => x.component === component);
  expect(about.includeNotices === true && sources.length === 1 && sources[0].sha256 === review.tarballSha256,
    'src/app-info.json (source)');
  for (const name of ['LICENSE', 'NOTICE']) {
    const file = 'licenses/bundled/MediaPipe-' + name + '.txt';
    const raw = bytes(file);
    const original = review.documents?.[name];
    const bundled = (about.bundled || []).filter(x => x.file === file);
    expect(original?.file === file && original.sha256 === hash(raw), file);
    expect(bundled.length === 1 && bundled[0].name === component + ' — ' + name &&
      bundled[0].sha256 === hash(raw.toString().replace(/\r\n/g, '\n').trim()), 'src/app-info.json (' + name + ')');
  }
  if (problems.size) throw new Error('MediaPipe inputs differ: ' + [...problems].join(', ') +
    '. Check the diff first. Do not refresh review hashes to clear a mismatch.');
  return { review, runtimeId, loaderKey, wasmKey, modelId, modelKey, modelSha };
}

module.exports = { checkInputs };
