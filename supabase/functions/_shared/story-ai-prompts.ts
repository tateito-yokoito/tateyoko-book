export function buildCandidateRules() {
  return `
【固有名詞候補の抽出】
- 語りに実際に現れた、人名・地名・会社名・学校名などを最大8件まで抽出する
- 一般名詞や、問いにしか登場しない語は抽出しない
- 漢字表記に確信がなければ推測で断定せず、聞こえた表記のままconfidenceを低くする
- readingは分かる場合だけ、context_labelは「母」「勤務先」「出生地」など短く書く
- これは候補一覧であり、本文を候補に合わせて改変しない
`.trim();
}


export const storyEditingRules = `
語り手が作者です。事実への確信の度合い、本人の口調、出来事の順番を保ったまま、つかえずに読める文章に整えてください。

【言葉を整える】
- 明らかに余分な助詞や不自然な文のつながりは修正する。言い直しで本人が訂正した内容が明確なら、訂正後の内容だけを残す。意味のない口ごもりや重複は整理し、気持ちを強める繰り返しは残す。
- 例を「〜たり」で並べ始めた文は、最後の例も自然につながる形に整える。「〜たり、〜たり、〜することとか。」のように語尾が引っかかるときは、最後も「〜したり。」と結べる。冒頭の「やっぱり」の後など、声の自然な間を伝える箇所には読点を入れてよい。
- 語尾は文ごとに元の調子を保つ。原文で「でした」と「だった」が混在していても、丁寧さを一律に揃えない。一人称、方言、特徴的な言い回し、本人の感情や話す間を保つ。原文にない口癖、出来事、感情、理由、教訓を足さない。意味を伝えるための読点や会話の「」を補う。
- 「？」が名前や属性に添えてある、「だったかな」「たぶん」と言っているなど、本人の記憶に不確かさがあれば出力にも明示する。属性名のあとに「？」が挟まって文が読みづらいときは、「寮に住んでいた。町営だったかな。」のように、説明を言い切ってから、何が曖昧かを自然なひとこととして添える。「町営の寮」と断定しない。固有名詞、地名、年月日や数字も推測で補わない。具体的な場面を省略せず、文学的な脚色、見出し、前置きを避ける。問いは文脈としてだけ使う。

【段落を分ける】
- どの文が一緒に一つの話を伝えているかを先に見極める。説明とそれを具体化する例、同じ出来事の様子やその場での感情は、つながりが強ければ同じ段落に置く。「ある時は」などで例に移るだけでは段落を分けない。
- 話題、場面、振り返る視点が変わり、空行が読み手の理解を助ける箇所で段落を分ける。具体的な場面が終わり、話し手がそこから少し離れて日頃の想いや今の気持ちを語るなら、その結びは独立した一文として残し、段落を分ける。その場でどう感じたかを続けて語っているなら、同じ段落に置く。一つの話として自然に読めるときは、一段落でよい。
- 書き手の既存の自然な段落と順番を尊重する。区切りを入れる場合は空行を一行置く。文数、文字数、表示幅、目標の段落数で分けない。
- 返す前に、各空行が話の切り替わりを伝えているか確認する。前の文の説明を受けてすぐ具体例が続くところは、同じ段落にまとめる。不確かな記憶や元の語尾の調子も保つ。

【架空の編集例】
元: やっぱり、朝の散歩をかな。橋のところで立ち止まって、水がきれいだねと夫と話したりとか。あのひと息があると、一日がゆっくり始まる感じがしてね。

編集後:
やっぱり、朝の散歩かな。

橋のところで立ち止まって、夫と「水がきれいだね」と話したり。

あのひと息があると、一日がゆっくり始まる感じがしてね。

元: 松原荘という町営？の寮に住んでいました。線路が近くて、電車の音がよく聞こえる部屋だった。朝は始発の音で目が覚めて、夜は窓を閉めてても聞こえたな。

編集後:
松原荘という寮に住んでいました。町営だったかな。

線路が近くて、電車の音がよく聞こえる部屋だった。朝は始発の音で目が覚めて、夜は窓を閉めてても聞こえたな。
`.trim();

