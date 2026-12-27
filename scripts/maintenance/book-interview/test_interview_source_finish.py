import unittest

from interview_source_finish import finish_paragraphs, finished_text, prepared_rows
from interview_source_first import literal_key
from interview_test_editor import edit_request


def row(number, text, alternate="", agreement=1):
    return {"id":f"1:{number}", "part":1, "start":number*3, "end":number*3+2, "speaker":"narrator",
            "text":text, "iphone":alternate, "agreement":agreement}


class FinishSourceTest(unittest.TestCase):
    def test_corroborated_kanji_only(self):
        samples = [row(1, "19日に入宿式があったんですよ", "19日に入塾式があったんですよ", .93),
                   row(2, "入塾式で塾頭として", "入塾式で塾頭として"),
                   row(3, "実施トレをして", "自主トレをして", .8)]
        result = prepared_rows(samples)
        self.assertEqual(result[0]["cleanedText"], "19日に入塾式があったんですよ")
        self.assertEqual(result[0]["finishCorrections"][0]["evidenceId"], "1:2")
        self.assertEqual(result[2],samples[2])
        self.assertNotIn("cleanedText",prepared_rows(samples[:1])[0])

    def test_keeps_the_reason_with_its_consequence(self):
        samples = [row(1,"そういう思いがあったので"),row(2,"退院できるようにしたんですよね")]
        paragraphs = list(finish_paragraphs(samples,limit=8))
        self.assertEqual(len(paragraphs),1)
        self.assertEqual(finished_text(samples),"そういう思いがあったので、退院できるようにしたんですよね。")
        _, guard = edit_request(samples,"今とこれから","理由","")
        rejected = guard({"body":"そういう思いがあったので。退院できるようにしたんですよね。"})
        self.assertEqual(rejected["body"],finished_text(samples))
        self.assertEqual(literal_key(rejected["body"]),literal_key("そういう思いがあったので退院できるようにしたんですよね"))
