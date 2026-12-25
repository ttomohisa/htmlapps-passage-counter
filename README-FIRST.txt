Passage Counter — Development entry point
=========================================

This repository implements Browser Kitty's Passage Counter, not the starter sample.

- Japanese usage and build: README.ja.md
- English usage and build: README.md
- Binding implementation requirements: APP_SPEC.md
- v0.1.0–v1.0.0 roadmap: DEVELOPMENT_PLAN.md
- Complete local-only HTML and CSP gate: VERIFY_OFFLINE.md
- WASM bundling background: docs/ADR-001-EMBEDDED-MEDIAPIPE.md
- Experimental SIMD-only policy: docs/ADR-002-SIMD-ONLY.md
- v0.4.0 IndexedDB schema, interval recovery and CSV exports: docs/ADR-003-LOCAL-PERSISTENCE.md
- v0.5.0 local video input, seek safety and time semantics: docs/ADR-004-LOCAL-VIDEO.md
- v0.6.0 UI consistency, inference pacing, memory/Wake Lock/visibility gates: docs/ADR-005-PERFORMANCE-AND-UI.md
- v0.7.0 Windows Chrome/Edge integration and physical-browser matrix: docs/ADR-006-INTEGRATION-AND-COMPATIBILITY.md
- v0.8.0 evidence-scoped accuracy evaluation and local human annotation: docs/ADR-007-ACCURACY-EVALUATION.md
- v0.9.0 release-preparation audit and unresolved blockers: docs/RELEASE_READINESS_v0.9.0.md
- v0.10.0 camera-first UI and drag-the-line interaction: docs/ADR-008-LINE-DRAG-AND-UX.md
- v1.0.0 candidate help, width, bilingual README and outstanding release gates: docs/RELEASE_READINESS_v1.0.0.md
- v1.2.0 source/model setup, cancel/retry and Counts only: current README and APP_SPEC.md; see VERIFY_OFFLINE.md for both HTML variants.
- v1.3.0 record reliability, historical event labels, finished-video review and optional video-position CSV: current README, APP_SPEC.md and VERIFY_OFFLINE.md.
- v1.3.1 compact counts, resume and troubleshooting are covered in APP_SPEC.md and VERIFY_OFFLINE.md.

- v1.3.2 packages the official 1.5.0 notices. See docs/MEDIAPIPE_1.5.0.md and docs/release-gates.v1.3.2.json.

Canonical editable source: src/index.template.html
Build using: scripts/check-powershell-syntax.ps1, then scripts/check-repository.ps1
Generated artifacts: passage-counter.html, dist/index.html, dist/index.self-extract.html
Do not edit generated HTML files manually.

The AI model, WASM loader, SIMD WASM binary, and code must be
present in the one-file HTML. The non-SIMD variant is intentionally omitted here.
