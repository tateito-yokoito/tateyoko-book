# 購入・制作開始 TEST リリース候補

[HP未認証購入の操作入口](https://tateyoko-book-purchase-rc.vercel.app/?hp_checkout_test=1)

未ログインで架空の申込みを作り、Stripeのサンドボックスでテストカード決済を行った。Stripeから候補版の署名付き申込み控えへ自動復帰し、「入金済み」と「本人確認してBOOKへ」が表示された。TEST DBの支払い記録も照合した。ブラウザ自動テストではカード欄が利用できず、操作ブラウザではカード欄が表示されて決済が完了した。同一の実決済注文を使ったメール／LINE認証と最初の回答の確定保存は未確認。

操作時は受信できるTEST用メールアドレスを使用する。支払い後は候補版の控えから「本人確認してBOOKへ」に進む。Stripeの「サンドボックス」表示を確認してから[公式テストカード](https://docs.stripe.com/testing)を使う。

## 再現

TESTの公開接続情報で `npm ci`、`npm run build` を実行する。ビルド時に `VITE_TEST_PURCHASE_RELAY=true`、`VITE_PUBLIC_TEST_MODE=true`、`VITE_EXPERIENCE_V2_TEST_ONLY=true`、`VITE_EXPERIENCE_NOTIFICATIONS_ENABLED=false` とTESTの `VITE_SUPABASE_URL`、`VITE_SUPABASE_ANON_KEY` を指定する。`node scripts/previews/purchase-release/package.mjs <TESTデプロイ用ディレクトリ> dist` でVercelのビルド出力を作る。

個別申込みのEdge FunctionにはTESTの稼働版v24から回収したソースと架空の見本データを収録した。Stripe決済開始だけを `individual-application-candidate-checkout` に接続し、候補版の固定TEST URLに復帰する。個別申込みの既存関数は置き換えていない。本番側の個別申込み関数への置き換えには、本番運用版との差分照合が必要。
