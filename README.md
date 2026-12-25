# Passage Counter

[![GitHub Pages](https://github.com/ttomohisa/htmlapps-passage-counter/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/ttomohisa/htmlapps-passage-counter/actions/workflows/deploy-pages.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Single HTML](https://img.shields.io/badge/distribution-single%20HTML-16624f)](https://github.com/ttomohisa/htmlapps-passage-counter/actions/workflows/build-standalone.yml)

[日本語版 README](README.ja.md)

Passage Counter is a Browser Kitty tool for counting **person-crossing events in two directions (A→B and B→A)**, using a live fixed camera or a video already on the device. It is delivered as one HTML file and does not require an account, installation or video uploads.

## Live demo

### [Open Passage Counter on GitHub Pages](https://ttomohisa.github.io/htmlapps-passage-counter/)

GitHub Pages deploys from `main`. Check the version under **About this app** and current deployment status when checking a specific release.

Opening the hosted page downloads its HTML. Once loaded, person detection, camera frames and selected videos are processed locally on the device, not uploaded to a server.

![Passage Counter desktop, English](assets/screenshot-en.png)

![Passage Counter mobile, English](assets/screenshot-mobile-en.png)

The screenshots show a local sample video and an actual +1 manual correction made with the app button. They do not demonstrate real-person counting accuracy. [Screenshot provenance](assets/SCREENSHOTS.md)

## Features

- **Two-direction crossing counts** — A→B and B→A totals for passages across a line. They are crossing events, not the number of distinct people.
- **Drag the actual line** — Drag its middle to move the complete line without changing its angle/length. Drag either white endpoint to rotate or resize it; reverse the A/B direction when needed.
- **Live camera or local video** — Count with a fixed camera, or select a browser-decodable file from the device. Neither mode requires an upload.
- **30-second camera setup check** — Verify that crossings are recognized in the expected direction before real measurement. Trial events do not affect totals. Local video does not need this step.
- **Direct correction and Undo** — Use −1/+1 in the corner of each direction tile. Undo the latest manual change beside the total. The event history distinguishes automatic counts from manual adjustments.
- **CSV and time buckets** — Events, session summary and 5/15/60-minute analysis-time buckets with coverage, plus an optional CSV grouped by position in the video.
- **Saved sessions and recovery** — Store session records in browser IndexedDB. Review interrupted sessions without silently restarting the camera or reloading source video.
- **Self-contained, on-device AI** — Bundled EfficientDet-Lite0 int8 detector, MediaPipe runtime and SIMD WASM. No runtime model/CDN download or remote inference API.

## Quick start

### Use the web version

Open [GitHub Pages](https://ttomohisa.github.io/htmlapps-passage-counter/). No account or extension is required. Your browser may ask for camera permission when you select Start camera.

### Use a downloaded HTML

Save **dist/index.html** from a GitHub Actions build artifact, or build it yourself as described below. The generated standalone file embeds all JavaScript, WASM and model data. It can run without a network connection after downloading it.

Whether a camera can be opened directly from a local file depends on browser permissions. Use the HTTPS-hosted version when a browser restricts local-file camera access. Physical iOS/Android performance and long-term stability are not yet validated.

### Build from source

1. Download or clone this repository.
2. In Windows PowerShell, run the commands below from the repository root.
3. On the first build, the scripts download the pinned MediaPipe package and detector model **at build time**, verifying their SHA-256 hashes.
4. Use the generated **dist/index.html** or **dist/index.self-extract.html**.

    ./scripts/check-powershell-syntax.ps1
    ./scripts/check-repository.ps1

Both are self-contained HTML files. The build also creates **passage-counter.html** as a root-level copy of the readable version. Building requires Windows PowerShell and tar.exe; using the finished HTML requires neither.

## How to use

Choose **Camera** or **Local video** at the top. On a phone, the same file can also be selected with **Choose from files**. Drag the line or either endpoint to place it; a highlight shows which part you are holding. With the preview focused, the arrow keys move the entire line (hold Shift for a larger step).

The source controls show whether the app is waiting for camera permission, opening a video or preparing the built-in model. No crossings are counted yet. **Cancel setup** also stops an open camera. To try again, start the camera or select the video again. In compatibility mode, controls may respond slowly for a moment while the model starts.

On desktop, the tally scrolls with the page when settings and exports are open, so it never covers the records below. During a focused live session the tally stays beside the preview. On a narrow screen, use the bottom bar for counting controls. Help follows the same layout: it points to the file picker or drop area, the correction controls and the way to open records that you see on screen.

**How to use & notes → About this app** lists the version, MIT license and actual UTC build time, including offline. Close Help with ×, Escape or a click outside it.

1. **Choose a source.** Fix your camera in position and select Start camera, or select Local video and choose a file from your device.
2. **Position the counting line.** Drag the line itself to translate it; adjust length and angle with the end circles. Reverse A/B if necessary.
3. **Verify the setup (camera mode only).** Run the 30-second check to confirm that detection and direction make sense. Trial events are excluded from the actual count. Moving the line requires another check.
4. **Start counting.** Select Start counting to collect A→B and B→A crossing events. Local-video analysis starts from the beginning and stops at the end of the clip.
5. **Correct mistakes.** Use the tile's −1/+1 controls for missed or extra events, and Undo beside the total for the last manual correction.
6. **Pause, finish and export.** Save Events CSV, Summary CSV and Time buckets CSV when needed.

### Counts only

Direction totals fit on one line through nine digits on phones as narrow as 320 pixels. When you resume in Counts only, the count heading and elapsed time stay clear of the status bar. Open Help for steps to recover unsaved counts, reconnect a recording or export intervals by video position.

During a session, select **Counts only** above the preview to show the two direction totals without displaying the footage. The source and counting state remain visible. A live camera stays on when counts are paused; **Stop camera** or **Finish** stops it. Corrections, Undo, duration and missing coverage use the same session.

**Show preview** returns to the video and setup without starting, resuming or resetting anything. Completing a local video does not reveal its last frame automatically. Reloads and restored sessions start in the usual workspace without automatic camera access. Leaving the tab still interrupts counting. If the preview is playing in picture-in-picture, close the floating video before entering Counts only.

![Counts only: paused local video with an Entry correction](assets/counts-only-en.png)

[Phone layout](assets/counts-only-mobile-en.png)

### Measurement and recovery

- Keep the page visible while counting. A hidden tab, camera interruption or device rotation can interrupt counting. Time that was not observed is recorded as **missing**, not as zero events.
- If detection fails, the camera or video closes and the counts collected so far remain available. A detection failure during counting produces missing coverage. To continue with the camera, reopen it and repeat the setup check. For video, export any results you need before choosing the file again for a new analysis.
- Existing session records can be reopened from Saved sessions. Videos and persistent person IDs are not saved, so cameras and original video sources never resume automatically after reload.
- If saving fails temporarily, unsaved events and counts remain together in memory and the app retries while the page stays open. A warning remains until the write succeeds. Export CSV before leaving or switching sessions if saving does not recover. If a previous saved total disagrees with its event history, the record opens with a warning and counts based on surviving events, for review and CSV export only; missing events cannot be reconstructed.
- Seeking an unfinished analysis or choosing Reanalyze from start requires confirmation before discarding counts and corrections. Finish a video count to inspect it without reanalysis. Video file bytes are not persisted to IndexedDB.
- Browser and origin storage are separate: a downloaded file, a hosted Preview and GitHub Pages do not automatically share saved records. Export any data you need to preserve.

### Review video and events

After finishing a video count, open **Review video and events** in the report. If you are using Counts only, first select Show preview. The current video is available while it remains open. For a saved finished session, select **Choose original video**. On a phone, **Choose from files** is also available. The app checks the duration when recorded, but matching lengths do not establish that two files are identical. Select the original recording yourself; older records without a saved duration need explicit confirmation. If the chosen video cannot be decoded or its duration is incompatible, the results remain intact.

Play or scrub the separate review player. Select a record in **Recorded event positions** (50 per page), then **Go to event** to pause at that event's recorded position or **3 s earlier** to pause up to three seconds before it. Events without a recorded video position are not listed. Playback is for inspection only: no model or camera is started, no detections or corrections are added, and changing the review position does not change the timestamps of any manual corrections you subsequently make with the existing counter. Close the review to release its video. [Review screen](assets/video-review-en.png)

### CSV formats

| Export | Contents |
| --- | --- |
| Events CSV | Automatic crossings, manual corrections and Undo, with timestamps, direction, direction label at the time of the event and deltas; local video includes source-media timestamps |
| Summary CSV | Automatic, manual and final totals by direction, duration, observed/paused/missing coverage |
| Time buckets CSV | Direction counts for 5/15/60-minute analysis-time buckets plus valid observation time and coverage |
| Video position CSV (video sessions only) | Counts grouped by 5/15/60 minutes from the beginning of the recording; a separate row for records whose position is unknown |

CSV uses UTF-8 with BOM. The export filename is configurable. Video files are not included in the CSV files. Renaming a direction does not rename previously recorded event labels. Each Undo keeps its own recorded label and the reference to the original correction. Earlier records without a stored event label use the literal A → B / B → A rather than guessing the former name.

### Video position and analysis time

For a video session, the timeline's **Time basis** lets you choose **Analysis time** (default) or **Video position**. The latter answers “when in the recording was this passage counted?” It lists only intervals with recorded events, not all intervals that were observed. No coverage or accuracy is inferred from an empty interval. Undo is assigned to the position of its original correction; individual interval totals can be negative. Records with unknown positions appear separately. The screen shows the latest 16 populated rows at most; **Save video position CSV** exports every row.

The separate `-video-intervals.csv` export has its own columns and no coverage-duration fields. The original analysis-time CSV and the three-file ZIP retain their existing format and meaning regardless of the selected time basis. [Video-position timeline](assets/video-position-en.png)

### Keyboard

| Shortcut | Action |
| --- | --- |
| Arrow keys when the counting line has focus | Move the whole line a small amount |
| Shift + arrow keys | Move the whole line a larger amount |
| Escape when Help is open | Close Help and restore the previous page scroll position |

The counting line is locked during the setup check and while counting is active.

## Development and GitHub Pages

This repository follows Browser Kitty's [htmlapps-template](https://github.com/ttomohisa/htmlapps-template)-style structure. **src/index.template.html** is the editable source; built HTML is not edited by hand.

    src/index.template.html
    app.config.json
    dependencies.json
    dependencies.lock.json
    model.config.json
    assets/favicon.svg
    assets/screenshot.png
    assets/screenshot-en.png
    assets/screenshot-mobile.png
    assets/screenshot-mobile-en.png
    build-standalone.ps1
    scripts/check-repository.ps1
    scripts/smoke-help-v1.mjs
    dist/index.html                  # generated by build
    dist/index.self-extract.html     # generated by build

The [release workflow](.github/workflows/release.yml) publishes when a push to `main` increases `app.config.json`’s version. It tags the version-changing commit, rather than the tip of `main` at job completion. An existing tag is never moved; a published release is not replaced. If publication fails after the build, resolve its reported cause and rerun **only the failed publish job from the original run**. This reuses the same verified artifacts. A full rebuild has a different UTC timestamp and digest; it must not overwrite an existing asset.

The [GitHub Pages workflow](.github/workflows/deploy-pages.yml) is configured to build and publish from main when Pages is enabled. Draft PRs use separate Cloudflare Preview deployments; only the user merges pull requests.

The full requirements, testing and design notes are in [APP_SPEC.md](APP_SPEC.md), the [development plan](DEVELOPMENT_PLAN.md), the [offline verification guide](VERIFY_OFFLINE.md) and the [accuracy evaluation protocol](docs/ADR-007-ACCURACY-EVALUATION.md).

## Privacy and runtime network controls

- Camera frames, person images, audio and local video file contents are not transmitted by the app. It requests video-only camera input, not microphone audio.
- All model inference runs in the browser from the bundled JavaScript/MediaPipe SIMD WASM and detector assets. No remote AI inference service is used.
- Session names, event history, adjustments and coverage are stored in IndexedDB within the same browser; line position and display preferences use localStorage. The original video is not stored.
- CSP limits runtime network access while allowing embedded in-memory assets to be loaded through Blob URLs. The initial hosted HTML download still uses the network.
- Automated tests have found zero unexpected outbound HTTP requests in the paths they exercise. That is not a claim that every browser, physical phone or production hosting header is independently verified.

## Browser requirements and limitations

Wall-clock time buckets measure analysis time. Video-position buckets count events by media position and do not measure coverage. Physical-device endurance and field accuracy evaluation remain incomplete.

**v1.0.0 verification:** Browser/CSV/standalone tests and the actual Cloudflare Preview CSP/model startup have passed. **30-minute physical-device tests and accuracy evaluation on 100+ real crossings are explicitly Future Work**, not achieved claims. MediaPipe maintainers' published **Apache 2.0 default covering source and models** provides a strong redistribution basis for the existing EfficientDet-Lite0 int8 (no contrary exception found). The exact npm WASM's corresponding source and full transitive NOTICE mapping remain unverified. On 2026-10-16 the owner approved a **risk-managed GO** for these unchanged binary hashes (not legal clearance). [Release decision](docs/RELEASE_READINESS_v1.0.0.md) · [Future Work](docs/FUTURE_WORK.md) · [Licensing and CSP audit](docs/LICENSING_CSP_AUDIT_2026-10-13.md)

- **WebAssembly SIMD and compressed-data decompression support are required.** The app explains missing capabilities before trying to open the camera.
- The embedded model is exercised on Windows Chrome and Edge with simulated cameras. Real Windows physical cameras, Android Chrome, iPhone Safari and sustained phone operation require separate validation.
- Local videos use native browser decoders. Selecting a file does not guarantee that the browser can decode its format.
- Crowds, occlusion, backlighting, darkness, quick crossings, poor placement, camera movement and slow inference can introduce missed or incorrect counts.
- A person crossing both directions produces two crossing events. This is **not unique visitor identification**.
- Do not use the counts as the sole evidence for safety-critical monitoring, billing or legal reporting.
- **Future Work:** Actual 100+ independently annotated real crossings, the 95% per-direction precision/recall goal, physical Android/iPhone/Windows tests and 30-minute endurance remain unverified. [Deferred validation plan](docs/FUTURE_WORK.md).
- **Accepted residual risk for the pinned runtime:** The complete compiled JS/WASM third-party NOTICE and corresponding-source mapping remains unverified. This is not a general clearance for other binaries. The model's Apache 2.0 basis is documented by upstream maintainer replies. [Model-license evidence](docs/EFFICIENTDET_MODEL_LICENSE_2026-10-13.md).

The single-file Help dialog includes MediaPipe's full Apache 2.0 text, Eigen's MPL-2.0/BSD notice material, and the application's MIT license. The precise WASM-to-source build mapping remains unverified, especially for MPL source-availability obligations. The owner's documented risk acceptance does not certify legal compliance. [Decision](docs/WASM_GO_RISK_DECISION_2026-10-16.md) · [Compiled runtime audit](docs/MEDIAPIPE_RUNTIME_LICENSE_2026-10-13.md).

## Dependencies and model

| Component | Pinned version/type | Role |
| --- | --- | --- |
| MediaPipe Tasks Vision | 0.10.35, Apache-2.0 | Browser-side person detection and WASM runtime |
| EfficientDet-Lite0 | int8 TFLite, pinned SHA-256, MediaPipe default Apache 2.0 | License supported by upstream maintainer statements; no variant-specific exception noted |
| Application source | MIT | Tracking, crossing logic, correction/Undo, CSV and browser UI |

[Third-party notices and model licensing](THIRD_PARTY_NOTICES.md)

## Contributing

Report bugs or propose changes through [GitHub Issues](https://github.com/ttomohisa/htmlapps-passage-counter/issues). See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Copyright © 2026 ttomohisa

The application source is under the [MIT License](LICENSE). Dependencies and the model require their own license/redistribution review.

## Version and licensing

In Help, open **About this app** for the version, UTC build time, full app license and source address. This works even in a saved HTML file with no connection. **Copy version info** copies only public build details. Input and filenames stay out of the clipboard. Review the separate credits and licenses for bundled software or assets.
