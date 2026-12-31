import unittest

from interview_source_polish import polish_story


def source(*words):
    return [{"発言": word,"音源":1,"秒":i*2,"終秒":i*2+1} for i,word in enumerate(words)]


class PolishSourceTest(unittest.TestCase):
    def test_restores_reason_and_wish_without_rewriting_neighbors(self):
        current = "好きに過ごしてほしいです。故郷や世界の誰かのためになったらうれしいです。祭りにも行きました。"
        rows = source("好きなことをやって","故郷の町で育ったわけだから",
                      "故郷と世界に貢献する人になってほしいなと", "そう思ってるんですよね")
        result=polish_story({"body":current},{"段落別の資料":[{"本文":current,"本人の元発言":rows}]})
        self.assertIn("故郷の町で育ったわけだから、故郷と世界に貢献する人になってほしいなと、そう思ってるんですよね。",result["body"])
        self.assertTrue(result["body"].startswith("好きに過ごしてほしいです。"))
        self.assertTrue(result["body"].endswith("祭りにも行きました。"))

    def test_does_not_replace_a_sentence_with_additional_dates(self):
        current="昭和二十年に、故郷や世界の誰かのためになったらうれしいです。"
        rows=source("故郷の町で育ったわけだから","故郷と世界に貢献する人になってほしいなと")
        result=polish_story({"body":current},{"段落別の資料":[{"本文":current,"本人の元発言":rows}]})
        self.assertEqual(result["body"],current)

    def test_keeps_causes_next_to_a_source_matched_consequence(self):
        first="一言お祝いの言葉をお伝えしたいな、という思いがあったんです。初めは立てなかったんだけども。"
        second="退院できるようにしたいという思いがあって。先生が応援してくれました。"
        rows=source("一言お祝いの言葉をお伝えしたいなという","思いがあったので",
                    "最初は立てなかったんだけども","退院できるようにしたいという思いがあって")
        story={"body":first+"\n\n"+second}
        result=polish_story(story,{"段落別の資料":[{"本文":first,"本人の元発言":rows},
                                                   {"本文":second,"本人の元発言":[rows[-1]]}]})
        self.assertIn("思いがあったので、退院できるようにしたいという思いがあって。",result["paragraphs"][0])
        self.assertEqual(result["paragraphs"][1],"先生が応援してくれました。")
