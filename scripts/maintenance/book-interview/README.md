# インタビュー音声を既存BOOKへ登録する手順

録音の通し文字起こしから編集済みの語りと対応する音声を組み立て、既存のBOOKに登録するための運用スクリプトです。

語りの構成・本文編集・確認には、[連続インタビューの編集基準とプロンプト](editing-standard.md)を使います。

## 基準音声の照合

[収録手順](interview-operator-guide.md)で控えた時刻と文字起こしの照合対象を、当該BOOKの非公開作業領域に用意します。既存のローカル環境の NumPy、sherpa-onnx、話者埋め込みモデルを使います。

```sh
python review_speakers.py --manifest /path/to/private-inputs/speakers.json \
  --pcm /path/to/private-inputs/pcm --model /path/to/speaker.onnx \
  --output /path/to/private-review/speaker-review.json
```

JSONの `references` に `speaker`（`narrator` または `interviewer`）、`part`、`start`、`end` を持つ配列を入れます。任意の `calibration` には、基準や照合対象に含めていない別の単独発話を同じ形式で指定します。`intervals` に `id`、`part`、`start`、`end` を入れます。時刻は録音ファイルの先頭からの秒数です。PCMは `part-N.wav`、16 kHz、モノラルのPCM16です。

出力は、区間ごとの双方基準と本人のみの照合、確認が必要な短い区間・区間内での判定の割れです。校正用の区間が揃わない場合は類似度を手がかりとして確認します。音声や特徴ベクトルは出力せず、照合結果も当該BOOKの非公開レビューでのみ使います。従来の自動話者識別、文字起こし、文脈との照合後に本文の採否を決めます。

## 準備から登録まで

1. 利用権限があるローカルの作業領域に録音、文字起こし、編集データ、対象BOOKの設定を置きます。長時間の録音はタイムスタンプ付きで文字起こしし、話者情報を重ねます。話者を判断できない箇所は推定として扱います。
2. Python と `imageio-ffmpeg` を用意します。各録音の16 kHz・モノラルWAVを `pcm/part-N.wav` に置きます。`timeline.json` は `part/start/end/text`、`chunks.json` は `part/duration`、`questions.json` は `seq/id/chapter` を持つオブジェクトの配列です。時刻の単位は秒です。
3. `revision-stories.txt` に一話ごとのデータを記入します。各見出し行は `テーマ|タイトル|質問番号|1:00:00-00:30,2:00:15-00:35|確認メモ`、その次の行から本文です。質問番号の先頭に `+` を付けると独立したタイトルを使い、後続の番号を関連質問として保持します。語り同士は単独行の `===` で区切ります。補足の `production-extra-stories.txt` は `テーマ|タイトル|出典範囲` と本文を同じ区切りで記入します。
4. `stage_book_interview.py --work /path/to/private-inputs --output /path/to/private-batch/audio --batch <uuid>` で音声とマニフェストを作ります。音声のデコードと長さを検証します。マニフェストには本文、元音声の時刻、対応する質問ID、音声のサイズとハッシュが含まれます。
5. 承認済みの音声だけを対象BOOKの非公開音声バケットにアップロードします。フォルダは `{owner_id}/{project_id}/interview-{batch}`。Storage APIかダッシュボードのファイル操作を使い、個々の音声ファイルの存在とサイズを確認します。
6. private configに `project_id`、`owner_id`、`subject_id`、`batch_id`、`prefix`、`themes` を設定します。`themes` はテーマ名から `[theme_code, theme_order]` へのマッピングです。必要なら `story_order` にタイトルの配列、`title_for_order` に表示順を扱うため追加の問いとして載せるタイトルを指定します。
7. `build_book_import_sql.py --manifest <private-json> --config <private-config> --template import_book_interview.sql --output <private-sql>` でロールバック版を生成します。質問IDと順番の両方で保存衝突を確認し、既存回答があれば追加の問いを使います。登録前に同じSQLのロールバック版で検証します。検証後に `--commit` でコミット版を生成して実行し、件数、音声、年輪、収録選択を確認します。
8. 制作画面から語りの編集、再生、写真添付、紙面プレビューを確認します。完成確定は制作管理者が通常の画面で行います。

家族アプリの標準パス `family/<project_id>/<actor_id>/<file>` にアップロードする場合は、通常のアップロードが作る `family_uploads` の相当レコードも必要です。音声オブジェクトの存在とサイズを確認した上で、該当のBOOK・担当者・回答IDに紐づく確定済みの音声として登録し、制作管理者の権限で再生を確認します。オブジェクトの公開設定や既存のアクセス規則を変更する必要はありません。

録音、個人情報を含む入力・生成物・SQL、事業者の認証情報はこのディレクトリやGitに入れません。

## レビューの出力と本番反映

