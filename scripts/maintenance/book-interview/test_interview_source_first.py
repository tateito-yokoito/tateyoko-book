import unittest

from interview_editorial_round import excerpts, source_review
from interview_source_finish import finished_text
from interview_test_editor import edit_request


class SourceFirstTest(unittest.TestCase):
    def test_first_draft_keeps_reason_and_wish_when_model_summarizes(self):
        rows = [{"id": f"1:{i}", "start": i * 2, "end": i * 2 + 1,
                 "part": 1, "speaker": "narrator", "text": word} for i, word in enumerate((
                     "日本国民として", "生を受けてるわけだから",
                     "日本国に、あるいは世界に貢献するような人間になってほしいなと",
                 ))]
        _, parse = edit_request(rows, "今とこれから", "孫の話", "", [])
        self.assertEqual(parse({"body": "日本や世界の誰かの役に立てたらうれしいですね。"})["body"],
                         finished_text(rows))
        punctuated = "日本国民として生を受けてるわけだから、日本国に、あるいは世界に貢献するような人間になってほしいなと。"
        self.assertEqual(parse({"body": punctuated})["body"], punctuated)

    def test_source_cues_survive_excerpts_and_find_an_omitted_reason(self):
        words = ["好きなことをやって", "いい人生を歩んで", "自分で選んで", "孫には選んで",
                 "いい人生を歩んで", "自分の好きなこと",
                 "日本国民として", "生を受けてるわけだから",
                 "日本国にあるいは世界に", "貢献するような人間になってほしいなと"]
        rows = [{"発言": word, "音源": 1, "秒": i * 2, "終秒": i * 2 + 1} for i, word in enumerate(words)]
        material = {"段落別の資料": [{"本文": "孫には自分の好きなことをやって、いい人生を歩んでほしい。",
                                   "本人の元発言": rows}]}
        selected = excerpts(material)["段落別の資料"][0]["本人の元発言"]
        self.assertIn(rows[-2], selected)
        self.assertIn(rows[-3], selected)
        self.assertEqual(source_review(material)["result"], "要修正")
        material["段落別の資料"][0]["本文"] += "日本国民として生を受けてるわけだから、日本国にあるいは世界に貢献するような人間になってほしいなと。"
        self.assertIsNone(source_review(material))
