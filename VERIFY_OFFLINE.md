# Single-HTML and offline verification

This SIMD-only experimental HTML includes the complete AI model, JavaScript module, SIMD WASM and its loader, and all runtime JS/CSS; non-SIMD WASM and loader must be absent.

1. Run \`scripts/check-powershell-syntax.ps1\` and \`scripts/check-repository.ps1\`.
2. Verify that the embedded asset manifest has `mediapipe/module`, `mediapipe/simd-loader`, `mediapipe/simd-wasm` and `person-model/tflite` but **not** `mediapipe/baseline-wasm` or `mediapipe/baseline-loader`.
3. Confirm the model SHA-256 against \`model.config.json\` and the npm SHA-256 against \`dependencies.lock.json\`.
4. Confirm \`dist/index.html\` and \`passage-counter.html\` are byte-identical; self-extract restores the readable file.
5. Run the SIMD-only experiment CI. It uses fake Chrome camera inference, two `file://` HTML formats, a no-SIMD browser simulation (blocking camera before permission), tracking/ledger/CSV/i18n checks, and asserts no runtime external HTTP.
6. Independently verify Android Chrome / iOS Safari on real devices; measure CPU, heat and startup. Unsupported browsers cannot use this SIMD-only build.
7. The v0.4.0 browser CI should also test: IndexedDB session/events persistence across reload, recovery stopped after a crash, a missing coverage interval, 5/15/60 minute aggregation, CSV summary/events/intervals, confirmed deletion, and an IndexedDB-unavailable client retaining memory/CSV rescue.
8. In v0.5.0, test true browser-decodable local videos with file picker and drag/drop, preview, seek/reanalysis confirmation, sourceTimeMs CSV, EOF finish, saved session reload without file bytes, unsupported file/error, camera regression, and `file://` playback. Inspect IndexedDB and confirm it contains **no movie bytes or Blob URL**, while output events include numeric video time.
9. For v0.6.0, validate that the shared Browser Kitty header/hero matches PDF Fill & Sign and Wi-Fi Share structurally, the header favicon and brand SVG URI match, EN/JA toggling preserves every control, and the local-processing badge is factually supported by zero-runtime-HTTP assertions. Run header geometry checks at 320/360/390/820/1280px and save bilingual PC/mobile screenshots.
10. Run `scripts/test-performance.mjs` and `scripts/smoke-endurance.mjs`. The latter runs 20 seconds with synthetic Chrome camera, captures diagnostic JS heap and fps, checks IndexedDB checkpoint, tab background/foreground and rotation. Never promote this to a physical-device 30-minute endurance result.
11. For Cloudflare PR #5, confirm the Preview URL in the PR comment resolves HTTP 200 and contains the latest v0.5.0 source; workflow checks use the current branch SHA, not a guessed URL.
12. In browser devtools, verify **zero external network requests** from model initialization through counting and export, except the original HTML page load when hosted. Retest with network disabled and a cold cache.

