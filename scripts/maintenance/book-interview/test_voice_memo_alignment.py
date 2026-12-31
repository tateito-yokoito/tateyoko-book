import unittest
from voice_memo_alignment import align, alternatives, compare
from interview_reference_terms import reference_term_candidates

class Matching(unittest.TestCase):
    def test_overlap(self):
        rows=[dict(id="1:1",part=1,speaker="narrator",start=0,end=3,text="山本さんに教わった"),
              dict(id="1:2",part=1,speaker="interviewer",start=3,end=6,text="どこで")]
        gaps=align(rows,[(1,2,"山元さんに教わった"),(3,4,"どこです"),(6,7,"別")])
        self.assertEqual(gaps,[[6,7,"別"]])
        self.assertEqual(alternatives(rows),{"1:1":"山元さんに教わった"})
        self.assertEqual(reference_term_candidates([dict(source="a",segments=rows)])[0]["term"],"山本さん")
        rows[0]["confirmedNames"]={"山本さん":"山本さん"}
        self.assertFalse(alternatives(rows))

    def test_wrong_source(self):
        with self.assertRaises(ValueError):
            compare(None,dict(sha256="a"),dict(source="b"))
    def test_empty(self):
        self.assertEqual(align([],[]),[])
        self.assertEqual(alternatives([dict(speaker="narrator")]),{})

    def test_stitch(self):
        from voice_memo_alignment import stitch
        a=dict(start=1,end=5,text="夏は海で遊んだ")
        b=dict(start=3,end=7,text="海で遊んだ。それから帰った")
        c=dict(start=2,end=9,text="別の言葉")
        merged=stitch([a,b])
        self.assertEqual(merged[1]["text"],"それから帰った")
        self.assertEqual(merged[0]["end"],merged[1]["start"])
        self.assertTrue(stitch([a,b,c])[-1]["boundaryReview"])
        self.assertEqual(len(stitch([a,a])),1)
        self.assertEqual(a["end"],5)
