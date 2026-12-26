# Passage Counter / 通過カウンター — 正式アプリ仕様書

> **2026-10-13 オーナー指示によるv1.0.0のスコープ変更:** 本仕様に残るAndroid/iPhone/Windows実カメラ確認、30分連続稼働、実人物100件以上の方向別Precision/Recall 95%目標は、合格した扱いにはせず [Future Work](docs/FUTURE_WORK.md) に延期する。初期仕様の定量目標は履歴として残す。一方で、単一HTML・実行時不要通信ゼロ・CSPおよび正当なAIモデル再配布権限は今回の確認対象から外さない。精度・対応環境が未検証である事実はUI/READMEに明記し、高精度を保証しない。


- 文書ID: `PC-SPEC-001`
- 仕様版: `1.3`（SIMD専用・動画・v0.6.0性能安全策とBrowser Kitty共通UIを反映）
- 作成日: 2026-10-11
- 対象: Browser Kitty 新規アプリ
- ステータス: 開発用仕様。未検証事項は技術検証ゲートとして明示。
- 関連文書: [`DEVELOPMENT_PLAN.md`](./DEVELOPMENT_PLAN.md)

> **SIMD専用の検証方針（2026-10-11）:** SIMD対応環境を対象にWASMの非SIMDフォールバックを省いた単一HTMLを試験する。非SIMD環境ではカメラ権限の要求前に利用不可を表示する。正式採用にはスマホ実機での互換性・性能検証が必要。判断記録は [ADR-002](docs/ADR-002-SIMD-ONLY.md)。

> **最上位の非交渉条件:** 正式配布する**1個のHTMLファイルに、実行コード・CSS・必要な画像/SVG・AIモデル・WASM本体・WASMローダー・必要なWorkerコードをすべて内包**する。アプリ実行時のCDN、モデル/WASMダウンロード、外部AI API、自動テレメトリは禁止。**v0.1.0から満たす**。達成できなければライブラリを変更し、単一HTML制約は緩めない。

## 1. 目的、対象、範囲

### 1.1 目的

スマートフォンまたはPCのカメラを固定し、画面上の一本の判定線を横切る**人物の通過イベント**を方向別に自動カウントする。結果を端末内に保存し、日時・方向別の集計とCSVの書き出しを可能にする。

- 入力: カメラのライブ映像。v0.5.0でローカル動画入力も試験実装。
- 処理: ブラウザ内で人物検出→短時間追跡→線分交差判定→通過イベント確定。
- 出力: A→B/B→Aの通過件数、時間帯別集計、手動補正履歴、CSV。
- 解決する不便: 来客調査・通行量調査のたびに専用機材、アプリインストール、手押しカウンターを必要とすること。

### 1.2 主な利用者

- 店舗担当者: 入口の入店・退店の通過数を短時間計測。
- イベント運営者: 会場の通路・出入口の通行量を方向別に記録。
- 施設・展示運営者: 特定ポイントの歩行者通過イベント数を計測。

### 1.3 v1.0.0の対象

**必須機能:** ライブカメラの人物カウント、判定線配置、方向別の結果、設置テスト、手動補正/Undo、計測中断、端末内保存/復帰、時間帯別集計/CSV、日英UI、単一HTML、外部通信ゼロ。

**追加候補:** ローカル動画からの計測。v0.5.0で実装し単一HTML/精度/安定性のゲートを通過した場合にv1.0.0へ搭載。未達なら仕様更新を伴う明示的延期とする。

**対象外:** 顔認識、ユニーク来訪者識別、恒久的な個人トラッキング、年齢・性別推定、箱等の汎用物体カウント、複数カメラ/複数判定線、常時監視サーバー、映像録画、音声、クラウド同期、画面消灯中のバックグラウンド計測。

### 1.4 重要な定義

| 用語 | 正確な意味 |
|---|---|
| 通過イベント | 同一追跡対象が安定した片側から反対側へ移動し、横断と確定された1件。 |
| A→B / B→A | 有向線分に対する2方向。UIの表示名を「入場」「退場」等に変更可能。 |
| 自動件数 | 推論と追跡から確定されたイベントの件数。 |
| 補正件数 | 手動で加減算された数。自動イベントは消さず、履歴へ追加。 |
| 確定件数 | 自動件数+補正件数。「真の来客数を保証する」意味ではない。 |
| 欠測区間 | カメラ/タブ/推論停止等で実際の通過数が不明な時間。ゼロとは扱わない。 |
| 有効計測時間 | 映像を正常に取得して計測が有効だった区間の合計。 |
| 単一HTML | 必要な実行時資産が全部内包された、他ファイル不要の独立HTML。 |

## 2. 製品ルール（必須）

- `BR-001` アカウント・ログイン・専用インストールは不要。
- `BR-002` 映像・人物情報は端末内で処理。音声入力なし。映像・静止画・個人特徴量を永続保存しない。
- `BR-003` **モデル/WASM/ローダー/Workerを含む完全単一HTMLはv0.1.0から必須**。
- `BR-004` ページHTMLの受信とは別に、起動・推論・保存・終了中の自動外部通信を0件にする。外部SDK telemetry、Analytics、CDN、外部フォント、外部AIを禁止。
- `BR-005` PCとスマートフォン、日英UIに対応。スマートフォン縦画面を主導線とする。
- `BR-006` AIカウントは誤り得る。中断・検出遅延・補正・欠測を隠さない。
- `BR-007` 新規実装開始時の最新GitHub `htmlapps-template` を確認して準拠。テンプレートの出力ファイル名を記憶から決めない。
- `BR-008` ブランド主色 `#16624F`、SVGアイコン、一般向け文言、アクセシブルなタップ領域。
- `BR-009` 自動的にカメラ権限ダイアログを開かない。利用者の「カメラを開始」操作を起点に許可を要求する。

