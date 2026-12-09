# 購入・制作開始 TEST リリース候補

[HP未認証購入の操作入口](https://tateyoko-book-purchase-rc.vercel.app/?hp_checkout_test=1)

未ログインで架空の申込みを作り、Stripeのサンドボックスでテストカード決済を行った。Stripeから候補版の署名付き申込み控えへ自動復帰し、「入金済み」と「本人確認してBOOKへ」が表示された。TEST DBの支払い記録も照合した。ブラウザ自動テストではカード欄が利用できず、操作ブラウザではカード欄が表示されて決済が完了した。同一の実決済注文を使ったメール／LINE認証と最初の回答の確定保存は未確認。

操作時は受信できるTEST用メールアドレスを使用する。支払い後は候補版の控えから「本人確認してBOOKへ」に進む。Stripeの「サンドボックス」表示を確認してから[公式テストカード](https://docs.stripe.com/testing)を使う。

## 再現

TESTの公開接続情報で `npm ci`、`npm run build` を実行する。ビルド時に `VITE_TEST_PURCHASE_RELAY=true`、`VITE_PUBLIC_TEST_MODE=true`、`VITE_EXPERIENCE_V2_TEST_ONLY=true`、`VITE_EXPERIENCE_NOTIFICATIONS_ENABLED=false` とTESTの `VITE_SUPABASE_URL`、`VITE_SUPABASE_ANON_KEY` を指定する。`node scripts/previews/purchase-release/package.mjs <TESTデプロイ用ディレクトリ> dist` でVercelのビルド出力を作る。

個別申込みのEdge FunctionにはTESTの稼働版v24から回収したソースと架空の見本データを収録した。候補版の申込み確定、Stripe決済開始、個別申込み管理は `individual-application-candidate-checkout` に接続する。候補版の復帰先は固定TEST URLとし、通知はTEST宛てに限定する。個別申込みの既存関数は置き換えていない。本番側の個別申込み関数への置き換えには、本番運用版との差分照合が必要。

TEST管理画面の個別申込みでは、プレミアムBOOKと聞き取りに追加冊子を含めた見積もりを発行する。TEST DBのロールバック付き検証で、追加冊子2種を含む135,000円について、入金確認済み申込みから新規BOOK、注文の4明細、聞き取りの日程相談を一度だけ作り、制作期限が始まらないことを確認した。実メール配信を伴う再送の通し確認は未実施。
