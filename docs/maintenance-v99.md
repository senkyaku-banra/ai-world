# AI WORLD Ver.9.9 — メンテナンス
- 保存キー `aiworld_v2` と既存セーブ形式は維持。新規のAI通信・外部依存なし。
- index.html のスクリプト順序は依存関係順。旧バージョン名付きフォルダも現行で使うものがあるため、名前だけで削除しない。
- すべての現行アセットは同じキャッシュ更新番号を使う。

## 責務
| ファイル | 内容 |
| --- | --- |
| assets/v9/core.js | 共通状態・データ正規化 |
| assets/v93/storage.js | セーブ・読み込み・利用上限 |
| assets/v94/navigation.js | 画面切替・作品管理 |
| assets/app/story-prompt.js | 物語AIに渡す指示・出力形式 |
| assets/v95/story-engine.js | AI通信・応答解析・物語更新 |
| assets/app/player-status.js | 主人公情報の解析・更新・カード表示 |
| assets/app/player-status.css | 主人公カードの装飾（元のCSSの順序を維持） |
| assets/v93/device.js | 端末・記録・図鑑等の表示 |
| assets/v93/rpg.js | 所持品・装備・所持金・人間関係 |
| assets/v95/characters.js | 予定キャラ・遭遇・図鑑 |
| assets/v95/story-view.js | 物語表示・セリフ |
| assets/v94/images.js / editor-images.js | 画像管理・一括登録 |
| assets/v9/social-data.js / social-view.js / phone.js | SNS・電話 |
| assets/v91/appraisal.js | 鑑定記録 |
| assets/v9/startup.js | 初期化・イベント登録 |

## 更新前の確認
リポジトリ直下で Node.js のみで `node tests/v99-regression.cjs` を実行。アセット参照・構文・旧セーブ・主人公ステータス・巻き戻し用記録・AIプロンプト・JSON解析・所持金と所持品の基本回帰を確認する。実際のAI通信やSafari実機での確認は別途必要。
新機能を追加する前に既存の担当ファイルを確認し、保存形式を変更する場合は旧データ・セーブ枠・巻き戻しとの互換テストを追加する。