## 3. ユーザー体験

### 3.1 初期画面

- 製品名「Passage Counter / 通過カウンター」。
- 説明: 「カメラを固定し、線を横切った人数を方向別に数えます。映像は保存・送信しません。」（通信監査完了後の製品文言）。
- 主ボタン「カメラを開始」。副ボタン「前回の記録を見る」、動画入力搭載時のみ「動画から計測」。
- 入力欄のそばに、カメラ許可待ち／映像の開始、動画の確認、内蔵モデルの展開・起動のうち、実際に進行中の処理を表示する。ダウンロードや架空の進捗率・残り時間を表示しない。「準備を中止」で計測せずに戻り、取得済みのカメラを解放する。ブラウザの許可画面自体をアプリが閉じるとは限らない。中止後に届いた許可は破棄し、そのストリームも停止する。
- カメラ未許可、カメラなし、WASMロード失敗等では原因・次の操作を提示。

### 3.2 設定画面

- 背面カメラを優先し、利用可能なカメラ選択機能を提供。
- 実映像の上にドラッグ可能な一本の判定線。両端にハンドル。線を傾けられる。
- 既定は画面中央の水平線。線が短すぎる・無効な位置にある場合は計測開始不可。
- 画面上にA→B/B→Aを矢印と文字で表示。「方向を反転」で入れ替え。方向ラベルは「入店」「退店」等に変更可能。
- 検出枠・足元追跡点の表示ON/OFF。画面は必要時のみ認識領域を表示。
- 「設置をテスト」で試行してから「計測を開始」。テスト件数は本計測へ引き継がない。
- 設定は端末内保存可能。映像、カメラ個体の固有識別子、人物の画像は保存しない。
- 判定線は動画フレーム固有の幅・高さに対して**正規化した座標**で保持する。`object-fit`の余白/切り抜き、前面カメラの鏡像表示、端末回転を座標変換で考慮する。

### 3.3 計測画面

- 最も大きくA→B件数とB→A件数。合計は**延べ通過件数**と表示しユニーク人数と混同させない。
- ステータス: 「計測中」「一時停止中」「中断」「認識が遅い」「保存できません」。
- 有効計測時間・壁時計経過時間を区別。
- 主操作: 「一時停止」「終了」「件数を補正」。
- 手動補正はA→B/B→A別に `+1` / `-1`。0未満にはできない。「元に戻す」は取り消しイベントとして追記する。
- 計測中のカメラ切替/判定線移動は不可。変更時は「一時停止→変更→試験→手動再開」。追跡情報を破棄し設定区間を記録。
- 画面隠れ・カメラ停止・権限喪失では欠測に移行。再表示だけで自動再開しない。
- 対応端末ではScreen Wake Lockを要求し、失敗時は説明する。画面を暗くしても計測が続くとは約束しない。
- スマホのセーフエリアと片手操作、タップ領域44×44 CSS px以上、横スクロールなし。

### 3.4 計測結果画面

- セッション名、開始/終了日時、計測モード、壁時計経過・有効時間、欠測区間。
- 方向別「自動カウント」「手動補正」「確定件数」。
- 5分/15分/60分の棒グラフ・表。欠測をまたぐ区間は「一部欠測」「欠測」と表示し、0件と混同させない。
- セッション履歴の閲覧・名前変更・CSV出力・削除。全消去や削除には確認を入れる。
- 従来のCSV3種類は概要・イベント明細・解析時刻別の集計。動画の計測では動画内時刻別の集計を独立したCSVでも出力できる。初期ファイル名は編集可能。
- 顔/映像の保存やエクスポート機能は付けない。

### 3.5 UI/処理状態

```text
initial → camera_permission → camera_preview ─┐
        → local_video_metadata ──────────────┴→ embedded_model_setup → ready / configuring
  → camera_setup_check（カメラのみ）→ counting ↔ paused → finished → reviewed

入力準備中 → 中止 → 入力を選び直せる状態

exception: unsupported / camera_denied / runtime_error / interrupted / storage_error
```

- `camera_denied`: 再要求を連打しない。ブラウザ権限の設定を案内。
- `unsupported`: カメラ/WASM/JS機能不足を説明し、その機能が使えないことを明示。
- `runtime_error`: 同梱モデルやWASMの初期化失敗。外部取得へフォールバックしない。
- `interrupted`: 欠測開始時刻を記録し停止。原因が消えても手動再開が必要。
- `storage_error`: 保存済みと誤表示しない。メモリ上のデータをできる限り保持してCSV救出を案内。

## 4. 人物検出・追跡・通過判定

**v0.6.0 Draft運用基準:** AI推論は端末内で1件ずつ実行し、過去のフレームをキューに溜めない。実行時間に応じて推論間隔を105〜225msの範囲で動的調整し、fps・処理時間などの技術数値は詳細表示へ移す。長時間の極端な処理低下はカウント精度を保証できないため、中断・欠測として残す。見た目はBrowser Kitty共通ヘッダー、言語ワンタップ切替、ローカル処理の事実表示に合わせる。v0.6.0時点ではWorker/OffscreenCanvasを採用しなかった。v1.2.0の実行経路は下記「入力とモデルの準備」を参照。スマホ実機30分・8fps・人物精度は正式採用前に確認する。[ADR-005](docs/ADR-005-PERFORMANCE-AND-UI.md) に詳細を記録。


### 4.1 検出器

