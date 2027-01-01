import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from interview_book_chat import BookModel, ask_story
from interview_chat_runtime import ChatStalled, chat_clock, wait_for_output
from interview_story_chat import source_wording_proposal
from interview_test_worker import write


class ChatRuntimeTest(unittest.TestCase):
    def test_worker_and_server_use_the_same_clock_origin(self):
        before = chat_clock()
        child = float(subprocess.check_output(
            [sys.executable, "-c", "from interview_chat_runtime import chat_clock; print(chat_clock())"],
            cwd=Path(__file__).parent, text=True))
        self.assertLessEqual(before, child)
        self.assertLessEqual(child, chat_clock())

    def test_sustained_generation_can_finish_after_old_deadline(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "answer.json"
            progress = Path(directory) / "progress.json"
            job = {"queued": 0, "progress": progress}
            process = Mock()
            process.poll.return_value = None
            clock = iter((23, 121, 237, 241, 300))
            now = [0]

            def sleep(_):
                now[0] = next(clock)
                write(progress, {"phase": "generating", "at": now[0], "since": 20, "timing": {}})
                if now[0] == 300:
                    write(output, {"reply": "finished"})

            write(progress, {"phase": "loading", "at": 0, "since": 0})
            with patch("interview_chat_runtime.chat_clock", side_effect=lambda: now[0]):
                with patch("interview_chat_runtime.time.sleep", side_effect=sleep):
                    self.assertEqual(wait_for_output(process, output, job), {"reply": "finished"})

    def test_stalled_generation_surfaces_the_current_phase(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "answer.json"
            progress = Path(directory) / "progress.json"
            write(progress, {"phase": "generating", "at": 240, "since": 20})
            process = Mock()
            process.poll.return_value = None
            with patch("interview_chat_runtime.chat_clock", return_value=330):
                with self.assertRaisesRegex(ChatStalled, "回答の生成.*90秒"):
                    wait_for_output(process, output, {"queued": 0, "progress": progress})

    def test_precise_wording_uses_the_unique_narrator_source(self):
        previous = "少しは人の役に立つ人間になれ"
        actual = "少しはお役に立つ人間になれ"
        body = "父は、" + previous + "という思いだったのかな。"
        story = {"title": "名前", "body": body, "sourceIds": ["1:1"]}
        sources = [{"発言": actual + "ということだったのかなと"}]
        material = {"段落別の資料": [{"本文": body, "本人の元発言": sources}]}
        message = f"「{previous}」を録音での本人の口調に戻してください。"
        self.assertIn(actual, source_wording_proposal(story, material, message)["proposal"]["paragraphs"][0])
        sources.append({"発言": "少しはうちの役に立つ人間になれと言いました。"})
        self.assertIsNone(source_wording_proposal(story, material, message))

    def test_invalid_model_output_is_unreviewed(self):
        model = Mock(fail_reason=None)
        model.answer.return_value = None
        self.assertTrue(ask_story(model, {}, {}, "点検してください")["unreviewed"])

    def test_book_restarts_the_model_for_the_next_story(self):
        with tempfile.TemporaryDirectory() as directory:
            console = Mock(case=Path(directory))
            worker = BookModel(console)
            first, second = Mock(), Mock()
            with patch("interview_book_chat.subprocess.Popen", side_effect=[first, second]):
                with patch("interview_book_chat.stop_process") as stop:
                    with patch("interview_book_chat.wait_for_output",
                               side_effect=[ChatStalled("first story stalled"), {"reply": "second story finished"}]):
                        try:
                            self.assertIsNone(worker.answer({}, "first"))
                            self.assertEqual(worker.fail_reason, "first story stalled")
                            stop.assert_called_once_with(first)
                            self.assertEqual(worker.answer({}, "second"), {"reply": "second story finished"})
                            self.assertIsNone(worker.fail_reason)
                        finally:
                            worker.close()
            self.assertEqual(console.editorial_model_lock.release.call_count, 2)
