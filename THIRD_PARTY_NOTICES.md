# Third-party notices — Passage Counter 1.3.2

## MediaPipe Tasks Vision

This HTML embeds selected files from [`@mediapipe/tasks-vision@1.5.0`](https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-1.5.0.tgz) (Apache-2.0). The upstream [LICENSE](licenses/bundled/MediaPipe-LICENSE.txt) and [NOTICE](licenses/bundled/MediaPipe-NOTICE.txt) are included in Help → App information. The model [Apache license](licenses/Apache-2.0.txt) and the Eigen reference notices in `licenses/` are also available in Help.

- npm archive SHA-256 `a7c5ae711487d0d68b30d8d725d8fd468f89b3573a80d37d22879cab57db1350`
- SIMD WASM SHA-256 `19a52123f13011bc106556d5c40f5deda922e01220ebb9acca9b2c7292bd0122`
- JavaScript loader SHA-256 `67b4ad679449712b3711f2979a580f893980e05e6ccec74c89149094387ed8b4`

Browser Kitty modified `vision_bundle.mjs` to remove the usage logger and the source map reference. A modification notice precedes the embedded module. The original notices describe the upstream SDK. The WASM, loader and model are unmodified. Both HTML variants read local Blob URLs and prohibit external network connections through CSP.

The package NOTICE lists Eigen and its [source repository](https://eigen.googlesource.com/mirror/). The [source referenced by the MediaPipe workspace](https://eigen.googlesource.com/mirror/+/ea13a98decd497a8c5588fb5de71b57bcf10d864) is available as a [download](https://gitlab.com/libeigen/eigen/-/archive/ea13a98decd497a8c5588fb5de71b57bcf10d864/eigen-ea13a98decd497a8c5588fb5de71b57bcf10d864.tar.gz). The precise source, patches and exhaustive transitive notice mapping for the compiled npm WASM remain **UNVERIFIED**. The owner approved only the reviewed 1.5.0 files and the unchanged model for this release on 2026-12-25. See the [decision record](docs/release-gates.v1.3.2.json). See [the comparison, hashes and limits](docs/MEDIAPIPE_1.5.0.md).

## EfficientDet-Lite0 (int8) person detection model

**2026-10-13 authoritative update:** The previous "UNVERIFIED" model-binary status below was written before an explicit upstream licensing statement was found. [MediaPipe maintainer schmidt-sebastian](https://github.com/google-ai-edge/mediapipe/issues/6355#issuecomment-5997480830) says MediaPipe source **and models** are Apache 2.0 unless otherwise noted. [MediaPipe Object Detection team](https://github.com/google-ai-edge/mediapipe/issues/4906#issuecomment-1778649604) confirms Apache 2.0 commercial use for object models. The official EfficientDet-Lite0 int8 guide lists the exact model without a separate exception. We therefore document this model as **Apache-2.0 based on the upstream default grant**, with license text embedded in the HTML. The blank TFLite metadata is not evidence of an exception. [Expanded provenance and comparison](docs/EFFICIENTDET_MODEL_LICENSE_2026-10-13.md).

- Exact source: https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite
- Official task/model documentation: https://developers.google.com/edge/mediapipe/solutions/vision/object_detector
- Model SHA-256: `0720bf247bd76e6594ea28fa9c6f7c5242be774818997dbbeffc4da460c723bb`
- Local config declares **Apache-2.0 with exact upstream maintainer-policy evidence links**; this is not inferred merely from the runtime code license.

## Application code

Passage Counter application code is distributed under the [MIT License](LICENSE). Third-party components retain their own licenses and notices.