- 初期候補はMediaPipe Tasks Visionの`ObjectDetector`とEfficientDet-Lite0（int8優先）。Google公式の人物カテゴリー `person` のみ取得。
- 代替候補はSSD MobileNetV2、またはONNX Runtime Webで動作するライセンス確認済みの人物モデル。単一HTML・性能・精度で比較する。
- モデル実体、WASM実体のバージョンを固定し、SHA-256・配布条件・取得元をビルド時に記録。検証前に固定ハッシュを捏造しない。
- MediaPipeの `VIDEO` モードを使う場合、`detectForVideo`へ単調増加タイムスタンプを渡す。動画ファイルはメディア時刻を別に管理。
- 推論結果は人物検出矩形とスコア。顔認識は使用しない。

### 4.2 トラッカー

- 検出間のIoU、中心距離、移動予測と時間差を用い、短時間の追跡IDを付ける。
- 状態 `tentative`→`confirmed`→`temporarily_missing`→`lost`。
- 短い検出抜けはID維持を試み、長い抜けで強引に推測しない。
- track IDはその計測のメモリ内限定。日をまたいだ個人識別、顔ベクトル、人物画像の保存なし。
- 2人同時通過や交差では追跡IDの入れ替わりに注意。確証がない場合はイベントを無理に捏造しない。

### 4.3 幾何判定

- 線はフレーム内の正規化2点 `L0=(x0,y0), L1=(x1,y1)`。線の長さを検証。
- 斜め撮影では人物矩形の下辺中央（足元近似）を追跡点 `P` とする。真上撮影は同精度を保証しない。
- 符号付き距離は `(L1-L0) × (P-L0)` の符号から求める。距離量は線長・映像解像度に応じて正規化する。
- **無限直線ではなく線分の有効範囲**で交差判定。線分の端より遠くでの移動は計測しない。
- 描画と幾何判定は同じ動画座標を使い、CSSのミラーとA/B方向名を正しく対応させる。

### 4.4 確定状態機械

- トラックごとに `armed_on_A`, `armed_on_B`, `crossing_candidate`, `committed` を管理。
- 出現後、線から十分離れた側で複数観測された場合だけ `armed`。初めから線上に現れた対象は即加算しない。
- 線の両側にヒステリシス帯を設け、線際の微細な揺れ・停止を多重加算しない。
- 同一IDが反対側の確定領域に到達し、連続観測または最小時間条件を満たした場合だけ **一回**イベントを発行。
- 復路は反対側で再び待機確認ができた場合に逆方向の新しいイベントとして発行。
- トラック対応が失われたときは無理に加算しない。時間経過による不確実性を内部診断に保持する。
- イベントの二重コミットが起きないよう状態遷移とイベント生成を原子的に扱う。

### 4.5 設置テスト

- 既定30秒間。検出点/枠・通過テスト件数・処理速度を表示。
- テスト件数を本計測に混ぜない。終了時に追跡状態をリセット。
- 人物が映像端で途切れる、低fpsなど実測できる課題を分かりやすく通知。
- 正解データのない「AI精度98%」等を表示しない。

## 5. 保存とイベントデータ

### 5.1 セッション型

| 項目 | 内容 |
|---|---|
| `schemaVersion` | 初版 `1`。将来の移行に使用。 |
| `sessionId` | UUID、個人識別には使用しない。 |
| `name` | 編集可能な計測名。 |
| `sourceType` | `camera` / `file`。 |
| `createdAt`, `startedAt`, `endedAt` | ISO 8601日時（未終了は終了時刻null）。 |
| `directionLabels` | A→B、B→Aの表示名。 |
| `line` | 正規化した線端点と方向基準。 |
| `configSegments[]` | 計測途中の設定変更と使用モデル版。 |
| `coverageIntervals[]` | `observed` / `paused` / `missing` と開始・終了。 |
| `events[]` | 自動イベント、手動補正、Undoの追記型ログ。 |
| `runtimeInfo` | アプリ・モデル・閾値の版。人物/端末固有IDなし。 |

### 5.2 通過イベント型

| 項目 | 内容 |
|---|---|
| `eventId`, `sessionId` | UUIDと親セッションID。 |
| `occurredAt` | タイムゾーン情報付きISO 8601。 |
| `elapsedMs` | セッション開始からの経過ミリ秒。 |
| `sourceTimeMs` | 動画ファイルの再生時刻。カメラではnull。 |
| `direction` | `A_TO_B` / `B_TO_A`。 |
| `directionLabel` | イベント記録時点での方向名。Undoもその記録時の方向名を保持し、元の補正への参照は維持する。以後の名称変更で書き換えない。旧記録に値がない場合は過去の名称を推測せず、A → B / B → A とする。 |
| `kind` | `auto` / `manual_adjustment` / `undo_adjustment`。 |
| `delta` | `+1`または`-1`。自動イベントは必ず+1。 |
| `referenceEventId` | 補正の取り消し時に対象イベントを参照。 |

- 個人識別可能なフレーム画像、音声、顔特徴量、恒久IDを保存しない。
- 方向別の表示件数は当該方向の`delta`総和。0未満にする補正は受け付けない。
- 手動補正は消去せず追加イベントとして記録し、Undoは相殺イベントで扱う。
- IndexedDBへイベント発生時に逐次書き込み、必要に応じ周期チェックポイントを行う。実装上は `SessionV1` を `sessions`、イベント配列を別の `events` オブジェクトストアへ正規化する。同一トランザクションでイベントとセッションの整合性を保つ（[ADR-003](docs/ADR-003-LOCAL-PERSISTENCE.md)）。`pagehide`のみの保存には依存しない。
- ブラウザクラッシュ時は最後に保存できたイベントまで復帰。停止していた時間は欠測、再開は明示操作。
- 保存できない場合は未保存の記録をセッション別にメモリで保持し、最新の集計・設定と未保存イベントを同一トランザクションで再試行する。成功まで警告を表示し、メモリ内結果からCSV救出を可能とする。保留中の書き込み・再試行・削除を直列化し、削除・リセットが失敗した場合も現在の記録を保持する。書き込みを確認できないまま計測を切り替える場合には未保存データ喪失を警告し、確認後のみ破棄する。ページ終了やクラッシュ後まで未保存データの保持を保証しない。
- 保存済み件数と保存イベントから再計算した件数の不一致を検出した場合、残っている履歴を表示し、警告する。閲覧・CSV出力に限定し、記録を上書きすることで失われたイベントを復元できたとは扱わない。IndexedDBのバージョン・保存キー・既存CSV列は維持する。
- 時計の大きな変更を検出し、イベント順序は単調増加時刻と記録順で再現可能にする。

