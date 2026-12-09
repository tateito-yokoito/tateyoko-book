# 採用済み回答UIと本流の対応

現在の本番公開ソースは、2026-10-30 に PR #17 で統合した `main` の `834d7c4309bb9fdde47e1b9606f64ffdf1186424` です。Vercel deployment ID `dpl_DpfwED6ui26A4ViBUJti4w81hwED`、回答アプリと入口 JavaScript アセットの実測 SHA-256 を `scripts/deploy/production-source.json` に記録しています。先行公開は 2026-10-29 の `codex/unified-answer-release-20261029`、`e190355cc332d9c98b69b69160d2d4dfed4de963` でした。

本番ビルド前に `node scripts/deploy/check-production-source.mjs` を実行します。公開コミットが候補コミットの祖先でなければビルドを停止します。通常の `npm run build`（Vercel の Git 連携ビルドを含む）でも回帰テストと成果物の回答 UI を確認します。`build-production.mjs` も同じ検査を行います。別の手順で直接本番にデプロイせず、このビルドを経由してください。

独立 worktree で公開した場合は、本流へ戻すまで次の本番公開を行わないこと。公開・本流統合・DB 適用はそれぞれ別に承認を得ます。将来の本番デプロイ後は、公開コミットと deployment ID をこの記録に更新し、`node scripts/deploy/check-production-source.mjs` の結果を作業報告へ添えます。

Vercel の Production 環境は `main` を追跡している。したがって `main` への PR マージは本番デプロイを自動開始する。統合承認だけでマージせず、マージが起動する本番デプロイについても事前に別途承認を得る。DB マイグレーションは Git のマージや Vercel のビルドでは適用しない。

回答 UI の機能テストは `node --test scripts/tests/answer-text-draft.test.mjs scripts/tests/story-request-composer-progress.test.mjs scripts/tests/story-request-book.test.mjs scripts/tests/theme-extra-selection.test.mjs scripts/tests/trial-written-retention.test.mjs`、成果物テストは `node scripts/tests/answer-experience-release.mjs dist` です。実録音・LINE 送信・本番保存を伴う動作は、ビルド検査とは別に TEST または承認済み本番操作で確認します。

公開デモ（`/demo`）は、本番アプリと同じ成果物で毎回更新します。本番ビルドでは家系図とデモの回帰テストを行い、`/demo` が共通の入口を使うことを検査します。本番公開後は `node scripts/deploy/check-production-demo.mjs` で、トップ・家族アプリ・デモが今回のビルドを配信していることを確認し、デモから今回の変更箇所を開いて確認します。家系図・BOOKのデモデータを変更したリリースでは、再訪時のブラウザ内の編集データも確認対象に含めます。

当時のローカルDB定義は `docs/answer-ui-applied-db-snapshot/` に参照用として追跡します。実環境のマイグレーション履歴番号と元ファイル名が異なるため、通常の `supabase/migrations/` へは置きません。


2026-10-30 の TEST 実保存では、無料3問の文章2件と音声1件を確認。録音ファイルは TEST Storage に存在し、文章の下書きは確定後に破棄状態になった。再読み込み後も回答を確認した。TEST の期限設定は無効だが、旧文字トリガーが期限を作ったため、音声と同じ有効スイッチを確認する修正を `202610300001_align_written_trial_retention_feature_flag.sql` に分離し、TEST に適用した。本番 DB には未適用。既存の誤作成された TEST 期限行は今回削除していない。

## 本番の配備とソースの照合

本番ビルドは、Vercel CLI にサインイン済みの環境で、GitHubへ保存したクリーンなチェックアウトから実行します。候補の参照を `RELEASE_GITHUB_REF` に完全なブランチ名またはタグ名で指定します。例は `refs/heads/codex/book-layout-release` です。Vercel CLI を別の場所から使う場合は `RELEASE_VERCEL_CLI` に実行ファイルのパスを指定できます。

本番ビルドは `node scripts/deploy/check-production-source.mjs --live` を実行します。公開ドメインの配備IDと配備元コミットを記録と照合し、候補のHEADがGitHub上の参照と一致し、現行本番ソースを祖先に持つ場合にビルドします。ソースの所在が未確定の配備、未コミットの差分を含む配備、配備記録と公開ドメインの不一致があれば、先に復元・照合します。

切り替える前に承認対象の差分と公開済み機能の維持を確認します。静的な成果物をCLIで配備する場合は、ソースの完全なSHAを `releaseGitSha` メタデータにも付けます。切り替え後、公開ドメインの配備IDと主要な動作を確認し、配備ID、GitHubのコミットへのリンク、成果物のSHA-256一覧、直前の復旧用配備IDを配備記録に添えます。

2026年12月8日の現行配備は、ソースの対応を復元できるまで統合の基点に使えません。組版・購入のTEST検証と本番切り替えは分けて管理します。
