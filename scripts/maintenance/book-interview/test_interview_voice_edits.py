import unittest

from interview_story_chat import voice_preserving_proposal


class VoiceEditsTest(unittest.TestCase):
    message = "もっと文字起こしに残っている本人の言葉をそのまま残す方針で整えて。"

    def compare(self, body, *utterances):
        story = {"title": "孫の話", "body": body, "sourceIds": ["1:1"]}
        material = {"段落別の資料": [{"本文": body, "本人の元発言": [
            {"発言": text, "音源": 1, "秒": start} for start, text in utterances
        ]}]}
        return voice_preserving_proposal(story, material, self.message)

    def test_general_voice_request_returns_source_backed_comparison(self):
        original = "孫にも、ただ学ぶだけじゃなくて、実践してほしいなと思います。"
        result = self.compare(original, (1, "やっぱりただ学ぶだけじゃなくて"),
                              (4, "実践してほしいなと、それは思うよね"))
        self.assertEqual(result["proposal"]["before"], [original])
        self.assertEqual(result["proposal"]["paragraphs"],
                         ["孫にも、ただ学ぶだけじゃなくて、実践してほしいなと、それは思うよね。"])

    def test_refuses_an_ambiguous_anchor_or_gap(self):
        original = "結局、みんなで大笑いしました。"
        self.assertIsNone(self.compare(original, (1, "大笑いしたんだけども"),
                                       (5, "大笑いしたんですよ")))
        self.assertIsNone(self.compare(original, (1, "大笑い"), (60, "したんだけども")))

    def test_keeps_words_inside_a_quote(self):
        self.assertIsNone(self.compare("「一同で、大笑いしました。」と聞いた。",
                                       (1, "大笑いしたんだけども")))