### 5.3 集計規則

- 方向別自動件数 / 手動補正差分 / 確定件数をそれぞれ保持。
- 合計は**延べ通過件数**。同じ人の往復は2イベント。ユニーク人数を表さない。
- 入退場の差分を求められても「現場の正確な滞在人数」と断定しない（初期人数、別入口、欠測が不明のため）。
- 5/15/60分などの集計。タイムゾーンを考慮したローカル表示。
- 欠測を含む区間に`coverageStatus=partial/missing`を付け、未知の通過を0件と扱わない。
- v1.3.0では動画の計測記録に限り、解析時刻（既定）とは別に動画内時刻（0からの5/15/60分区間）を選択できる。区間は記録がある場合だけ生成し、既知の動画長の末尾位置は最後の実区間へ集計する。手動補正は記録時の動画位置、Undoは対象補正の区間に反映する。位置が不明・無効、または既知の元動画長を超える記録は独立行にまとめる。区間の符号付き件数を維持し、全区間および不明行の合計は記録の方向別件数に一致する。動画内時刻の集計から有効観測時間や欠測を推定しない。画面は末尾の最大16行、CSVは全行。

### 5.4 CSV

- 既定はUTF-8 BOM、カンマ区切り、RFC 4180相当のクォート。改行、カンマ、引用符を適切にエスケープ。
- ユーザー編集文字列によるCSV式注入（`=`, `+`, `-`, `@` 等から始まる値）を防止する。
- `session-summary.csv`: セッション名、日時、モデル/アプリ版、計測時間、欠測、方向別件数、自動/補正/確定。
- `passage-events.csv`: ID、方向、kind、delta、発生時刻、経過時間、動画時刻、参照イベントID。
- `passage-intervals.csv`: 区間時刻、粒度、有効秒、欠測秒、方向別件数、補正件数、coverageStatus。
- v1.3.0の動画内時刻別集計は別ファイル `<base>-video-intervals.csv`（UTF-8 BOM、CRLF）。列は `session_id,position_status,video_start_ms,video_end_ms,bucket_minutes,auto_a,manual_a,total_a,auto_b,manual_b,total_b`。position_statusは `located` または `unknown`（後者は開始・終了位置を空欄）。従来の3 CSV・ZIPの名前、列、解析実時刻の意味は変更しない。
- CSV列識別子は英語で固定（機械可読）。UI説明を日英対応。

## 6. 単一HTML・WASM・モデル — 絶対要件

### 6.1 配布アーキテクチャ

- 配布物は**必要資産を全て内包した1つの`.html`**。JavaScript、CSS、SVG、AIモデル、WASM、WASMローダー、必要なWorkerのソースをHTML内に埋める。
- ビルドソースは複数ファイルで構わないが、配布HTMLが外部のJavaScript、`.tflite`、`.onnx`、`.wasm`、`.json`、`.css`、フォントファイルに依存してはならない。
- モデルはビルド時に適法に入手、版とSHA-256を固定。配布HTML内ではbase64等のバイナリ内包形式から起動時に`Uint8Array`へ展開する。
- 推論に必要なWASM本体とローダーはHTML内にすべて内包する。SIMD専用実験版はSIMD対応ブラウザのみを対象とし、非対応時には権限要求前に日英で利用不可を説明する。非対応ブラウザ向けのWASMを実行時に外部取得してはならない。
- Workerは内包ソースから生成したBlob URL等で起動し、終了時にURLを解放。動作不可な環境での主スレッド代替経路も検討・実機テストする。
- HTMLの物理サイズ・起動時間・展開メモリ・ピークメモリを実機で計測する。重複デコードや複数モデル保持は回避する。
- 開発用外部依存やビルド時ダウンロードは許可するが、**実行時は不可**。初回起動時に通信が必要な構造は不合格。

### 6.2 エンジン選定の関門

1. MediaPipe Tasks Visionは`ObjectDetector.createFromOptions()`に内包したモデルバッファ（`baseOptions.modelAssetBuffer`）とWASM・ローダーのローカルURLを渡して初期化する。
2. `wasmLoaderPath` / `wasmBinaryPath`にHTML内生成URL等を指定できるか、実際のライブラリ版・CSP・`file://`・HTTPS環境で検証。
3. MediaPipeの公式Privacy Noticeは性能/利用指標の送信を説明している。**Web版が実際に何を通信するかは計測して確認**し、送信を止められない版は採用禁止。
4. 内包・通信ゼロ・CSP・主要スマホで成立しない場合は、ONNX Runtime Web等の代替推論基盤へ切り替える。その際も**モデルとWASMを完全内包**する。ONNX Runtime Webには`wasmBinary`でWASMバイナリを指定する選択肢があるが、選定モデルとの互換性・実行性能は別途検証する。
5. 利用するJS/WASM/モデルのソース・ライセンス・再配布条件・ハッシュをまとめた第三者通知を用意する。ライセンス未確認のモデルを配布しない。