`export_editor_review.py --stories <private-json> --coverage <private-json> --output <private-md>` で、本文と録音順の対応表を一つのMarkdownに出せます。本文は `id/theme/title/body/spans`、対応表は `part/from/to/speaker/text/status/reason/story_ids` の配列です。 `spans` は `part/from/to` の配列で、時刻は元録音の先頭からの秒数です。元ファイルとの対応と再生先は、非公開のレビューで管理します。

既存のBOOKを差し替えるときは、現行の回答、質問、版履歴、写真・音声の参照、公開範囲、収録順、制作確定の状態を先に取得します。承認済み本文と音声を別の収録候補として用意し、変更前の質問の状態と収録選択を復元できる形で保管します。変更後は制作管理者として新しい収録内容と紙面プレビューの元データを確認します。

実案件では、文字起こしからレビューまでの処理時間と、担当者が試聴・訂正に使った時間を別々に記録します。判定した発言のうち、本人の取りこぼしと他の話者の混入を件数と分母で記載します。

## 管理画面のローカルTEST

Macの隔離された案件ディレクトリを `interview_test_admin.py --case <private-directory> --models <local-model-directory>` で開く。発行されるURLは127.0.0.1に限定される。URL、音源、文字起こし、レビュー、モデル、校正データはGitに入れない。ローカルTESTの本棚とWeb BOOKは完成状態を確認する検証画面であり、共有TESTの家族アプリや公開設定を変更しない。

ローカルモデルは `mlx-whisper` 用の `whisper` ディレクトリと `sherpa-onnx` 読み込み用の `speaker.onnx` を置く。初回原稿は文字起こしの本人候補を時系列・テーマに整理した抽出原稿。話者が不明な区間は文字起こしから候補へ戻せる。生成後の初回原稿は固定し、編集は別の版に保存する。反映と完成確定は明示操作とし、レビュー保存後に別版で上書きされた場合は読み直す。

過去の承認版と比較する場合は、初回生成と手直し後の保存を済ませてから `compare_interview_draft.py --first <初回JSON> --edited <レビューJSON> --approved <比較先JSON> --output <非公開Markdown>` を使う。時間の重なりを索引にし、意味・本人の発言かどうかは元音声と対照して確認する。

「取り込み用の本文・肉声を書き出す」は選択済みの語りを対象とし、元音源から区間を切り出したM4Aと既存インポート用マニフェストを案件内の `export-<版>` に置く。現行の対象BOOKを更新する前に、別途、上記のロールバック検証を行う。


### 既存の管理画面から開く

共有TESTのSupabase URLと同プロジェクトのanonキーを環境変数に設定し、
`INTERVIEW_TEST_WORKER_URL_FILE` にMac上の処理サービスが発行したURLを保持する非公開ファイルを指定します。
`vite --mode interview-test` で立ち上げた管理画面（`/?admin=1&interview_production=1`）で、
共有TESTの運営責任者としてログインします。特定の運営担当者にこのMacでのTEST操作を許可する場合は、URLファイルにサフィックス `.operator-email` を付けた非公開ファイルに、その本人確認済みメールアドレスを1件だけ保存します。これらのファイルや個人データはGitに含めません。
公開TESTの静的配信や本番ビルドにこのメニューは含まれません。

「原稿生成を開始」から文字起こし・話者照合・原稿抽出と確認候補の分離まで一度に進みます。
基準音声を省略したときは話者を推測で確定せず、発言を要確認に残します。
原稿は抽出をベースにする試行であり、書籍向けの自動編集や録音済み案件間の差分反映は検証段階です。
管理画面を閉じても、処理サービスが動作中なら処理を続けます。再起動時は文字起こし済み区間から再開できます。

管理画面のBOOK反映、Web BOOK、本棚はMac上のTESTデータに対する操作です。
共有TESTのBOOKへの取り込みは、既存の取り込み処理で対象BOOK・権限・音声の保護を確認してから行います。


### 申込みから制作案件を開く

共有TESTの架空申込みは、一覧表示、更新、案件確認、音源登録画面の起動時に再取得します。
[TEST用の一覧取得SQL](install-test-catalog.sql)は共有TEST（`zpswxefgfabzvxdbtyvq`）に限って適用します。
`INTERVIEW_TEST_WORKER_URL_FILE` にサフィックス `.service-key` を付けた権限600の非公開ファイルに、
同じTESTプロジェクトのサーバー認証キーを置きます。ブラウザーへは配信されません。
聞き取り・制作サポートの明細がある受付済みの架空申込みを対象にし、支払済みの注文と有効なBOOKが接続済みの行を `linked` にします。
BOOK未接続は `paid`、入金待ちは `unpaid` です。
サフィックス `.cases.json` の任意ファイルからは `localFixture: true` の端末内検証案件だけを読み込みます。

対象者・BOOKを確認して制作案件を開くと、音源を登録できます。追加インタビューの音源と編集履歴は別の回として保存し、
同じBOOK IDの作業用BOOKに集約します。各回の反映を再試行しても同じ版が別の回として増えることはありません。
`localFixture: true` は実データと分離した既存のMac内検証案件専用です。
