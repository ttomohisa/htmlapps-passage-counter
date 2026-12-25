# Tasks Vision 1.5.0 distribution review

Reviewed 2026-12-25 for Passage Counter 1.3.2. [Pinned inputs and output hashes](../src/mediapipe-distribution.json) · [Offline notices](../THIRD_PARTY_NOTICES.md)

## What is distributed

The SHA-512 integrity and SHA-256 of the [official npm archive](https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-1.5.0.tgz) match the dependency lock. The package declares Apache-2.0. Both standalone variants include the full package LICENSE and NOTICE in Help. The repository preserves the original bytes including mixed line endings. Help normalizes CRLF, trims boundary whitespace and HTML-escapes the text. The official NOTICE includes Eigen, its license information and a source URL. Older releases have separate records. See the [upstream response on notices](https://github.com/google-ai-edge/mediapipe/issues/6424#issuecomment-7806986649).

| File | SHA-256 |
| --- | --- |
| npm archive | `a7c5ae711487d0d68b30d8d725d8fd468f89b3573a80d37d22879cab57db1350` |
| Original LICENSE | `8707eef0533987efc5b155d64761eeb6e20793f50b9bd1a68dad1cf4719d0ed8` |
| Original NOTICE | `44210917e6f97ec62d50fdf5910325779fa61b3007cbeaf688476ebeffd043db` |
| Original vision_bundle.mjs | `841243fae6e875aabc14ee1578edb8ca3eb718aaa2914685dedb9ad198a5e43e` |
| Browser Kitty vision_bundle.mjs | `be11c8a17a3ac17beea230b31201ad75d6341f971f0a74e0ea9230c0c71c4206` |
| Unmodified SIMD loader | `67b4ad679449712b3711f2979a580f893980e05e6ccec74c89149094387ed8b4` |
| Unmodified SIMD WASM | `19a52123f13011bc106556d5c40f5deda922e01220ebb9acca9b2c7292bd0122` |

The build checks the input package before any change. [The local transformation](../scripts/mediapipe-runtime.ps1) removes construction of the optional usage logger, its queue, timer and endpoint. It fails on changed boundaries or an unexpected result. The build also removes the source map reference. The model is unchanged. Neither variant needs a remote service. `connect-src blob:` permits the in-memory loader to read its WASM.

## Comparison with the upstream release

1. Resolve [v1.5.0](https://github.com/google-ai-edge/mediapipe/releases/tag/v1.5.0) to [`e8d09278e6b868635011a1c95f2863772be20606`](https://github.com/google-ai-edge/mediapipe/tree/e8d09278e6b868635011a1c95f2863772be20606). Inspect [the WASM manifest](https://github.com/google-ai-edge/mediapipe/blob/e8d09278e6b868635011a1c95f2863772be20606/third_party/wasm_files.bzl).
2. Compare the npm `wasm/vision_wasm_internal.wasm` (13,793,926 bytes) with [the upstream artifact](https://storage.googleapis.com/mediapipe-assets/wasm/tasks/web/vision/wasm/vision_wasm_internal.wasm?generation=1797611731541255) (13,793,990 bytes, SHA-256 `5cace77055eff2c3a360792416e7bee38f5bf29489c2792019be8d051727c72f`). Both use the WebAssembly binary v1 header. Read the section ID and unsigned LEB128 length, then hash each section payload in order.
3. Ten of eleven sections are byte-identical, including the 12,528,816-byte Code payload (ID 10, SHA-256 `3ad450da9eda46264ad10cf17a738ec10395550aaf1a71a4fd2f752991b482e2`). The Data payload (ID 11) differs. The [tagged loader](https://storage.googleapis.com/mediapipe-assets/wasm/tasks/web/vision/wasm/vision_wasm_internal.js?generation=1797611732178572) matches npm after removing `// Build 1047722888` and substituting the npm WASM hash. Neither full WASM hash nor full loader hash matches.
4. The [workspace](https://github.com/google-ai-edge/mediapipe/blob/e8d09278e6b868635011a1c95f2863772be20606/WORKSPACE) identifies [Eigen `ea13a98decd497a8c5588fb5de71b57bcf10d864`](https://eigen.googlesource.com/mirror/+/ea13a98decd497a8c5588fb5de71b57bcf10d864). The [source archive](https://gitlab.com/libeigen/eigen/-/archive/ea13a98decd497a8c5588fb5de71b57bcf10d864/eigen-ea13a98decd497a8c5588fb5de71b57bcf10d864.tar.gz) matched the workspace SHA-256 `35c6126e246585d9cf6600b65471582c2701aae64b784a6fd19168a90cfc841e`. The npm NOTICE lists Eigen 3.3.90 and [the upstream mirror](https://eigen.googlesource.com/mirror/).

The matching code section helps correlate the artifacts. It does not identify all original files or patches used in the npm binary. The workspace archive is a reference and is **not verified as the exact corresponding source**. The completeness of transitive attributions in the compiled binary has not been independently established. See [MPL 2.0 section 3.2](https://www.mozilla.org/en-US/MPL/2.0/#distribution-of-executable-form) on source availability and [Apache 2.0 section 4](https://www.apache.org/licenses/LICENSE-2.0#redistribution) on redistribution. This record is not legal clearance.

## How to check a build

Run `scripts/check-powershell-syntax.ps1` and `scripts/check-repository.ps1`, then `node scripts/check-mediapipe-distribution.cjs`. The last command decompresses the actual embedded assets, compares the model and runtime hashes, decodes the notices in Help, and checks both policies. The self-extractor verification also compares the decompressed HTML byte for byte. To inspect downloaded files, pass the readable HTML and self-extractor paths as two arguments.

For [routine maintenance](LLM_WORKFLOW.md#mediapipe), reuse this evidence when the distribution check matches. App versions, build timestamps and UI changes alone require no new MediaPipe decision. Investigate changes to the SDK, model, notices, transformation, pinned source references or new upstream evidence. Never refresh review digests automatically. The app release decision is separate.

## Passage Counter release decision

- **LICENSE-MODEL** remains verified against the upstream EfficientDet policy and the exact model SHA-256. [Model review](EFFICIENTDET_MODEL_LICENSE_2026-10-13.md).
- **LICENSE-STANDALONE** has a new, explicit, risk-managed GO for this reviewed 1.5.0 distribution only. On 2026-12-25 the project owner accepted the residual provenance and notice-mapping uncertainty and delegated merge and publication after successful checks. The 0.10.35 exception remains historical. The [release ledger](release-gates.v1.3.2.json) records the scope and reassessment triggers.
- `node scripts/audit-compiled-runtime-licenses.mjs` independently downloads and verifies the published archive. `node scripts/audit-release.mjs` checks the actual application, its model, evidence, version, and approval scope.
- Synthetic camera/video and build verification do not establish physical-device reliability, field accuracy or 30-minute endurance. These checks remain [future work](FUTURE_WORK.md).