> APIが存在することと、当該単一HTMLが動くことは別。**このアーキテクチャが成立したと宣言できるのはv0.1.0で実際にオフライン起動を検証した後だけ**。

### 6.3 CSP

- `connect-src 'none'` を第一候補に検証。ただし、埋め込んだバイナリに対するブラウザ内部の`fetch(blob:)`が必要な場合は、**外部サイトへの接続を許さず`blob:`だけを必要最小限に許可**する選択肢を検討。
- `worker-src blob:`、`script-src`のハッシュ/必要なBlob URL、WASM用`wasm-unsafe-eval`等を個別に検証する。
- `https:`、`*`、無関係な`unsafe-eval`を広く許可しない。
- CSPは配布HTMLのmeta設定とホスト側ヘッダーが重なる場合も確認する。実機で動かずにセキュリティポリシーを緩めて済ませない。
- Analyticsや第三者コードが実行時通信する場合、「完全ローカル処理」とは説明しない。製品配布HTMLにはそのようなコードを含めない。

### 6.4 Offline / `file://` 対応

- 単一HTMLをダウンロードし、キャッシュのないプロファイルでネットワークを切断して推論できることが必須。
- `getUserMedia()`はHTTPS/localhostや一部の`file://`などのセキュアコンテキストで利用できるが、**ファイル直開きの実際の許可/制約はOSとブラウザに依存**する。
- HTTPS上で単一HTMLが動くことと、`file://`からカメラを使えることは別のテスト項目とし、ブラウザ別対応表を公開する。
- 初回相当テストではService Worker・Cache Storage・CDNキャッシュを使わない。事前にHTMLだけを保存した状態で確認する。
- 計測・ファイル保存・CSV出力の全機能が、モデル/WASM配信サーバー停止に影響されないこと。

### 6.5 不合格条件

- HTML以外にモデル/WASM/JSのファイルがないと実行できない。
- 実行時にGoogle/CDN等へメトリクスを含む自動通信が発生する。
- ネットワーク遮断でモデルロードが失敗する。
- 単一HTML版でだけ動作しない機能がある。
- 必要なモデル/ランタイムの再配布ライセンスが確認できない。

## 7. 処理負荷・中断・長時間計測

- 推論はUIスレッドを止めない構成を優先。同期的な推論をWorkerへ切り出すが、そのWorker自体もHTML内包とする。
- `requestVideoFrameCallback`が使える場合は採用し、使えない場合は代替スケジューラ。処理中のフレームを無制限に溜めず、遅れた古いフレームを破棄する。
- カメラプレビュー解像度と推論入力解像度を分ける。画質と処理速度を測って選択する。
- 代表的な中級スマホの固定カメラ環境で8推論fps以上を**開発目標**。下回る端末は低速警告を表示する。これは実証済みの対応性能ではない。
- 30分連続テストで異常終了・メモリ無制限増加・復元不能な履歴喪失なし。
- `visibilitychange` / `pagehide` / MediaStream track `ended` を監視し、映像がない間は欠測として扱う。自動再開はしない。
- Wake Lockが拒否・解除されたら説明。OSが非表示処理を停止し得ることを周知。

## 8. プライバシー・安全性

- カメラは明示操作で起動し、音声を取得しない。映像を外部送信しない。
- カメラフレーム・顔領域・録画をIndexedDB/LocalStorageへ保存しない。ユーザーの映像は画面表示と一時推論のみ。
- 保存するのは通過イベント、時間、方向、補正、欠測区間、判定線設定などに限定。
- SDKの動的通信、CSP、開発時のデバッグログを監査し、第三者telemetryを許容しない。
- 全記録削除など破壊操作では確認、直近補正ではUndoを提供。
- 店舗・イベント・公共空間でのカメラ利用には撮影場所での掲示、同意や法令上の配慮が必要になり得る。端末内処理だけで配慮不要とは説明しない。
- 「完全ローカル処理」「映像は保存・送信しません」という利用者向け表記は、実際の実装と通信監査結果に一致させる。

## 9. ユーザビリティ・アクセシビリティ・日英対応

- 設定・計測・結果の3画面を主構造とする。スマホでは1画面に全工程を長く縦積みしない。
- ブランド主色は`#16624F`。SVGアイコン。文字・コントラスト・フォーカスを確保する。
- タップは44×44 CSS px以上、固定UIとコンテンツが重ならずsafe areaを尊重。
- 色だけでA/Bを識別せず、方向矢印とテキストを併記。
- Tab、Enter、Space、Escape操作、線のキーボード微調整、ダイアログフォーカス管理。
- カウントが高頻度に変わってもスクリーンリーダーが読み上げ続けない制御。
- 全状態・説明・CSVガイド・ヘルプを日本語/英語に対応。専門用語（WASM/ONNX等）は診断詳細に隔離。

## 10. エラーと境界条件

