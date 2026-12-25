# LLM Workflow

## Recommended request

Give the coding LLM the repository and this instruction:

> Read `AGENTS.md` first, then `APP_SPEC.md` and `docs/ARCHITECTURE.md`. Inspect `components/` before recreating common UI such as confirmation dialogs, Undo toasts, popover menus, preset/custom fields, async-state guards, smartphone bottom action bars, or manual WebRTC QR pairing. Implement the complete application described by the spec. Preserve the single-HTML and local-first constraints. Keep runtime CDN/API/telemetry access disabled; only allow peer-to-peer WebRTC when APP_SPEC.md explicitly requires it, and then reuse the canonical serverless QR pairing component with `iceServers: []`. Update source, configuration, notices, README files, changelog, and tests as needed. Build and verify the repository before reporting completion. Do not edit either generated file in `dist/` by hand.

## Recommended development loop

1. Rewrite `APP_SPEC.md` with the concrete product.
2. Inspect `components/` and reuse generic source snippets where they fit.
3. Update `app.config.json`.
4. Ask the LLM to inspect the existing source before replacing the sample.
5. Let the LLM add exact dependencies only when justified, then require it to sync `dependencies.lock.json`.
6. For dependency upgrades, use `scripts/update-dependency.ps1`; scheduled dependency Issues are notifications only.
7. Require the LLM to build after each meaningful implementation phase.
8. Review `dist/dependency-manifest.json` and `dist/build-size-report.json` for unexpected packages, assets, or size growth.
9. Open both generated HTML variants directly and test the core flow.
10. Publish only after the no-network check passes.

## Information that improves LLM output

Provide concrete details instead of style adjectives:

- Input examples and maximum sizes.
- Exact output format, default filename, user-editable filename behavior, and extension rules.
- Destructive actions and undo behavior.
- Smartphone gestures and scroll behavior, including keeping preview controls next to the preview.
- Explicit async phases such as empty / ready / loading-runtime / processing / result / error, plus stale-result invalidation after source changes.
- Data persistence and reset rules.
- Accessibility requirements.
- Browser and device targets.
- Visual references or screenshots when appearance matters.

## What the LLM should not do

- Replace the app with a framework that needs a runtime server.
- Add a CDN link “temporarily.”
- Add analytics, remote fonts, tracking pixels, or silent update checks.
- Claim complete offline behavior while a worker, WASM file, font, or dictionary remains external.
- Paste third-party minified source into the template.
- hide missing functionality behind non-working buttons.
- modify generated files in `dist/` instead of source.

## MediaPipe

通常の機能修正やアプリの版上げで、同じ SDK の承認を取り直す必要はありません。古い調査メモは当時の記録です。[1.5.0 の確認記録](MEDIAPIPE_1.5.0.md) を参照してください。

- 作業前に設定だけを見たい場合は `node scripts/check-mediapipe-distribution.cjs --inputs`。ネット接続やビルドは不要です。`INPUTS MATCH` は設定と同梱文書の一致を示します。
- 通常のビルド後は `node scripts/check-mediapipe-distribution.cjs`。`DISTRIBUTION MATCH` なら、このアプリで同じ SDK、加工済み JS、ローダー、WASM、モデル、通知を使用しています。圧縮版の復元結果と両方の通信制限も検査します。通常の動作テストへ進んでください。
- 不一致なら差分を調べ、ファイルの取り違えや同梱漏れを直して再検査します。合格させるためにハッシュを書き換えないでください。
- SDK やモデルの差し替え、変更した送信防止処理、配布条件に影響する新情報などは該当部分だけを調査します。開発側で解決できずオーナーの判断が必要な場合に限り、変更点・影響・推奨案を一度に伝えます。他のアプリや別の配布物に判断を流用しません。

### 通過カウンターの版を上げるとき

通常のリリース記録 `docs/release-gates.vX.Y.Z.json` にはその版の判断と日付を記載します。同じ MediaPipe 構成なら `gates` 配列の該当項目は次の1行で済みます。

```json
{ "id": "LICENSE-STANDALONE", "reviewedIn": "1.3.2" }
```

`reviewProtocol` は `docs/MEDIAPIPE_1.5.0.md` のままにします。[元の記録](release-gates.v1.3.2.json) の承認日・同梱ファイルの一覧を新しい版へ転記しません。参照できるのは同じ構成の確認結果だけです。アプリ全体の公開判断や実機試験の結果は引き継ぎません。

## Review checkpoints

Check these as part of the work. Report results together and avoid asking the user to sign off on each step.

- Product state model is implemented.
- Main interaction is working on desktop.
- Touch and narrow-screen behavior is working.
- Export/import behavior is working.
- Dependencies and licenses are final.
- PowerShell syntax / encoding preflight passes before the build.
- Build and no-network verification pass.
- Smartphone help / modal content remains fully reachable at short viewport heights.