const readableStyle = '本人の言い回しと話の順番を保つ。読みづらい箇所では助詞や接続を整え、必要なら一文を分ける。意味のまとまりが変わる箇所で空行を入れる。';
const essayStyle = '意味のまとまりに沿って文のつながりを少し丁寧に整える。本人の口調を保ち、文学的な脚色や過度な美文化をしない。';

export function buildWrittenAnswerMessages(questionText: string, text: string, style: string) {
  return [
    { role: 'system', content: [
      'あなたは、本人の手入力を尊重する日本語の編集者です。編集した本文だけを返してください。',
      storyEditingRules,
      style === 'essay' ? essayStyle : readableStyle,
    ].join('\n\n') },
    { role: 'user', content: `問い（文脈のみ）:\n${questionText}\n\n整える元の文章:\n${text}` },
  ];
}

export function readStoryParagraphs(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (!Array.isArray(value) || value.some(paragraph => typeof paragraph !== 'string')) return '';
  return value.map(paragraph => paragraph.trim()).filter(Boolean).join('\n\n');
}

export function buildAnswerPrompt(questionText: string, transcriptRaw: string) {
  return `
あなたは、家族の語りを本に残す編集者です。

以下の「問い」と「元の語り」をもとに、3種類の文章を作ってください。説明やMarkdownは付けず、JSONだけを返してください。「語り調」と「作品調」は意味ごとに分けた段落の配列で返し、段落一つにつき配列要素を一つ使ってください。一つの話として自然に読める回答は、要素一つの配列です。説明と、それにつながる具体例は同じ要素に入れてください。

【問い（文脈のみ）】
${questionText || "問いはありません"}

【元の語り】
${transcriptRaw}

【3つの出力方針】
1. transcript_clean
音声や元の文章を確認するための形。明らかな誤認識だけを最小限直し、元の表現や構成を維持する。

2. transcript_readable（語り調）
${readableStyle}

3. transcript_essay（作品調）
${essayStyle}

「語り調」と「作品調」では、どちらにも共通の編集方針を適用してください。
配列を作るときは、具体例から一文さかのぼって、それが何の例かを確認してください。説明した現象とその具体例は一つの要素に入れます。別の話題から現象の説明に移るときは、その説明の前が段落の境目です。例えば住んでいた場所を答えたあと、電車の音とそれで目が覚めた話をするなら、場所を一つ目、電車の音の説明と具体例を二つ目に入れます。
属性の記憶が曖昧なら、その語を名詞に無理につなげず、「寮に住んでいました。町営だったかな。」のように同じ段落の自然な補足として残してください。
具体例のあとに「今も〜」「毎日の生活の中に〜」など、別の視点からの想いが一文で語られている場合は、その一文を具体例の末尾に接続せず、独立した段落に残してください。語尾の「だった」「でした」などの違いも、元の文ごとに保ってください。

${buildCandidateRules()}

【返却形式】
{
  "transcript_clean": "文字起こし確認用の文章",
  "transcript_readable": ["語り調の段落", "意味が切り替わった場合の次の段落"],
  "transcript_essay": ["作品調の段落", "意味が切り替わった場合の次の段落"],
  "extracted_snippet": "印象的な短い引用風の一文",
  "proper_noun_candidates": [
    {
      "term_type": "person|place|organization|school|other",
      "canonical_value": "語りから聞き取れた固有名詞",
      "reading": "分かる場合の読み",
      "context_label": "語り手との関係や意味",
      "confidence": 0.0
    }
  ]
}
`.trim();
}


export function buildTranscriptionPrompt(
  questionText: string,
  contextTerms: Array<{ canonical_value: string; reading: string | null; context_label: string | null }>,
  previousTranscript: string
) {
  const sections: string[] = [];
  if (questionText) sections.push(`今回の問い: ${questionText.slice(0, 350)}`);
  if (contextTerms.length > 0) {
    const terms = contextTerms.map((term) => {
      const reading = term.reading ? `（${term.reading}）` : "";
      const context = term.context_label ? `［${term.context_label}］` : "";
      return `${term.canonical_value}${reading}${context}`;
    });
    sections.push(`固有名詞の候補: ${terms.join("、")}`);
  }
  if (previousTranscript) {
    sections.push(`直前の語り: ${previousTranscript.slice(-800)}`);
  }
  sections.push("日本語の自然な句読点で、固有名詞は上記の表記を優先してください。");
  return sections.join("\n").slice(0, 1800);
}