| ID | シナリオ | UI/処理の必要動作 |
|---|---|---|
| EX-01 | カメラ拒否/カメラなし | 設定案内/再試行。権限の繰り返し要求なし。 |
| EX-02 | モデル/WASM初期化失敗 | 計測開始禁止、理由と再試行。外部取得に逃げない。 |
| EX-03 | タブ非表示/端末ロック | 欠測、停止。判定線を変更した場合は設置テストをやり直してから手動再開。 |
| EX-04 | 低fps/カメラフリーズ | 警告、必要時停止と欠測区間記録。 |
| EX-05 | 2人重なる/追跡喪失 | 不確実な加算を抑制。 |
| EX-06 | 端末回転/カメラ切替 | 計測を止め設定を確認し、トラッカー初期化後に再開。 |
| EX-07 | IndexedDB不可/容量不足 | 保存失敗を表示しCSV救出へ。 |
| EX-08 | 再読み込み/クラッシュ | 最後の保存結果を再表示。未観測時間は欠測。 |
| EX-09 | 同じ人が往復 | 方向ごとに1件ずつ、揺れは重複なし。 |
| EX-10 | 線に触れただけ | 安定した反対側に抜けなければ0件。 |
| EX-11 | セッション0件 | 「イベントはありません」、欠測の有無も説明。 |
| EX-12 | 0件で-1補正 | 0未満にできないと説明。 |
| EX-13 | 動画が非対応/破損 | 読めない理由。ファイル変更・送信なし。 |
| EX-14 | 動画シーク/ループ | 再解析確認、トラッカーと結果の再初期化。 |
| EX-15 | 保存済み記録の削除 | 誤タップ防止の確認。 |

## 11. ローカル動画入力（v0.5.0で評価）

**2026-10-11 Draft実装:** カメラとの入力切替、端末内ファイル選択・ドラッグ＆ドロップ、ブラウザ標準デコーダ、先頭からの動画通過解析、終了時の停止、実際の `sourceTimeMs` 出力、シーク・再解析前の確認、IndexedDBに動画内容を保存しない構成を実装した。[ADR-004](docs/ADR-004-LOCAL-VIDEO.md) を参照。5/15/60分の時間帯集計は実際に解析を行った時刻を示し、動画内時刻の集計とは区別して案内する。Chrome CIでは実動画の再生・解析経路を検証済み。Android/iOSの実機評価・現場精度評価は未完了で、正式採用判断は保留。


- ローカル動画ファイルをブラウザ標準デコーダで開き、1本の線を設置して人物通過数を解析。
- ファイル内容の送信/永続保存なし。必要な範囲でフレームをデコードし、ファイル全量の無駄なメモリ展開を避ける。
- `sourceTimeMs`で動画位置を記録。未終了の計測でシークした場合や既存の再解析操作では、追跡時系列を初期化する前に結果の破棄確認を行う。終了後の動画見返しは再解析と区別する。
- MP4/WebM等はブラウザ・OSでデコードできる形式のみ対応。FFmpeg内包/動画変換は別目的なのでv1.0に含めない。
- **v1.0の追加候補**であり必須中核ではない。条件未達時は開発計画・仕様とUIを明示的に変更して後続版へ延期する。

## 12. 受入基準

- `AC-01` 配布用の独立HTML1ファイルだけで、内包モデル/WASM/ローダー/必要なWorkerを使う実推論を開始できる。
- `AC-02` クリーン状態・外部ネットワーク遮断でも推論可能。通常運用の自動外部HTTP/HTTPS通信は0件。SDKメトリクスも含む。
- `AC-03` カメラ→判定線→方向別計測→補正/Undo→保存/CSVの一連操作が完結する。
- `AC-04` 明るい固定カメラ・人物の重なり少・全身または足元が映るという**公称標準条件**で、調整に未使用の真値付き**100件以上**のイベントを評価し、方向一致Precision/Recallともに95%以上をリリース判定目標とする。未達なら改善または対応設置条件を根拠付きで絞り独立データで再試験。公称対応条件が1つも合格しなければNo-Go。
- `AC-05` 立ち止まり、線付近の揺れ、往復、2人同時、短時間遮蔽、線分延長上の通行などを回帰検証する。
- `AC-06` 30分連続試験でクラッシュ、大量メモリ蓄積、復元不能なデータ損失がない。
- `AC-07` Windows Chrome/Edge、Android Chrome、iOS Safariで主要経路を実機確認。HTTPSと`file://`の可否は別管理し、未対応を明記。
- `AC-08` 映像を保存・送信せず、第三者SDK/Analytics等の自動通信なし。
- `AC-09` 日英UI、日英README、実UI日英スクリーンショット、SVG favicon、モデル/ランタイムの配布許諾記録、CIが揃う。
- `AC-10` 画面非表示・WASMエラー・保存不可・欠測を検知して、状態と次操作を表示。欠測時間を0件と扱わない。

## 13. 未確定事項と判断ゲート

| 論点 | 初期候補 | 決定ゲート |
|---|---|---|
| モデル | EfficientDet-Lite0 int8 | 内包・ライセンス・人物検出精度・サイズ・端末速度。 |
| 推論ライブラリ | MediaPipe Tasks Vision | WASM/loader内包・CSP・通信0・スマホ起動の実証。失敗なら代替。 |
| 推論の実行位置 | Worker優先 | `blob:` Workerの実機成立。非対応環境の代替方法の確認。 |
| WASM SIMD | 必須（実験中） | SIMD版のみ内包し、起動前にSIMD対応を判定。非対応端末ではカメラを起動せず案内する。iOS/Androidの実機テストが正式対応の条件。 |
| CSP | `connect-src 'none'` 第一候補 | 内部Blob fetchの実挙動を見て、外部通信禁止を維持。 |
| `file://` | 対応を目指す | OS/ブラウザのカメラ権限・CSP・Workerの実機結果を記載。 |
| 動画入力 | v0.5.0で検証 | 合格なら1.0搭載、未達は正式に次版へ延期。 |
| 物体モード | v1.0対象外 | 背景差分/物体追跡の別仕様・評価が必要。 |

## 14. 参照情報（2026-10-11に確認）

