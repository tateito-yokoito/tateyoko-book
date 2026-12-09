# 購入・制作開始 TEST リリース候補

[HP未認証購入の操作入口](https://tateyoko-book-test-8km9a3gzv-tateito-yokoito.vercel.app/?hp_checkout_test=1)

未ログインで架空の申込みを作り、Stripeのサンドボックスでテストカード決済を行った。申込み控えの「入金済み」と「本人確認してBOOKへ」まで確認した。ブラウザ自動テストではカード欄が利用できず、操作ブラウザではカード欄が表示されて決済が完了した。同一の実決済注文を使ったメール／LINE認証と最初の回答の確定保存は未確認。

操作時は受信できるTEST用メールアドレスを使用する。支払いの前に申込み控えのURLを手元に保存する。Stripeからの自動遷移先は従来のTESTドメインなので、支払い後は保存した候補版の控えを開く。Stripeの「サンドボックス」表示を確認してから[公式テストカード](https://docs.stripe.com/testing)を使う。

## 再現

TESTの公開接続情報で `npm ci`、`npm run build` を実行する。ビルド時に `VITE_TEST_PURCHASE_RELAY=true`、`VITE_PUBLIC_TEST_MODE=true`、`VITE_EXPERIENCE_V2_TEST_ONLY=true`、`VITE_EXPERIENCE_NOTIFICATIONS_ENABLED=false` とTESTの `VITE_SUPABASE_URL`、`VITE_SUPABASE_ANON_KEY` を指定する。`node scripts/previews/purchase-release/package.mjs <TESTデプロイ用ディレクトリ> dist` でVercelのビルド出力を作る。

個別申込みのEdge FunctionにはTESTの稼働版v24から回収したソースと架空の見本データを収録した。稼働中の関数を置き換えずに候補版UIを検証した。本番側の個別申込み関数への置き換えには、本番運用版との差分照合が必要。
