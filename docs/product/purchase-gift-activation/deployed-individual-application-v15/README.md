# 個別WEB申込みの稼働版照合

本番Supabaseの管理メタデータを読み取り、2026年12月8日時点で稼働していた Edge Function `individual-application` v15 のバンドルと、申込み関連の適用済みマイグレーション2本を保存した。マイグレーションは適用履歴のSQLを保存している。このディレクトリはレビュー用アーカイブであり、デプロイ対象には入らない。

| ファイル | 調査基点 d5863a3 との比較 |
| --- | --- |
| [関数本体](./supabase/functions/individual-application/index.ts)・[確認メール](./supabase/functions/individual-application/confirmation-email.ts) | 基点には収録されていない |
| [共有モジュール](./supabase/functions/_shared/experience-commerce.ts)・[期限計算](./supabase/functions/_shared/individualApplicationDeadline.js) | 基点と一致 |
| [書面参照情報](./legal/documents.json) | 基点と差分あり。稼働バンドル側を保存 |
| [個別WEB申込み](./supabase/migrations/20261204164328_individual_web_applications.sql)・[受付番号](./supabase/migrations/20261205044725_individual_application_receipt_number.sql) | 本番の適用履歴に存在し、基点には収録されていない |

デプロイバンドルが参照する `scripts/previews/bank-transfer-application/offer.json` には振込先などの運用情報が含まれるため、Gitに収録していない。実契約・受付控え・入金・通知履歴のレコードも取得していない。95,000円の既存契約を含め、本番の関数、DB、書面、入金、通知への変更は今回の照合に含まれない。

今後アプリへ接続する際は、保存した申込みの読取・受付番号・支払確定・通知の挙動を基準にし、既存のアプリ用マイグレーションと重複しない追加変更にする。稼働設定のJWT検証は無効だが、関数内で公開トークンの操作と管理認証を必要とする操作を分岐している。