- Browser Kitty Guide（Project添付の共通設計原則）。
- MediaPipe Object Detector for Web: https://developers.google.com/edge/mediapipe/solutions/vision/object_detector/web_js
- `ObjectDetector.createFromModelBuffer()` API: https://developers.google.com/edge/api/mediapipe/js/tasks-vision.objectdetector
- MediaPipe Fileset Resolver（`WasmFileset`）: https://github.com/google-ai-edge/mediapipe/blob/master/mediapipe/tasks/web/core/fileset_resolver.ts.template
- MediaPipe detector models: https://developers.google.com/edge/mediapipe/solutions/vision/object_detector
- MediaPipe Privacy Notice（利用指標の送信に関する注意）: https://developers.google.com/edge/mediapipe/solutions/tasks
- ONNX Runtime Web の`wasmBinary`代替構成: https://github.com/microsoft/onnxruntime/blob/main/js/common/lib/env.ts
- MDN カメラ権限: https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia
- MDN Screen Wake Lock: https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API
- MDN CSP `connect-src`: https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/connect-src

---

**固定の決定:** 単一HTML内包・外部通信0は、どのバージョンでも延期・緩和不可。実装時のPR作成は可能だが、マージはユーザー本人が行う。

## 入力とモデルの準備 (v1.2.0)

- カメラは明示的に開始した後、端末の動画はファイル選択後に準備する。対応環境ではHTML内蔵のWorkerでモデルとWASMを展開し、検出器の起動・推論を行う。Workerを起動しただけで準備完了とはしない。初期化用の映像は件数や履歴に含めない。Workerの起動応答を待つ上限は120秒。カメラの許可を待つ時間や、互換経路の同期処理に対する応答時間保証ではない。
- Workerで映像処理できない環境には、同じ内蔵モデルを使う主スレッドの互換経路を残す。その場合は画面操作が一時的に遅くなり得ることを表示する。どの端末でも応答時間が一定、または起動が速くなるという保証はしない。
- 準備の中止や入力切り替え後に、古い処理が新しい入力の表示・カメラ・件数を変更してはならない。モデル準備の失敗と権限拒否・動画読み込みエラーを区別し、失敗後は入力を選び直して再試行できる。
- Workerによる1フレームの取得・推論は12秒を超えて応答待ちを続けない。検出器の実行に失敗したときは映像とWorkerを解放し、設置チェックを無効にする。計測中なら失敗したフレームの処理開始時点から欠測として記録し、現在の計測件数・CSV出力を保持する。カメラは再起動・設置チェック後に手動再開できる。動画は必要結果の書き出しを案内し、ファイル選択・新規解析が必要。互換経路の同期処理の応答時間は保証しない。

## 件数表示と再開 (v1.3.1)

- 幅320pxからの縦画面で、映像を表示したままでも件数専用表示でも、方向別の件数は9桁まで1行で読めるようにする。補正ボタンは縦横44px以上を保つ。
- 件数専用表示で再開したときは、入力元の状態、カウントの見出し、経過時間が固定バーと重ならないようにする。補正値と記録は維持する。
- 日英のヘルプで、方向名の変更、保存が復旧しない場合のCSV書き出し、終了済み動画の再選択と見返し、動画内時刻CSVの保存方法を案内する。集計方法、動画の照合方法、保存先は変更しない。

## 終了済み動画の見返し (v1.3.0)

- 終了済み動画の記録にだけ見返しを提供し、件数専用表示では映像を表示しない。記録のある状態での再解析は従来の確認を経る。見返しは別の映像要素を使用し、モデル・推論・計測・イベント履歴・保存内容を変更しない。既存の手動補正に見返し位置を流用しない。
- 開いている元動画を利用するか、利用者が再選択する。元の動画長が記録されている場合は長さを比較する（許容差250ms）。一致は同一ファイルの証明ではない旨を表示する。元の長さが不明なら明示確認が必要。選択した動画長が不明、互換性がない、読み込みに失敗した場合は既存結果を保持して再選択を案内する。動画内容・ファイル名・Blob URLを永続保存しない。
- 動画位置が記録されたイベントを50件ずつ一覧表示し、選択した記録時刻（または最大3秒前）へ移動して一時停止する。スマホ向けの動画選択の代替ボタンも用意する。範囲外の位置はエラーとし、誤った位置を表示しない。閉じる・記録切替・入力解放・ページ終了で専用映像を解放する。非表示タブでの見返し再生は停止する。

## Counts-only session view (v1.2.0)

- Opt in only after starting a session. Replace the rendered preview, overlay and setup controls with the two existing totals, correction/Undo actions, elapsed time, source and measurement status, pause/missing duration and immediate reveal, pause/resume, finish and camera stop controls. Source status is independent of the counting state: a paused live camera is still on.
- The media element and analysis are not restarted, reparented, changed or persisted by toggling the view. The view is never saved. Keep a completed file’s last frame hidden until the operator chooses Show preview. New and restored sessions use the normal workspace. Do not enter the view if the video is in native picture-in-picture.
- Maintain normal hidden-tab interruptions and coverage intervals; do not turn missing coverage into zero crossings. Corrections and exports use the existing ledger and schema.

## Workspace, Help and release metadata (v1.2.0)

