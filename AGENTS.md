# たて糸♾️よこ糸の本番リリース

ユーザーから本番反映を頼まれたら、GitHub上の最新版の [本番リリース手順](docs/production-release-procedure.md) に従う。Vercelの本番公開、Supabase本番のDB・Edge更新、Stripe本番の切替は同じリリースロックの対象にする。 `scripts/deploy/production-release-lock.mjs` で先行リリースの完了を待ち、取得後の公開配備を基点に統合・照合する。競合の解消と影響範囲の再検証を終えてから切り替える。反映後の動作確認とGitHub台帳の更新まで担当する。

古いチェックアウトにスクリプトがない場合は、GitHubの `codex/production-release-ops` にある最新版を取得する。共同作業では、各担当の変更を保持したまま専用のブランチやworktreeを使う。
