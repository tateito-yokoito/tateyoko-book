# 郵便番号データ

出典は日本郵便「住所の郵便番号（1レコード1行、UTF-8形式）」の全国版（2026年11月30日更新分）。

https://www.post.japanpost.jp/service/search/zipcode/download/utf-zip.html

最新の全国版ZIPを取得して `python3 scripts/update-japan-postal-data.py /path/to/utf_ken_all.zip` を実行する。ブラウザーは郵便番号の先頭1桁に対応するファイルを読み、7桁の検索はブラウザー内で行う。