- Start directly at the video source. Use one localized app title in the shared sticky header, with the canonical app icon, language button and Help. Do not put a version in the header. At 320px both language titles must fit, without clipping the controls.
- In the next-action area, setup check, file notes, storage notices and Help, use headings, text and spacing rather than tinted panels with a colored edge. Separate adjacent history rows with a rule. Keep the cause of an interruption and the partial/missing coverage label in text, not just a change in color.
- Before a source is available the desktop local-processing indicator stays at the upper right of the workspace; keep the existing ≤820px phone badge cutoff. The desktop footer shows version, MIT and a GitHub link; hide the footer at ≤610px. Live diagnostics belong beside the preview.
- Outside focused measurement, let both rows scroll together on desktop: the tally must never paint over the export panel or intercept its controls. Only focused measurement may pin the tally, with the settings/export row hidden. While the phone action dock is visible, reserve space for the dock and sticky header when scrolling keyboard focus into view.
- Choose wide versus narrow Help text at the same 820px workspace breakpoint. Mention the extra file picker only at its own breakpoint (≤767px, or a coarse pointer in a viewport ≤600px tall). Privacy, count limitations, both capture-stop actions and the final app information remain available in both layouts.
- In Help, keep the scrollable body, ×/Escape/backdrop dismissal (not a drag from the dialog onto its backdrop), focus and background-scroll restoration. The last disclosure in either language contains the numeric version (the footer keeps its v prefix), MIT, and UTC build time from the embedded build manifest (displayed to minutes; ISO timestamp available in the time element), with the full app license and dependency/model notices available offline.
- Show a contact highlight while dragging an editable line/endpoint, without altering geometry, pointer capture, keyboard moves or counting. Do not remove the native video file input or the mobile alternate picker. Idle source selection must not hide input errors. If the user switches inputs or opens another session during camera startup, a late permission grant must stop its tracks without attaching to the new view.
- A version-increasing main push is the release boundary; label that commit, never move an existing tag and never replace an already published release. Pages builds from main separately. See the release workflow for retry rules.

## v1.1.0 operation improvements (2026-11-07)

- Counting starts in optional focus view; pause, resume and finish remain accessible in a safe-area-aware phone dock. Settings/exports can be restored with the focus toggle.
- Crossings produce a transient +1 marker at the crossing point; latest direction and elapsed age are displayed without persisting coordinates or IDs. Overlay labels use the configured direction names. The lower-center detection point approximates the feet.
- Calibration reports actual samples, processing speed, directional test counts and a request to compare with observed crossings. No crossings does not distinguish no traffic from missed detection; no accuracy score is inferred.
- Local video defaults to sequential 100 ms samples, including frame zero and the last decodable position. Processing waits for each seek and inference; this is not every-frame analysis or a guarantee against misses. Existing playback analysis remains selectable. Unknown duration falls back explicitly to playback mode. Pause, finish, source replacement and hidden tabs invalidate in-flight seeks.
- Line placement offers horizontal/vertical/center presets. An optional rectangle is defined by left/right/top/bottom percentages (minimum 5% width/height); only foot points inside it enter tracking. The model still sees the full image. Leave observation space on both sides of the line. Invalid fields prevent starting. Area and method are recorded in configuration segments and restored when reviewing a session.
- Timeline bars show directions separately; partial/missing buckets use hatching plus the existing text. For video, buckets continue to represent analysis wall-clock time, not media time.
- Result summary includes final directional counts, active/missing duration and manual correction action count. Three existing BOM CSV exports can also be downloaded together in a native stored ZIP. A copy action exposes selectable text if Clipboard API access fails. No video is exported.
- Existing unverified physical device/30-minute/100+ real crossing accuracy gates remain open. No dependency, model or CSP permission is changed.


## v1.1.0 screenshot review corrections (2026-11-07)

Phone layouts (<=820px) hide the local-processing badge; Help retains the processing/privacy explanation. The public processing display contains fps only, with existing plain-language state/slow warnings. Developer model/timing/deferred/gap counters are not exposed.

Only A/B side markers remain on the image. Direction totals and correction buttons use one DOM instance: above the preview on phones, in the adjacent console on desktop. Phone preview height is bounded while counting; the fixed dock shows the applicable pause/resume action, finish, and settings/return. Ready sources also provide a setup-check/start action in the dock. Routine state boxes, unused alternatives and empty history messages are reduced; interruption reasons remain visible.

## 保存版のアプリ情報

- ヘッダーにはアプリ名、言語切替、ヘルプを置く。バージョン、本体ライセンス、GitHubリンクはPCのフッターに置き、幅820px以下ではこのフッターを隠す。編集や保存に使う操作は引き続き表示する。
- ヘルプの末尾には、最初は閉じた「アプリ情報」を置く。版、生成日時（UTC）、本体ライセンスの原文、ソースコードの入手先をオフラインで参照できるようにする。
- バージョン情報のコピーには公開情報だけを含める。入力内容とファイル名を除き、クリップボードが使えない場合は手動でコピーできるようにする。
- 配布する依存物を変更するときは著作権表示、原文、変更表示、ソース提供条件を確認する。`src/app-info.json` の同梱文書とハッシュを確認し、`scripts/expand-app-info.ps1` でビルド時に組み込む。
- 保存したHTMLをネットワークのない状態で開き、日英の切り替え、狭い幅での操作、ライセンスの末尾、キーボード操作、ヘルプを閉じた後のフォーカスを確認する。

## Runtime distribution (1.3.2)

- Bundle @mediapipe/tasks-vision 1.5.0 with its matching LICENSE and NOTICE in both offline variants. Verify all selected assets and the modified module against `src/mediapipe-distribution.json`. Fail on a missing or changed document or a logger transform mismatch.
- Keep the current model and its hash. Supply explicit Blob URLs, disable SDK usage logging at build time and retain `connect-src blob:`. Test actual inference without network access. The package notices and source references are available from About in both languages.
- Record the difference between the published npm and tagged WASM, including limits of the available source evidence, in `docs/MEDIAPIPE_1.5.0.md`.

## v1.3.3 — 操作要件

保存機能の初期確認中も映像領域が上下せず、判定線をキーボード操作すると枠が表示されます。解析完了時は最終フレームの時刻を保持したまま動画の末尾を表示します。

## v1.3.4 — 操作要件

ブラウザがバックグラウンドでの描画に対応していない場合、画面側の描画機能で動画を解析します。読み込みには成功しても最初のフレームで計測が中断する問題に対応しました。
