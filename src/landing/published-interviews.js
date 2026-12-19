// 掲載許可を得た公開用の原稿だけを追加。空なら見出しも含めて非表示。
// 下の例を配列内にコピーし、項目を埋める。id は重複しない固定値。
// { id: 'voice-001', name: '表示名（敬称なし）', title: '見出し', text: 'ご本人の言葉',
//   theme: 'プラン名', age: '年代', role: '肩書き' }
// theme・age・role は省略可。写真なしならアイコンを表示。
// 写真を使う場合は公開用の画像を public/site/ に置き、portrait に /site/ から始まるパスを指定。
export const interviews = [];