\`connect-src blob:\` grants only local WASM Blob reads; it must not be broadened to \`https:\`, \`http:\`, \`*\` or external hosts. A static scan is not proof of zero runtime requests.

13. For v0.7.0, run the Windows Chrome/Edge dual-CSP integration gate and fresh-context offline file-open checks via `scripts/smoke-v07-integration.mjs`. The browser's simulated camera does not prove phone or physical-camera compatibility; see `docs/ADR-006-INTEGRATION-AND-COMPATIBILITY.md` for the required Android/iOS/manual tests and evidence matrix.

14. For v0.8.0, run `node scripts/test-accuracy-evaluator.mjs` and `node scripts/evaluate-accuracy.mjs examples/accuracy/synthetic-manifest.json --json=dist/accuracy-example.json`. The synthetic fixture **MUST NOT** satisfy the 100+ independently labeled real-event requirement. Verify the exact uploaded SVG via `scripts/smoke-header.mjs`, the no-border Wi-Fi Share Help action, and offline `scripts/smoke-annotation.mjs` with zero HTTP. Use `docs/ADR-007-ACCURACY-EVALUATION.md` for evidence collection; neither the annotation helper nor synthetic score closes actual device/accuracy gates.

15. v0.9.0 release preparation: generate Japanese/English desktop and mobile screenshots from the built HTML via `node scripts/capture-release-screenshots.mjs`, then run `node scripts/audit-release.mjs`. This validates PNG dimensions, version/icon/hash integrity, CSV and manifest, and emits `dist/release-audit.json`. A successful automated audit does **NOT** override any open field, mobile or model-license hard gate. See `docs/RELEASE_READINESS_v0.9.0.md`.

16. v0.10.0 interaction/UI: run `node scripts/test-line-interaction.mjs` for rigid line-body/endpoint hit testing, then `node scripts/smoke-v010-ui.mjs` against the **actual generated single HTML** with real embedded-model initialization and browser-dispatched mouse/touch/keyboard gestures. Confirm the video stage permits mobile vertical page scrolling outside the line, and camera mode setup test is invalidated when the line moves. Preserve all prior video, CSV and privacy checks. Release decision remains No-Go in `docs/RELEASE_READINESS_v0.10.0.md`.

17. v1.0.0 final UI/Help: run node scripts/smoke-help-v1.mjs after the generated standalone build. It checks the real HTML's help header X, Japanese/English content, internal scrolling, locked/restored background and focus, Escape and backdrop at 320x568 through 1280px. It also compares the header container/body edges and horizontal gutters across viewport widths. The full CI repeats camera, local video, crash recovery, CSV and outbound HTTP zero.
18. Stable v1.0.0 must not be published solely because automatic checks pass. Review the independent real crossing, physical 30-minute device and exact model license gates in docs/RELEASE_READINESS_v1.0.0.md. No factual field evidence has been supplied in this candidate.

## Count visibility and recovery guidance (v1.3.1)

Run `node scripts/smoke-count-view.mjs` and `node scripts/smoke-help-v1.mjs` after building. Check both HTML editions. At a width of 320 pixels, pause in Counts only, apply a correction and resume. Check the heading, timer, direction totals and correction buttons. The layout test measures three through nine digits without adding events. In both languages open the Help topics on direction names, review, video-position CSV and unsaved counts.

## Local record reliability and optional video review/time basis (v1.3.0)

Use a disposable browser profile and synthetic media. Force a transient IndexedDB write failure while counting, make corrections and Undo, then restore writes. Wait for the retry and verify that the complete ordered event history and matching session totals survive reload; the warning must not disappear because of a partial save. A persistent failure must keep CSV rescue available and warn before switching; an explicitly deleted record must not be recreated by pending writes. Restore an older schema-1 record, change its direction labels and check that the original event CSV labels survive and new events use their own labels. An intentionally mismatched saved total and surviving history must show a warning and permit review/export without silently repairing or overwriting it.

For a finished synthetic video, open Review video and events, select an event, seek and play/pause. The session's events, correction timestamps and summary must remain unchanged; neither the worker nor the camera should start for review. Restore the finished record after reload, explicitly choose its original file, and test duration mismatch, same-length identity warning, missing original duration, invalid file, cancellation and repeated open/close. Counts-only must not reveal footage until the operator asks.

In a video session select the video-position time basis, test records on bucket boundaries, at the known end of the recording, missing positions, and Undo of a correction at a different position. The separate video-position CSV must agree with the full event totals including the unknown row, without invented coverage data. The original time-buckets CSV and three-file ZIP must remain analysis-time exports on either axis. Repeat with normal and packed HTML files offline; check no external requests, records surviving reload, JA/EN and 320px layout. Synthetic results only validate the app's record/inspection behavior, not actual field performance.

## Source and model setup (v1.2.0)

Test both generated HTML files offline. Start a camera, cancel before granting permission, then grant the pending request: no live track should remain and counting must not start. In a fresh run, cancel after the track opens. Select a local video, cancel its preparation and reselect the **same file** without a page reload. Also retry after a model-start failure. Check the source, model and compatibility messages in Japanese and English, including at 320px. No request should leave the device.

On a browser with the worker path, check that Help and Cancel can be used while the detector starts. Test the compatibility path separately: the notice should appear before the synchronous work, but it does not promise the UI stays responsive throughout that work. Neither a simulated camera nor CPU throttling establishes performance on a physical phone.

Inject a detector error or withhold a worker frame reply during counting, including Counts only. Confirm that the source stops, the current counts and exports remain accessible, and the gap begins at the failed frame request, not only at the timeout. Check the localized recovery instructions, and ensure the old detector cannot resume. Camera counting requires fresh setup and a new setup check; video requires file selection and a new analysis. A fixture-induced runtime failure tests recovery, not field reliability.

## Counts-only check (v1.2.0)

Open each generated HTML directly from disk, with the browser offline and network logging enabled. Start a local video session. Select **Counts only**, pause, make one correction, then Undo. Verify the two totals, elapsed time and missing/paused duration agree with the normal workspace when **Show preview** returns to it. Toggling the view must not reset or resume the session; finishing a masked video must not reveal its last frame. A reload or saved-session restore must open the usual workspace without starting a camera.

With an explicitly authorized camera (or simulated capture), pause counting in the dedicated view and check that **Camera on** and **Stop camera** remain visible. Stop the camera and confirm the track ends. Repeat at phone width and by keyboard, including while a correction notice is showing; the notice must not cover Stop or Show preview. Switching away from the tab while counting still creates an interruption. The view adds no external requests, stored footage, or columns to CSV exports.

## MediaPipe 1.5.0 in both distributions

1. Build from the pinned archive. Run `node scripts/check-mediapipe-distribution.cjs` to compare the actual embedded bytes, notices and CSPs.
2. Disconnect the network. Open the readable and compressed HTML separately. In Japanese and English, open Help → App information → Bundled licenses and credits. Expand the 1.5.0 LICENSE and NOTICE. Confirm the text scrolls on a narrow screen, includes the Eigen source reference and can be closed.
3. Load a local test video containing a person. Verify inference and export, including after decompression. Reject CSP violations, remote requests, a missing final result or an empty output. A visible start page alone cannot establish inference readiness.
4. With a test camera, verify start, recognition, stop and track shutdown. Do not treat synthetic inputs as field-accuracy or endurance evidence.
