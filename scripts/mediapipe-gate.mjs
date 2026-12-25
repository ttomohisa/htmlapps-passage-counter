// Reuse only the MediaPipe evidence. The current app release needs its own
// decision and other checks. Never fall back to a previous release's GO.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { appVersion, isBump } from './release-plan.mjs';
import inputs from './mediapipe-inputs.cjs';

const reviewedIn = '1.3.2';
const id = 'LICENSE-STANDALONE';
const previous = JSON.parse(readFileSync(new URL(
  '../docs/release-gates.v' + reviewedIn + '.json', import.meta.url), 'utf8'));

function uniqueGate(ledger) {
  const matches = ledger.gates.filter(g => g.id === id);
  assert.equal(matches.length, 1, 'Expected exactly one ' + id + ' entry');
  return matches[0];
}

export function resolveVisionGate(current, app) {
  const version = appVersion(app);
  assert.equal(current.version, version, 'Use the app release record for this version');
  assert.equal(current.decision, 'GO', 'The current release has its own decision');
  assert.equal(current.reviewProtocol, previous.reviewProtocol, 'Review protocol changed');
  const gate = uniqueGate(current);
  if (version !== reviewedIn) {
    assert(isBump(reviewedIn, version));
    assert.deepEqual(gate, { id, reviewedIn },
      'For unchanged components reference the review with { "id": "LICENSE-STANDALONE", "reviewedIn": "' +
      reviewedIn + '" }. Do not copy an old acceptance into a new release.');
  }

  const { review, modelSha } = inputs.checkInputs();
  const accepted = uniqueGate(previous);
  assert.equal(previous.version, reviewedIn);
  assert.equal(previous.decision, 'GO');
  assert.equal(previous.reviewProtocol, 'docs/MEDIAPIPE_' + review.version + '.md');
  if (version === reviewedIn) {
    assert.deepEqual(gate, accepted);
    assert.equal(current.assessedAt, previous.assessedAt);
  }
  assert.equal(accepted.status, 'risk_accepted');
  assert.equal(accepted.severity, 'release_exception');
  assert.equal(accepted.releaseAcceptance?.notLegalClearance, true);
  assert.match(previous.assessedAt, /^\d{4}-\d\d-\d\d$/);
  assert.equal(accepted.releaseAcceptance.date, previous.assessedAt);
  assert(accepted.releaseAcceptance.distributionScope.includes('Passage Counter v' + reviewedIn));
  assert(accepted.residualRisk?.includes('NOT verified corresponding source'));
  assert.equal(review.exactCorrespondingSourceVerified, false);
  assert.equal(review.completeBinaryThirdPartyNoticeSetVerified, false);

  const [module, loader, wasm] = review.assets;
  const expected = {
    expectedPackageVersion: review.version,
    expectedNpmTarballSha256: review.tarballSha256,
    expectedModuleSha256: module.sha256,
    expectedModifiedModuleSha256: review.embeddedModuleSha256,
    expectedLoaderSha256: loader.sha256,
    expectedWasmSha256: wasm.sha256,
    expectedWasmBytes: wasm.bytes,
    expectedModelSha256: modelSha,
    expectedLicenseSha256: review.documents.LICENSE.sha256,
    expectedNoticeSha256: review.documents.NOTICE.sha256,
    expectedTaggedBazelWasmSha256: review.upstream.wasmSha256,
    expectedCodeSectionSha256: review.upstream.codeSectionSha256
  };
  for (const [field, value] of Object.entries(expected)) {
    assert.equal(accepted[field], value, 'MediaPipe evidence differs: ' + field);
  }
  return { accepted, reviewedIn, review };
}
