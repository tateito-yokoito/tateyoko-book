import unittest

from interview_polish_review import MEANING, VOICE, classify_claim, hearing_flags
from interview_source_polish import polish_story


def row(index, text, alternate=""):
    return {"音源":1,"秒":index*3,"終秒":index*3+2,"発言":text,"iPhone参考":alternate}


class PolishReviewTest(unittest.TestCase):
    def test_prioritizes_active_intent_without_repeating_uncertain_spelling(self):
        body="町の役に立つ会社や経営者が、一人でも多く育ってくれたらと思います。"
        words="町の役に立つ会社あるいは経営者をいかに排出できるかということもやっていきたいなと"
        material={"段落別の資料":[{"本文":body,"本人の元発言":[row(0,words)]}]}
        proposal=polish_story({"body":body},material,words)
        self.assertIn("経営者を、一人でも多く育てることも、やっていきたいなと。",proposal["body"])
        self.assertNotIn("排出",proposal["body"])
        self.assertTrue(hearing_flags(material)[0]["required"])
        self.assertEqual(proposal["edits"][0]["items"][0]["category"],MEANING)

    def test_restores_concession_without_flipping_the_original_point(self):
        body="もちろん相談者にとっては大きな問題ですから、大小ということはないんだけれども。"
        words=[row(0,"だから、相談をお受けするんだけども"),
               row(1,"もちろん大小の問題はあるかもしれないけど、"),
               row(2,"みんなみんな、それぞれの人にとって大きな問題だと思う")]
        material={"段落別の資料":[{"本文":body,"本人の元発言":words}]}
        source="".join(r["発言"] for r in words)
        draft=polish_story({"body":body},material,source)
        self.assertIn("大小の問題はあるかもしれないけど",draft["body"])
        self.assertIn("それぞれの人にとって大きな問題だと思う",draft["body"])
        self.assertNotIn("大小ということはない",draft["body"])

    def test_a_reason_already_expressed_in_the_linked_paragraph_is_voice(self):
        source="いい学校だよって教えてもらったもんだから"
        body="良い学校だと聞きました。「それいいね」と思って子に紹介したんです。"
        material={"段落別の資料":[{"本文":body,"本人の元発言":[row(0,source)]}]}
        item={"kind":"理由","source":source,"anchor":source,"part":1,"cueStart":0}
        self.assertEqual(classify_claim(item,material),VOICE)
        self.assertEqual(polish_story({"body":body},material,source)["body"],body)

    def test_a_conflicting_transcript_for_unincluded_detail_is_optional(self):
        material={"段落別の資料":[{"本文":"大学を紹介しました。",
                                 "本人の元発言":[row(0,"飛び教学可能で","飛びキュ学可能で")]}]}
        self.assertFalse(hearing_flags(material)[0]["required"])
