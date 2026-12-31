import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from interview_clean_text import cleaned_rows, confirm, saved_clean_text, story_comparison
from interview_reference_terms import editor_text
from interview_test_worker import group
from interview_transcript_gate import read


class InterviewCleanTextTests(unittest.TestCase):
    def test_keeps_speakers_and_words_while_normalizing_the_count(self):
        rows = [
            {"id": "q", "speaker": "interviewer", "text": "どんなことがありましたか", "part": 1, "start": 0, "end": 2},
            {"id": "a", "speaker": "narrator", "text": "4回ぐらいかと思いました", "part": 1, "start": 2, "end": 5},
        ]
        self.assertEqual([r["speaker"] for r in cleaned_rows(rows)], ["interviewer", "narrator"])
        self.assertEqual(cleaned_rows(rows)[1]["clean"], "四回ぐらいかと思いました。")
        self.assertEqual(rows[1]["text"], "4回ぐらいかと思いました")

    def test_manuscript_uses_the_saved_edition_and_legacy_remains_a_reconstruction(self):
        row = {"id": "a", "speaker": "narrator", "text": "4回ぐらいかと思いました", "part": 1,
               "start": 2, "end": 5, "storyIds": ["x"]}
        revision = "a" * 64
        story = {"id": "x", "include": True, "title": "回想", "body": "四回ぐらいかと思いました。",
                 "sourceIds": ["a"], "paragraphs": [{"body": "四回ぐらいかと思いました。", "sourceIds": ["a"]}]}
        work = {"draft": {"coverage": [row], "stories": [story]}}
        with tempfile.TemporaryDirectory() as tmp:
            case = Path(tmp)
            self.assertFalse(story_comparison(case, work, story)["confirmed"])
            with patch("interview_clean_text.handoff", return_value={"rows": [row], "revision": revision}):
                confirm(case, revision)
            saved = saved_clean_text(case, revision)
            self.assertEqual(editor_text({**row, "cleanedText": saved["rows"][0]["clean"]}), story["body"])
            self.assertFalse(story_comparison(case, work, story)["confirmed"])
            work["draft"]["cleanTranscriptRevision"] = revision
            self.assertTrue(story_comparison(case, work, story)["confirmed"])
            row["text"] = "2回ぐらいかと思いました"
            self.assertIsNone(story_comparison(case, work, story)["rows"][0]["clean"])

    def test_generation_receives_the_confirmed_clean_text(self):
        row = {"id": "a", "speaker": "narrator", "text": "4回ぐらいかと思いました",
               "part": 1, "start": 0, "end": 5}
        revision = "b" * 64
        transcript = {"revision": revision, "rows": [row], "voice": {"method": "confirmed"}}

        def manuscript(case, rows, ask, notes, version):
            self.assertEqual(rows[0]["text"], row["text"])
            self.assertEqual(editor_text(rows[0]), "四回ぐらいかと思いました。")
            return [], []

        with tempfile.TemporaryDirectory() as tmp:
            case = Path(tmp)
            (case / "sources.json").write_text("[]")
            with patch("interview_transcript_gate.handoff", return_value=transcript), \
                    patch("interview_clean_text.handoff", return_value=transcript), \
                    patch("interview_test_editor.load_editor") as load_editor, \
                    patch("interview_test_editor.manuscript", side_effect=manuscript):
                load_editor.return_value.model_name = "test"
                confirm(case, revision)
                group(case, case, {"transcriptGateRevision": revision, "cleanTranscriptRevision": revision})
            self.assertEqual(read(case / "review.json")["cleanTranscriptRevision"], revision)
