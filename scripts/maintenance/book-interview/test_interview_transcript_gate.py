import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import interview_transcript_gate as gate
from interview_editorial_round import story_material
from interview_test_admin import Console
from interview_test_worker import write
from interview_test_worker import recheck_continuous_speech, review_remaining_speakers


class TranscriptConfirmationTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.case = Path(folder.name)
        self.console = Console(self.case, self.case, transcript_confirmation=True)
        write(self.case / "case.json", {"label": "見本 一郎"})
        self.row = {"id": "1:1", "part": 1, "start": 1, "end": 8, "speaker": "narrator",
                    "text": "昔は駅前の商店で、毎日家族みんなで野菜を売っていました",
                    "iphone": "昔は駅前の商店で、毎日家族みんなで野菜を売っていました", "agreement": 1}
        write(self.case / "sources.json", [{"sha256": "source", "duration": 90}])
        write(self.case / "transcript-1.json", {"source": "source", "segments": [self.row]})
        self.issue = {"key": "example", "term": "商店", "source": self.row}
        self.voices = {"method": "manual", "references": {
            "narrator": [{"part": 1, "start": 1, "end": 7}], "interviewer": [{"part": 1, "start": 17, "end": 23}]
        }}

    def ready(self, issues=(), rows=None):
        revision = gate.revision(self.case)
        write(self.case / gate.REPORT, {"status": "review", "issues": list(issues), "revision": revision, "voice": self.voices})
        write(self.case / gate.ROWS, {"revision": revision, "rows": rows if rows is not None else [self.row]})

    def test_generation_is_locked_until_confirmed(self):
        self.ready([self.issue])
        with self.assertRaisesRegex(ValueError, "確定"):
            self.console.start("generate")
        with self.assertRaisesRegex(ValueError, "回答"):
            gate.confirm(self.case, True)
        self.console.update_transcript_gate("gate-answer", {"key": "example", "kind": "spelling", "value": "青果店"})
        gate.confirm(self.case, False)
        self.assertEqual(gate.handoff(self.case)["rows"][0]["confirmedNames"], {"商店": "青果店"})
        self.assertEqual(gate.read(self.case / "transcript-1.json")["segments"][0]["text"], self.row["text"])

    def test_editorial_review_uses_supplemental_text_only_before_a_correction(self):
        asr = {**self.row, "iphone": self.row["text"].replace("商店", "書店")}
        edited = {**self.row, "text": "昔は駅前で野菜を売っていました。"}
        story = {"theme": "仕事", "title": "駅前の仕事", "body": edited["text"], "sourceIds": [self.row["id"]]}
        originals = {asr["id"]: asr}
        for row in (asr, edited, {**asr, "confirmedNames": {"商店": "青果店"}}):
            with self.subTest(row=row["text"], names=row.get("confirmedNames")):
                work = {"draft": {"coverage": [row]}}
                evidence = story_material(work, story, originals)["段落別の資料"][0]["本人の元発言"][0]
                self.assertEqual("iPhone参考" in evidence, row is asr)
        self.assertEqual(evidence["発言"], asr["text"].replace("商店", "青果店"))

    def test_added_evidence_invalidates_confirmed_snapshot(self):
        self.ready()
        gate.confirm(self.case, False)
        self.console.update_transcript_gate("gate-material", {"kind": "チャット指示", "name": "制作指示", "text": "追加資料を使う"})
        with self.assertRaisesRegex(ValueError, "参考資料や回答"):
            gate.handoff(self.case)

    def test_explicit_hold_for_unidentified_speaker(self):
        other = {**self.row, "id": "1:2", "speaker": "review"}
        self.ready(rows=[self.row, other])
        with self.assertRaisesRegex(ValueError, "話者"):
            gate.confirm(self.case, False)
        gate.confirm(self.case, True)
        self.assertEqual([r["speaker"] for r in gate.handoff(self.case)["rows"]], ["narrator", "excluded"])

    def test_text_alternates_do_not_attach_to_unrelated_clips(self):
        sentence = self.row["text"].replace("商店", "青果店")
        extra = gate.align_alternate("1:1 " + sentence, [self.row])
        self.assertEqual(extra["1:1"]["text"], sentence)
        self.assertEqual(gate.align_alternate("1:1 別の録音の話題でまったく関係がない文章でした", [self.row]), {})
        self.assertEqual(gate.align_alternate(self.row["text"], [self.row, {**self.row, "id": "1:2"}]), {})

    def test_full_transcript_undo_redo_and_confirmed_version(self):
        self.ready([self.issue])
        initial = gate.full_transcript(self.case)
        self.assertEqual(initial["rows"][0]["issueKeys"], ["example"])
        self.console.update_transcript_gate("gate-answer", {"key": "example", "kind": "spelling",
                                                            "value": "青果店", "editSerial": 0})
        self.assertIn("青果店", gate.full_transcript(self.case)["rows"][0]["latest"])
        gate.confirm(self.case, False)
        snapshot = gate.handoff(self.case)
        with self.assertRaisesRegex(ValueError, "別の画面"):
            self.console.update_transcript_gate("gate-undo", {"editSerial": 0})
        self.console.update_transcript_gate("gate-undo", {"editSerial": 1})
        # Reopen after editing, as with a browser reload.
        self.console = Console(self.case, self.case, transcript_confirmation=True)
        undone = gate.full_transcript(self.case)
        self.assertEqual(undone["rows"][0]["latest"], self.row["text"])
        self.assertTrue(undone["edit"]["canRedo"])
        self.assertEqual(undone["rows"][0]["issueKeys"], ["example"])
        self.assertFalse(gate.state(self.case)["confirmed"])
        self.assertEqual(gate.read(self.case / gate.CONFIRMED), snapshot)
        self.console.update_transcript_gate("gate-redo", {"editSerial": 2})
        self.assertIn("青果店", gate.full_transcript(self.case)["rows"][0]["latest"])
        self.assertFalse(gate.state(self.case)["confirmed"])
        gate.confirm(self.case, False)
        self.assertEqual(gate.read(self.case / ("transcript-gate-confirmed-" + snapshot["revision"] + ".json")), snapshot)

    def test_hold_undo_redo(self):
        self.ready([self.issue])
        self.console.update_transcript_gate("gate-answer", {"key": "example", "kind": "hold", "editSerial": 0})
        self.assertTrue(gate.full_transcript(self.case)["rows"][0]["hold"])
        self.console.update_transcript_gate("gate-undo", {"editSerial": 1})
        self.assertFalse(gate.full_transcript(self.case)["rows"][0]["hold"])
        self.console.update_transcript_gate("gate-redo", {"editSerial": 2})
        self.assertTrue(gate.full_transcript(self.case)["rows"][0]["hold"])


    def test_partial_edit_and_backchannel_control_the_editor_snapshot(self):
        reaction = {**self.row, "id": "1:2", "text": "うん", "speaker": "review"}
        self.ready([self.issue], [self.row, reaction])
        self.console.update_transcript_gate("gate-line", {"id":"1:1","kind":"edit","value":"家族で野菜を売っていました。",
                                                           "editSerial":0})
        self.console.update_transcript_gate("gate-line", {"id":"1:2","kind":"backchannel","editSerial":1})
        view = gate.full_transcript(self.case)
        self.assertEqual(view["rows"][0]["latest"], "家族で野菜を売っていました。")
        self.assertEqual(view["rows"][0]["issueKeys"], [])
        self.assertEqual(view["rows"][1]["speaker"], "interviewer")
        self.assertEqual(view["rows"][1]["latest"], "")
        self.assertEqual(view["rows"][1]["text"], "うん")
        self.assertEqual(gate.state(self.case)["uncertainVoices"], [])
        gate.confirm(self.case, False)
        one, two = gate.handoff(self.case)["rows"]
        self.assertNotIn("iphone", one)
        self.assertEqual(one["text"], "家族で野菜を売っていました。")
        self.assertEqual(two["speaker"], "excluded")
        self.console.update_transcript_gate("gate-undo", {"editSerial":2})
        self.assertEqual(gate.full_transcript(self.case)["rows"][1]["latest"], "うん")
        self.console.update_transcript_gate("gate-redo", {"editSerial":3})
        self.assertEqual(gate.full_transcript(self.case)["rows"][1]["latest"], "")

    def test_production_console_cannot_use_gate_routes(self):
        production = Console(self.case, self.case)
        with self.assertRaisesRegex(ValueError, "TEST"):
            production.update_transcript_gate("gate-material", {"kind": "チャット指示", "name": "試験", "text": "変更"})

    def test_manual_references_are_not_overwritten_by_auto(self):
        self.console.update_transcript_gate("gate-voice", self.voices)
        with patch.object(gate,"transcript"), patch.object(gate,"automatic_references", side_effect=AssertionError), \
                patch.object(gate,"speaker_rows", return_value=([self.row], "paired")):
            gate.run_scan(self.case, self.case)
        self.assertEqual(gate.state(self.case)["voice"], self.voices)

    def test_automatic_reference_selection_uses_agreement_between_transcripts(self):
        clips = [{"part": 1, "start": second, "end": second + 5} for second in (0, 10, 20, 30)]
        groups = [{"clips": clips[:2]}, {"clips": clips[2:]}]
        rows = [{**clip, "text": "自分が話しました" if i < 2 else "奥様にもお聞きしたい",
                 "iphone": "家内に話しました" if i < 2 else "詳しく教えていただけますか"}
                for i, clip in enumerate(clips)]
        self.assertEqual(gate.automatic_references(groups, [{"segments": rows}]),
                         {"narrator": clips[:2], "interviewer": clips[2:]})
        rows[0]["iphone"] = "奥様にもお聞きしたい"
        self.assertEqual(gate.automatic_references(groups, [{"segments": rows}]), {})

    def test_uncertain_reference_stops_before_transcript_reconciliation(self):
        write(self.case / "reference-candidates.json", {"sources": ["source"], "groups": []})
        with patch.object(gate, "transcript") as transcript, patch.object(gate, "reconciliation") as reconcile:
            gate.run_scan(self.case, self.case)
        transcript.assert_not_called()
        reconcile.assert_not_called()
        self.assertEqual(gate.state(self.case)["status"], "voice")
        self.assertFalse((self.case / gate.ROWS).exists())

    def test_context_does_not_assign_a_short_segment_with_a_different_voice(self):
        import numpy as np

        left = {**self.row, "id": "1:1", "start": 1, "end": 3}
        middle = {**self.row, "id": "1:2", "start": 3, "end": 4, "speaker": "review"}
        right = {**self.row, "id": "1:3", "start": 4, "end": 7}
        source = {"file": "test.wav"}
        anchors = {"narrator": np.array([1., 0.]), "interviewer": np.array([0., 1.])}
        for isolated_voice, expected in ((anchors["interviewer"], "review"), (np.array([.4, .05]), "review"),
                                         (np.array([.54, .05]), "narrator")):
            with self.subTest(expected=expected):
                row = dict(middle)
                embed = unittest.mock.Mock(side_effect=[isolated_voice, anchors["narrator"], anchors["narrator"]])
                with patch("interview_test_worker.speaker_measurements", return_value=(embed, None, None)), \
                        patch("interview_test_worker.reference_anchors", return_value=anchors), \
                        patch("interview_test_worker.decode"):
                    recheck_continuous_speech(self.case, self.case, [source], self.voices["references"],
                                              [left, row, right], {})
                self.assertEqual(row["speaker"], expected)

    def test_adjacent_pending_speakers_can_be_assigned_and_undone_together(self):
        rows = [{**self.row, "id": f"1:{i}", "start": i, "end": i + 1, "speaker": "review"}
                for i in range(1, 6)]
        rows[2]["speaker"] = "narrator"
        rows[4]["start"] += .5
        self.ready(rows=rows)
        view = gate.state(self.case)
        self.assertEqual([[row["id"] for row in group] for group in view["speakerReviewGroups"]],
                         [["1:1", "1:2"], ["1:4"], ["1:5"]])

        with self.assertRaises(ValueError):
            self.console.update_transcript_gate("gate-role", {
                "editSerial": 0, "assignments": {"1:1": "narrator", "1:4": "interviewer"}})
        self.assertEqual(gate.state(self.case)["edit"]["serial"], 0)

        self.console.update_transcript_gate("gate-role", {
            "editSerial": 0, "assignments": {"1:1": "narrator", "1:2": "interviewer"}})
        self.assertEqual(gate.load_inputs(self.case)["roles"], {"1:1": "narrator", "1:2": "interviewer"})
        self.assertEqual(len(gate.state(self.case)["speakerReviewGroups"]), 2)
        self.console.update_transcript_gate("gate-undo", {"editSerial": 1})
        self.assertEqual(gate.load_inputs(self.case)["roles"], {})
        self.assertEqual(len(gate.state(self.case)["speakerReviewGroups"]), 3)
        self.console.update_transcript_gate("gate-redo", {"editSerial": 2})
        self.assertEqual(gate.load_inputs(self.case)["roles"], {"1:1": "narrator", "1:2": "interviewer"})

    def test_remaining_speaker_review_requires_consistent_target_and_nearby_voices(self):
        import numpy as np

        source = {"file": "test.wav", "duration": 90}
        anchors = {"narrator": np.array([1., 0.]), "interviewer": np.array([0., 1.])}
        left = {**self.row, "id": "1:1", "start": 1, "end": 3}
        middle = {**self.row, "id": "1:2", "start": 3, "end": 7, "speaker": "review"}
        right = {**self.row, "id": "1:3", "start": 7, "end": 10}
        for alternate, expected in ((False, "narrator"), (True, "review")):
            row = dict(middle)

            def embed(_wave, start, end):
                return anchors["interviewer" if alternate and start >= 4 and end <= 7 else "narrator"]

            with patch("interview_test_worker.speaker_measurements", return_value=(embed, None, None)), \
                    patch("interview_test_worker.reference_anchors", return_value=anchors), \
                    patch("interview_test_worker.decode"):
                review_remaining_speakers(self.case, self.case, [source], self.voices["references"],
                                          [left, row, right], {})
            self.assertEqual(row["speaker"], expected)
            if alternate:
                self.assertEqual(row["speakerReviewReason"], "boundary")

    def test_bulk_assignment_accepts_separate_pending_rows_with_one_undo(self):
        first = {**self.row, "speaker": "review"}
        confirmed = {**self.row, "id": "1:2", "start": 8, "end": 9}
        last = {**first, "id": "1:3", "start": 9, "end": 10}
        self.ready(rows=[first, confirmed, last])
        for ids in (["1:1", "1:2"], ["1:1", "1:1"]):
            with self.assertRaises(ValueError):
                self.console.update_transcript_gate("gate-role", {"editSerial": 0, "ids": ids, "role": "other"})
        self.assertEqual(gate.load_inputs(self.case), {})
        self.console.update_transcript_gate("gate-role", {
            "editSerial": 0, "ids": ["1:1", "1:3"], "role": "other"})
        self.assertEqual([r["speaker"] for r in gate.full_transcript(self.case)["rows"]],
                         ["other", "narrator", "other"])
        self.console.update_transcript_gate("gate-undo", {"editSerial": 1})
        self.assertEqual([r["speaker"] for r in gate.full_transcript(self.case)["rows"]],
                         ["review", "narrator", "review"])
        self.console.update_transcript_gate("gate-redo", {"editSerial": 2})
        self.assertEqual(len(gate.state(self.case)["uncertainVoices"]), 0)

    def test_narrator_excerpt_updates_text_and_role_without_changing_source_audio_span(self):
        original = {**self.row, "speaker": "review", "text": "いつですか。昭和三十年です。"}
        self.ready(rows=[original])
        data = {"editSerial": 0, "id": original["id"], "kind": "narrator-excerpt"}
        with self.assertRaises(ValueError):
            self.console.update_transcript_gate("gate-line", {**data, "value": original["text"]})
        self.console.update_transcript_gate("gate-line", {**data, "value": "昭和三十年です。"})
        row = gate.full_transcript(self.case)["rows"][0]
        self.assertEqual((row["text"], row["latest"], row["speaker"], row["start"], row["end"]),
                         (original["text"], "昭和三十年です。", "narrator", original["start"], original["end"]))
        gate.confirm(self.case, False)
        prepared = gate.handoff(self.case)["rows"][0]
        self.assertEqual(prepared["text"], "昭和三十年です。")
        self.assertEqual(prepared["speaker"], "narrator")
        self.assertNotIn("iphone", prepared)
        self.console.update_transcript_gate("gate-undo", {"editSerial": 1})
        undone = gate.full_transcript(self.case)["rows"][0]
        self.assertEqual((undone["latest"], undone["speaker"]), (original["text"], "review"))
        self.console.update_transcript_gate("gate-redo", {"editSerial": 2})
        self.assertEqual(gate.full_transcript(self.case)["rows"][0]["speaker"], "narrator")

    def test_omit_review_group_preserves_source_and_undoes_as_one_edit(self):
        first = {**self.row, "speaker": "review"}
        second = {**first, "id": "1:2", "start": 8, "end": 10}
        third = {**self.row, "id": "1:3", "start": 10, "end": 11}
        self.ready(rows=[first, second, third])
        with self.assertRaises(ValueError):
            self.console.update_transcript_gate("gate-line", {
                "editSerial": 0, "ids": ["1:1", "1:3"], "kind": "omit"})
        self.console.update_transcript_gate("gate-line", {
            "editSerial": 0, "ids": ["1:1", "1:2"], "kind": "omit"})
        self.assertEqual([row["latest"] for row in gate.full_transcript(self.case)["rows"]],
                         ["", "", third["text"]])
        self.assertEqual(gate.state(self.case)["uncertainVoices"], [])
        self.console.update_transcript_gate("gate-undo", {"editSerial": 1})
        restored = gate.full_transcript(self.case)["rows"]
        self.assertEqual([row["latest"] for row in restored], [first["text"], second["text"], third["text"]])
        self.assertEqual(len(gate.state(self.case)["uncertainVoices"]), 2)


if __name__ == "__main__":
    unittest.main()
