"""Loopback-only interview operations TEST console. Never uses production credentials."""
import argparse
import fcntl
import hashlib
from html import escape
from io import BytesIO
import json
import os
import re
import secrets
import subprocess
import sys
import tempfile
import threading
import time
import uuid
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

from interview_test_worker import current_book_theme, decode, interview_themes, reference_ranges, write
from interview_reference_terms import reference_term_candidates
import interview_quality_review as quality
from interview_story_context import listening_spans, nearby_questions, question_runs

HERE = Path(__file__).resolve().parent
MAX_AUDIO = 200 * 1024 * 1024
ALLOWED_SUFFIX = {".m4a", ".mp3", ".wav", ".flac", ".ogg", ".mp4"}


def read(path, default=None):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else default


class Console:
    def __init__(self, case, models, transcript_confirmation=False):
        self.case = case
        self.models = models
        self.transcript_confirmation = transcript_confirmation
        self.token = secrets.token_urlsafe(24)
        self.lock = threading.RLock()
        self.editorial_model_lock = threading.Lock()
        self.story_chat_jobs = {}
        self.book_chat_job = None
        self.book_chat_progress = None
        self.preview_lock = threading.Lock()
        self.preview_dir = None
        self.draft_page_cache = None
        self.job = None
        self.error = None
        case.mkdir(mode=0o700, parents=True, exist_ok=True)
        if case.stat().st_mode & 0o077:
            raise ValueError("TEST案件フォルダの権限を700にしてください")

    @property
    def binding(self):
        return read(self.case / "case.json", {})

    def book_batches(self):
        binding = self.binding
        if not binding.get("bookRoot"):
            return {}
        root = Path(binding["bookRoot"])
        entries = read(root / "interview-batches.json", {})
        legacy = root / "legacy-case"
        if legacy.is_file():
            original = Path(legacy.read_text())
            meta = read(original / "case.json", {})
            main = read(original / "test-book.json")
            if main and meta.get("caseId"):
                entries.setdefault(meta["caseId"] + "/main", main)
        return entries

    def publish_local_batch(self, book):
        binding = self.binding
        if not binding.get("bookRoot"):
            return
        root = Path(binding["bookRoot"])
        key = binding["caseId"] + "/" + binding["batch"]
        with (root / "interview-batches.lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            entries = self.book_batches()
            entries[key] = book
            write(root / "interview-batches.json", entries)

    def print_stories(self, book):
        batches = self.book_batches()
        if not batches:
            return book["stories"]
        return [{**row, "id": key + "/" + row["id"]}
                for key, batch in batches.items() for row in batch["stories"]]

    @property
    def sources(self):
        return read(self.case / "sources.json", [])

    def spelling_decisions(self, transcripts):
        from interview_reference_terms import contextual_spelling_decisions

        automatic = contextual_spelling_decisions(transcripts, self.binding.get("label"))
        return {**automatic, **read(self.case / "preflight-names.json", {})}

    def state(self):
        from interview_review_questions import review_questions

        review = read(self.case / "review.json")
        transcripts = self.available_transcripts()
        names = reference_term_candidates(transcripts)
        return {
            "transcriptConfirmation": self.transcript_gate_state() if self.transcript_confirmation else None,
            "caseLabel": self.binding.get("label"),
            "bookTitle": self.binding.get("bookTitle"),
            "bookId": self.binding.get("bookId"),
            "batch": self.binding.get("batch"),
            "targetLabel": self.binding.get("targetLabel"),
            "registeredBatches": len(self.book_batches()),
            "sources": self.sources,
            "running": self.job,
            "error": self.error,
            "transcripts": transcripts,
            "preflightNames": names,
            "preflightDecisions": self.spelling_decisions(transcripts),
            "speakers": read(self.case / "speaker-review.json", []),
            "review": {**review, "stories": [
                {**row, "theme": current_book_theme(row["theme"])} for row in review["stories"]
            ]} if review else None,
            "reviewQuestions": review_questions(review) if review else [],
            "book": read(self.case / "test-book.json"),
            "themes": [row[1] for row in interview_themes(self.case)],
            "stage": read(self.case / "stage.json"),
            "generationTiming": self.generation_timing(),
            "pausing": (self.case / "pause-request").exists(),
            "options": read(self.case / "options.json", {}),
            "suggestedReferences": read(self.case / "suggested-references.json"),
            "referenceCandidates": self.reference_candidates(),
            "referenceFeedback": self.reference_settings("reference-feedback.json"),
            "referenceSelection": self.reference_settings("reference-selection.json").get("references"),
            "referenceSearch": read(self.case / "reference-options.json", {}),
            "reviewAnswers": read(self.case / "review-answers.json", {}),
            "proposedReview": read(self.case / "proposed-review.json"),
            "draftHistory": self.draft_history(review),
            "canCompare": (self.case / "first-editorial-draft.json").exists()
                          and (self.case / "comparison-reference.json").exists(),
            "sourcesLocked": any(self.case.glob("transcript-*.json")),
            "hasProof": self.has_proof(),
        }

    def generation_timing(self):
        current = read(self.case / "generation-timing.json")
        options = self.case / "options.json"
        if current and options.exists() and current.get("optionsMtimeNs") == options.stat().st_mtime_ns:
            return current
        return None

    def reference_settings(self, name):
        result = read(self.case / name, {})
        if result.get("sources") == [source["sha256"] for source in self.sources]:
            return result
        return {}

    def available_transcripts(self):
        transcripts = []
        for part, source in enumerate(self.sources, 1):
            data = read(self.case / f"transcript-{part}.json")
            if data and data.get("source") == source["sha256"]:
                transcripts.append(data)
        return transcripts

    def save_preflight_names(self, data):
        if self.job:
            raise ValueError("処理が終わってから表記を確定してください")
        available = {item["key"]: item for item in reference_term_candidates(self.available_transcripts())}
        values = data.get("decisions")
        if not isinstance(values, dict) or not set(values).issubset(available):
            raise ValueError("候補を読み直してから表記を確認してください")
        entries = read(self.case / "preflight-names.json", {})
        for key, answer in values.items():
            if not isinstance(answer, dict):
                raise ValueError("表記の確認結果を確認してください")
            status = answer.get("status")
            spelling = answer.get("spelling", "")
            if status == "deferred":
                entries[key] = {"status": status}
            elif status == "confirmed" and isinstance(spelling, str) and 1 <= len(spelling.strip()) <= 64 and not re.search(r"[\r\n\t]", spelling):
                entries[key] = {"status": status, "spelling": spelling.strip()}
            else:
                raise ValueError("確認できた表記を一行で入力してください")
        write(self.case / "preflight-names.json", entries)

    def reference_candidates(self):
        return self.reference_settings("reference-candidates.json") or None

    def save_reference_settings(self, name, data):
        write(self.case / name, {**data, "sources": [source["sha256"] for source in self.sources]})

    def current_reference_clips(self):
        result = self.reference_candidates() or {}
        groups = result.get("groups")
        return [clip for group in groups for clip in group["clips"]] if groups is not None else result.get("candidates", [])

    def review_reference(self, data):
        if self.job:
            raise ValueError("候補を探している間は、候補を変更できません")
        clip = data.get("clip")
        feedback = self.reference_settings("reference-feedback.json")
        rejected = feedback.get("rejected", [])
        if data.get("restore"):
            rejected = [old for old in rejected if old != clip]
            feedback["seen"] = [old for old in feedback.get("seen", []) if old != clip]
        elif clip in self.current_reference_clips():
            if clip not in rejected:
                rejected = [*rejected, clip]
        else:
            raise ValueError("表示中の候補を選び直してください")
        self.save_reference_settings("reference-feedback.json", {**feedback, "rejected": rejected})

    def validate_references(self, refs):
        sources = self.sources
        if refs is not None and (not isinstance(refs, dict) or not set(refs).issubset({"narrator", "interviewer"})):
            raise ValueError("本人と聞き手の基準区間を確認してください")
        refs = reference_ranges(refs)
        selected = []
        for clips in refs.values():
            if not 1 <= len(clips) <= 8:
                raise ValueError("基準区間は本人と聞き手それぞれ8区間まで追加できます")
            for ref in clips:
                if not isinstance(ref, dict) or type(ref.get("part")) is not int or not 1 <= ref["part"] <= len(sources):
                    raise ValueError("基準区間の録音を確認してください")
                if not (0 <= ref["start"] < ref["end"] and 2 <= round(ref["end"] - ref["start"], 3) <= 60):
                    raise ValueError("基準区間は1つにつき2〜60秒を指定してください")
                known = sources[ref["part"] - 1].get("duration")
                if known is not None and ref["end"] > known:
                    raise ValueError("基準区間が録音の長さを超えています")
                if any(ref["part"] == old["part"] and ref["start"] < old["end"] and ref["end"] > old["start"]
                       for old in selected):
                    raise ValueError("基準区間同士が重ならないように指定してください")
                selected.append(ref)
        return refs

    def save_reference_selection(self, data):
        if self.job:
            raise ValueError("候補を探している間は、基準区間を変更できません")
        refs = self.validate_references(data.get("references"))
        self.save_reference_settings("reference-selection.json", {"references": refs})

    def transcript_gate_state(self):
        import interview_transcript_gate as gate

        return gate.state(self.case)

    def update_transcript_gate(self, route, data):
        import interview_transcript_gate as gate

        if not self.transcript_confirmation or self.job:
            raise ValueError("文字起こし確定はTESTで処理が止まっているときに操作できます。")
        if read(self.case / "test-book.json", {}).get("confirmed"):
            raise ValueError("完成確定済みです。")
        inputs = gate.load_inputs(self.case)
        view = gate.state(self.case)
        if route in {"gate-answer", "gate-role", "gate-line", "gate-undo", "gate-redo", "gate-confirm"}:
            serial = data.get("editSerial")
            if serial is not None and (type(serial) is not int or serial != view["edit"]["serial"]):
                raise ValueError("別の画面で回答が更新されました。最新の状態を開き直してください。")
        if route == "gate-confirm":
            gate.confirm(self.case, data.get("omitUncertain"))
            return
        if route == "gate-voice":
            refs = self.validate_references(data.get("references"))
            if set(refs) != gate.ROLES:
                raise ValueError("本人と聞き手の両方の区間を選んでください。")
            inputs["voice"] = {"references": refs, "method": "manual"}
        elif route == "gate-auto":
            inputs.pop("voice", None)
        elif route == "gate-identity":
            names = {key: data.get(key, "") for key in ("accountName", "applicationName")}
            if any(not isinstance(value, str) or len(value.strip()) > 160 or re.search(r"[\r\n\t]", value)
                   for value in names.values()):
                raise ValueError("アカウント名と申込名は一行で入力してください。")
            inputs["identity"] = {key: value.strip() for key, value in names.items() if value.strip()}
        elif route == "gate-material":
            kind, name, text = (data.get(key) for key in ("kind", "name", "text"))
            if kind not in {"別の文字起こし", "参考メモ", "チャット指示"} or not (
                    isinstance(name, str) and 1 <= len(name.strip()) <= 100
                    and isinstance(text, str) and 1 <= len(text.strip()) <= 200000):
                raise ValueError("参考資料の種類、名前、本文を確認してください。")
            if len(inputs.get("materials", [])) >= 20:
                raise ValueError("参考資料は20件まで登録できます。")
            item = {"id": secrets.token_hex(8), "kind": kind, "name": name.strip(), "text": text.strip()}
            correction = data.get("correction")
            if correction is not None:
                if kind != "チャット指示" or not isinstance(correction, dict):
                    raise ValueError("チャット指示の対象箇所を確認してください。")
                key, term, value = (correction.get(field) for field in ("id", "term", "value"))
                if not (isinstance(key, str) and isinstance(term, str) and isinstance(value, str)
                        and 1 <= len(term.strip()) <= 64 and 1 <= len(value.strip()) <= 64
                        and not re.search(r"[\r\n\t]", term + value)
                        and any(r["id"] == key and term.strip() in r["text"]
                                for t in self.available_transcripts() for r in t["segments"])):
                    raise ValueError("確定指示の発言番号・元の語句・表記を確認してください。")
                item["correction"] = {"id": key, "term": term.strip(), "value": value.strip()}
            inputs.setdefault("materials", []).append(item)
        elif route == "gate-answer":
            issue = next((q for q in view["issues"] if q["key"] == data.get("key")), None)
            if not issue:
                raise ValueError("最新の照合結果から項目を選び直してください。")
            choice, value = data.get("kind"), data.get("value", "")
            if choice not in {"spelling", "hold"} or (choice == "spelling" and (
                    not isinstance(value, str) or not 1 <= len(value.strip()) <= 64 or re.search(r"[\r\n\t]", value))):
                raise ValueError("確定する表記か、原稿から保留を選んでください。")
            gate.apply_edit(inputs, "answers", issue["key"],
                            {"kind": choice, "value": value.strip() if choice == "spelling" else ""},
                            issue["source"]["id"])
        elif route == "gate-role":
            role, segment = data.get("role"), data.get("id")
            assignments = data.get("assignments")
            ids = data.get("ids")
            if ids is not None:
                pending = {row["id"] for row in view["uncertainVoices"]}
                if (data.get("editSerial") is None or view["confirmed"] or not isinstance(ids, list) or not ids
                        or not isinstance(role, str) or role not in {"narrator", "interviewer", "other"}
                        or len(ids) > len(pending) or any(not isinstance(key, str) or key not in pending for key in ids)
                        or len(set(ids)) != len(ids)):
                    raise ValueError("最新の画面で、話者が未確定の区間を選び直してください。")
                gate.apply_group_edit(inputs, "roles", dict.fromkeys(ids, role))
            elif assignments is not None:
                if (data.get("editSerial") is None or view["confirmed"] or not isinstance(assignments, dict)
                        or not 2 <= len(assignments) <= 10
                        or any(not isinstance(value, str) or value not in gate.ROLE_LABELS for value in assignments.values())
                        or not any([row["id"] for row in group] == list(assignments) for group in view["speakerReviewGroups"])):
                    raise ValueError("最新の確認グループを開き直し、すべての区間の話者を選んでください。")
                gate.apply_group_edit(inputs, "roles", assignments)
            elif not isinstance(role, str) or role not in gate.ROLE_LABELS or not any(row["id"] == segment for row in view["uncertainVoices"]):
                raise ValueError("話者が未確定の発言を選んでください。")
            else:
                gate.apply_edit(inputs, "roles", segment, role, segment)
        elif route == "gate-line" and data.get("ids") is not None:
            ids = data["ids"]
            if (data.get("editSerial") is None or view["confirmed"] or data.get("kind") != "omit"
                    or not isinstance(ids, list) or not 2 <= len(ids) <= 10
                    or not any([row["id"] for row in group] == ids for group in view["speakerReviewGroups"])):
                raise ValueError("最新の確認グループを開き直して、省く範囲を確認してください。")
            gate.apply_group_edit(inputs, "lineEdits", dict.fromkeys(ids, {"kind": "omit", "value": ""}))
        elif route == "gate-line":
            segment, choice, value = (data.get(key) for key in ("id", "kind", "value"))
            row = next((row for row in gate.read(self.case / gate.ROWS, {}).get("rows", [])
                        if row["id"] == segment), None) if isinstance(segment, str) else None
            if view["status"] != "review" or row is None:
                raise ValueError("最新の照合結果から発言を選び直してください。")
            if choice not in ("edit", "narrator-excerpt", "omit", "backchannel") or (choice in ("edit", "narrator-excerpt") and (
                    not isinstance(value, str) or not 1 <= len(value.strip()) <= 3000)):
                raise ValueError("原稿に使う文を入力するか、発言を省く方法を選んでください。")
            if choice == "narrator-excerpt":
                if (data.get("editSerial") is None or view["confirmed"]
                        or gate.line_speaker(inputs, row) not in ("review", "narrator")
                        or gate.omit_line(inputs.get("lineEdits", {}).get(segment, {}))
                        or gate.normalize(value) == gate.normalize(row["text"])):
                    raise ValueError("元音源を確認し、本人が話した文だけを入力してください。")
                gate.apply_narrator_excerpt(inputs, segment, value.strip())
            else:
                gate.apply_edit(inputs, "lineEdits", segment, {
                    "kind": choice, "value": value.strip() if choice == "edit" else ""
                }, segment)
        elif route in {"gate-undo", "gate-redo"}:
            if data.get("editSerial") is None:
                raise ValueError("最新の回答履歴を読み直してください。")
            gate.step_edit(inputs, undo=route == "gate-undo")
        else:
            raise ValueError("操作を確認してください。")
        write(self.case / gate.INPUT, inputs)

    def start(self, action, refs=None, notes="", mode="assisted", corrections=None, clean_revision=None):
        sources = self.sources
        if self.job or not sources:
            raise ValueError("録音を登録し、処理中の作業が終わってから実行してください")
        options = read(self.case / "options.json", {})
        snapshot = None
        if action == "gate-scan" and not self.transcript_confirmation:
            raise ValueError("文字起こし確定はTEST専用です。")
        if action == "generate" and self.transcript_confirmation:
            import interview_transcript_gate as gate

            from interview_clean_text import saved_clean_text

            snapshot = gate.handoff(self.case)
            if (clean_revision is not None and clean_revision != snapshot["revision"]
                    or not saved_clean_text(self.case, snapshot["revision"])):
                raise ValueError("確定した文字起こしを整文し、整文版を確定してください。")
            refs = snapshot["voice"]["references"]
            mode = "assisted"
        if action in {"generate", "suggest"}:
            book = read(self.case / "test-book.json", {})
            if book.get("confirmed"):
                raise ValueError("完成確定済みのTEST BOOKは再生成できません")
            if mode not in {"assisted", "automatic"}:
                raise ValueError("編集の進め方を選んでください")
            if mode == "automatic" and action == "generate":
                refs = None
            refs = self.validate_references(refs)
            if action == "generate" and mode == "assisted" and set(refs) != {"narrator", "interviewer"}:
                raise ValueError("本人と聞き手の基準区間を試聴して確定してください")
            if not isinstance(notes, str) or not isinstance(corrections, (dict, type(None))):
                raise ValueError("編集の参考情報を確認してください")
            corrections = corrections or {}
            if len(corrections) > 10000 or any(not re.fullmatch(r"[1-9]\d*:[1-9]\d*", key)
                    or value not in {"narrator", "interviewer", "other", "mixed", "excluded", "include"} for key, value in corrections.items()):
                raise ValueError("発言の確認結果を読み直してください")
            options = {"references": refs or None, "background": notes.strip()[:2000], "mode": mode, "corrections": corrections}
            if action == "suggest":
                feedback = self.reference_settings("reference-feedback.json")
                seen = self.current_reference_clips()
                history = {(clip["part"], clip["start"], clip["end"]): clip
                           for clip in [*feedback.get("seen", []), *seen]}
                options["omit"] = [*history.values(), *feedback.get("rejected", [])]
                self.save_reference_settings("reference-feedback.json",
                                             {**feedback, "seen": list(history.values())})
                write(self.case / "reference-options.json", options)
            else:
                options["terms"] = read(self.case / "review-answers.json", {}).get("terms", {})
                transcripts = self.available_transcripts()
                decisions = self.spelling_decisions(transcripts)
                options["preflightNames"] = {item["key"]: {**item, **decisions[item["key"]]}
                                             for item in reference_term_candidates(transcripts)
                                             if item["key"] in decisions}
                if snapshot:
                    options["transcriptGateRevision"] = snapshot["revision"]
                    options["cleanTranscriptRevision"] = snapshot["revision"]
                    # Only bounded, explicitly registered context is passed to the editor.
                    context = [item["text"] for item in gate.load_inputs(self.case).get("materials", [])
                               if item["kind"] in {"参考メモ", "チャット指示"}]
                    options["background"] = "\n".join(context)[:4000]
                write(self.case / "options.json", options)
                if mode == "assisted":
                    self.save_reference_settings("reference-selection.json", {"references": refs})
        (self.case / "pause-request").unlink(missing_ok=True)
        self.job, self.error = action, None

        def run():
            started = time.monotonic()
            try:
                cmd = [sys.executable, str(HERE / "interview_test_worker.py"), action,
                       str(self.case), str(self.models)]
                with (self.case / f"{action}.log").open("ab") as log:
                    subprocess.run(cmd, stdout=log, stderr=log, check=True, timeout=7200)
                with self.lock:
                    timing = read(self.case / "timing.json", {})
                    timing[action] = round(timing.get(action, 0) + time.monotonic() - started, 1)
                    write(self.case / "timing.json", timing)
            except (subprocess.SubprocessError, OSError):
                with self.lock:
                    self.error = f"処理を完了できませんでした。案件の {action}.log を確認してください"
            finally:
                with self.lock:
                    self.job = None

        threading.Thread(target=run, daemon=True).start()

    def run_editorial_round(self, work, previous_work=None):
        from interview_editorial_round import REPORT, carry_story_reviews, queue_report

        path = self.case / REPORT
        write(path, queue_report(self.case, work, previous_work))
        if self.job == "editorial-round":
            return
        self.job = "editorial-round"

        def run():
            with tempfile.TemporaryDirectory(prefix="tateyoko-editorial-") as directory:
                task, output = (Path(directory) / name for name in ("task.json", "result.json"))
                try:
                    while True:
                        with self.lock:
                            report = read(path)
                            work = quality.load_workspace(self.case)
                            waiting = report.get("pendingOrder", [])
                            report.update(status="running", activeStory=next(iter(waiting), None))
                            write(path, report)
                            write(task, {"work": work, "report": report})
                        with self.editorial_model_lock, (self.case / "editorial-round.log").open("ab") as log:
                            subprocess.run([sys.executable, str(HERE / "interview_editorial_round.py"),
                                            str(self.case), str(self.models), "--task", str(task), str(output)],
                                           stdout=log, stderr=log, check=True, timeout=2400)
                        result = read(output)
                        with self.lock:
                            latest = read(path)
                            if result.get("draftHash") == latest.get("draftHash") and result["status"] == "complete":
                                write(path, result)
                                self.job = None
                                return
                            carried = carry_story_reviews(result, latest["storyInputs"])
                            latest["stories"].update(carried)
                            latest["done"] = len(latest["stories"])
                            latest["pendingOrder"] = [key for key in latest["pendingOrder"] if key not in carried]
                            latest["activeStory"] = None
                            if result["status"] not in {"queued", "complete"}:
                                raise ValueError("校閲結果を取得できませんでした")
                            write(path, latest)
                except (subprocess.SubprocessError, OSError, ValueError):
                    with self.lock:
                        report = read(path)
                        write(path, {**report, "status": "failed", "activeStory": None})
                        self.job = None

        threading.Thread(target=run, daemon=True).start()

    def run_quality_job(self):
        self.job = "quality"

        def run():
            try:
                with (self.case / "quality.log").open("ab") as log:
                    subprocess.run([sys.executable, str(HERE / "interview_quality_review.py"),
                                    str(self.case), str(self.models)], stdout=log, stderr=log, check=True, timeout=900)
            except (subprocess.SubprocessError, OSError):
                pass  # A missing result is shown as an interrupted job for the associated proposal.
            finally:
                with self.lock:
                    self.job = None

        threading.Thread(target=run, daemon=True).start()

    def arrange_sources(self, incoming):
        if self.job or any(self.case.glob("transcript-*.json")):
            raise ValueError("処理を開始した録音の順序は固定されています")
        sources = {row["file"]: row for row in self.sources}
        filenames = incoming.get("files")
        if (not isinstance(filenames, list) or len(set(filenames)) != len(filenames)
                or not set(filenames).issubset(sources)):
            raise ValueError("録音一覧を確認してください")
        write(self.case / "sources.json", [sources[name] for name in filenames])
        for removed in sources.keys() - set(filenames):
            (self.case / removed).unlink(missing_ok=True)

    def save_review(self, incoming):
        state = read(self.case / "review.json")
        if self.job or not state or state["revision"] != incoming.get("revision"):
            raise ValueError("現在の版を読み直してから再編集してください")
        rows = incoming["stories"]
        if not isinstance(rows, list) or len(rows) > 500:
            raise ValueError("語り一覧を確認してください")
        valid = {row[1] for row in interview_themes(self.case)} | {"テーマ確認", "その他"}
        timing = {part: read(self.case / f"transcript-{part}.json")["duration"]
                  for part in range(1, len(self.sources) + 1)}
        seen = set()
        for row in rows:
            if row["id"] in seen or row["theme"] not in valid or type(row["include"]) is not bool:
                raise ValueError("語りの識別子・テーマ・収録設定を確認してください")
            if not row["title"].strip() or len(row["title"]) > 120 or not row["body"].strip() or len(row["body"]) > 30000:
                raise ValueError("タイトルと本文を確認してください")
            if not row["spans"] or not all(span["part"] in timing and
                      0 <= span["start"] < span["end"] <= timing[span["part"]] for span in row["spans"]):
                raise ValueError("元音源の区間を確認してください")
            if row["include"] and row["theme"] == "テーマ確認":
                raise ValueError("収録する語りにテーマを設定してください")
            seen.add(row["id"])
        edited = [{key: row[key] for key in ("id", "theme", "title", "body", "include")} for row in rows]
        original = [{key: row[key] for key in ("id", "theme", "title", "body", "include")} for row in state["stories"]]
        if edited != original and not state.get("manualBase"):
            state["manualBase"] = original
        write(self.case / "review.json", {**state, "revision": state["revision"] + 1, "stories": rows})

    def save_answers(self, data):
        from interview_review_questions import review_questions

        state = read(self.case / "review.json")
        if self.job or not state or state["revision"] != data.get("revision"):
            raise ValueError("現在の版を読み直してから回答してください")
        terms = read(self.case / "review-answers.json", {}).get("terms", {})
        questions = {row["key"]: row for row in review_questions(state) if row["kind"] != "speaker"}
        values = data.get("terms", {})
        if not isinstance(values, dict):
            raise ValueError("語句の回答を確認してください")
        for key, answer in values.items():
            if key not in questions or not isinstance(answer, str) or len(answer) > 100:
                raise ValueError("確認した語句と回答を確認してください")
            question = questions[key]
            if answer.strip():
                terms[key] = {**question, "answer": answer.strip()}
            else:
                terms.pop(key, None)
        coverage = {row["id"] for row in state.get("coverage", [])}
        corrections = data.get("corrections", {})
        if not isinstance(corrections, dict) or any(key not in coverage or value not in {"narrator", "interviewer", "other", "mixed", "excluded", "include"}
               for key, value in corrections.items()):
            raise ValueError("発言の確認結果を確認してください")
        write(self.case / "review-answers.json", {"terms": terms, "corrections": corrections})

    def accept_proposal(self, data):
        from interview_review_questions import resolve_proposal

        state = read(self.case / "review.json")
        pending = self.case / "proposed-review.json"
        proposal = read(pending)
        if self.job or not state or not proposal or state["revision"] != data.get("revision"):
            raise ValueError("現在の原稿を確認してから差分を採用してください。原稿を編集した場合は再処理してください")
        if data.get("discard"):
            pending.unlink()
            return
        if state["revision"] != proposal["baseRevision"]:
            raise ValueError("原稿を編集したため、再処理案を取り下げてから再処理してください")
        if state.get("editorial") and quality.load_workspace(self.case)["version"]:
            raise ValueError("現在の原稿に確認・修正の記録があります。差分を採用する前に、その内容を確認してください")
        result = resolve_proposal(state, proposal, data.get("choices", {}))
        write(self.case / "review.json", result)
        pending.unlink()

    def draft_history(self, current):
        if not current:
            return []
        versions = []
        for path in self.case.glob("review-before-regeneration-*.json"):
            suffix = path.stem.rsplit("-", 1)[-1]
            if suffix.isdecimal() and int(suffix) < current["revision"]:
                versions.append(int(suffix))
        return sorted(versions, reverse=True)

    def restore_draft(self, data):
        current = read(self.case / "review.json")
        revision = data.get("restoreRevision")
        book = read(self.case / "test-book.json", {})
        if (self.job or not current or current["revision"] != data.get("revision")
                or book.get("confirmed") or (self.case / "proposed-review.json").exists()
                or type(revision) is not int or revision not in self.draft_history(current)):
            raise ValueError("現在の原稿と再生成案の状態を確認してから復元してください")
        previous = read(self.case / f"review-before-regeneration-{revision}.json")
        if not previous or previous["revision"] != revision:
            raise ValueError("復元する版を読み込めませんでした")
        active_version = current["revision"]
        working = read(self.case / quality.WORKING)
        if working and working["baseRevision"] == active_version:
            write(self.case / f"quality-before-restore-{active_version}.json", working)
        backup = self.case / f"review-before-regeneration-{active_version}.json"
        if not backup.exists():
            write(backup, current)
        write(self.case / "review.json", {**previous, "revision": active_version + 1})

    def apply(self, data):
        if (self.case / "proposed-review.json").exists():
            raise ValueError("再処理の差分を確認してからBOOKへ反映してください")
        state = read(self.case / "review.json")
        if self.job or not state:
            raise ValueError("最新のレビュー版を選んでください")
        if state.get("editorial"):
            work = quality.load_workspace(self.case)
            transcripts = self.available_transcripts()
            _, total = quality.evaluation(work, transcripts, self.spelling_decisions(transcripts))
            if not work["approved"] or not total["ready"] or work.get("pending") or (
                data.get("baseHash"), data.get("qualityVersion")
            ) != (work["baseHash"], work["version"]):
                raise ValueError("作業用原稿の総合判定を確認してから反映してください。")
            state = {**work["draft"], "revision": quality.book_revision(work)}
        elif state["revision"] != data.get("revision"):
            raise ValueError("最新のレビュー版を選んでください")
        previous = read(self.case / "test-book.json")
        if previous and state.get("editorial") and not str(previous["revision"]).startswith("quality-"):
            raise ValueError("このTEST BOOKには既存の原稿があります。既存の版を保護するため反映できません。")
        if previous and previous["revision"] == state["revision"]:
            self.publish_local_batch(previous)
            return
        if previous and previous.get("confirmed"):
            raise ValueError("完成確定済みのTEST作品です")
        selected = [{**r, "theme": current_book_theme(r["theme"])} for r in state["stories"] if r["include"]]
        if not selected:
            raise ValueError("確認済みの語りを一つ以上収録してください")
        selected = self.in_book_order(selected)
        (self.case / "proof.pdf").unlink(missing_ok=True)
        book = {"revision": state["revision"], "stories": selected, "confirmed": False}
        write(self.case / "test-book.json", book)
        self.publish_local_batch(book)

    def in_book_order(self, stories):
        rank = {row[1]: index for index, row in enumerate(interview_themes(self.case))}
        return sorted(stories, key=lambda row: rank.get(current_book_theme(row["theme"]), len(rank)))

    def draft_page_count(self, revision):
        with self.lock:
            work = quality.load_workspace(self.case)
            if quality.book_revision(work) != revision:
                raise ValueError("原稿が更新されました。")
            if self.draft_page_cache and self.draft_page_cache["revision"] == revision:
                return self.draft_page_cache
            stories = [row for row in work["draft"]["stories"] if row["include"]]
            if not stories:
                return {"revision": revision, "pages": None}
            edition = self.print_edition(self.in_book_order(stories))
        command = """
            import { readFileSync } from 'node:fs';
            import { buildBookPages, createBookEdition } from './src/lib/bookEdition.js';
            import { interviewEdition } from './scripts/render_interview_pdf.mjs';
            const source = interviewEdition(JSON.parse(readFileSync(0, 'utf8')));
            console.log(buildBookPages(createBookEdition(source)).length);
        """
        try:
            proc = subprocess.run(["node", "--input-type=module", "-e", command], cwd=HERE.parents[2],
                                  input=json.dumps(edition, ensure_ascii=False), text=True,
                                  capture_output=True, check=True, timeout=15)
            pages = int(proc.stdout.strip())
        except (OSError, subprocess.SubprocessError, ValueError):
            raise ValueError("現在の原稿のページ数を計算できませんでした。") from None
        with self.lock:
            self.draft_page_cache = {"revision": revision, "pages": pages}
            return self.draft_page_cache

    def story_interview_context(self, revision, story_id):
        work = quality.load_workspace(self.case)
        if quality.book_revision(work) != revision:
            raise ValueError("原稿が更新されました。")
        story = next((s for s in work["draft"]["stories"] if s["id"] == story_id and s["include"]), None)
        if not story:
            raise ValueError("話が見つかりません。")
        return {"questions": nearby_questions(story, question_runs(work["draft"].get("coverage", []))),
                "sources": [{"part": i, "duration": row["duration"]} for i, row in enumerate(self.sources, 1)]}

    def story_source_disposition(self, revision, story_id):
        work = quality.load_workspace(self.case)
        if quality.book_revision(work) != revision:
            raise ValueError("原稿が更新されました。")
        stories = {story["id"]: story for story in work["draft"]["stories"] if story["include"]}
        story = stories.get(story_id)
        if not story:
            raise ValueError("話が見つかりません。")
        source_ids = set(story.get("sourceIds", []))
        ranges = story.get("spans", []) + listening_spans(story)
        recorded = work.get("sourceDecisions", {})
        coverage = work["draft"].get("coverage", [])
        by_id = {row["id"]: row for row in coverage}

        def source(row):
            return {key: row[key] for key in ("id", "text", "part", "start", "end")}

        entries = {"unconfirmed": [], "elsewhere": [], "excluded": [], "linked": []}
        for row in coverage:
            key = row["id"]
            if row["speaker"] != "narrator" or not (key in source_ids or any(
                row["part"] == span["part"] and row["end"] > span["start"] - 25
                and row["start"] < span["end"] + 25 for span in ranges
            )):
                continue
            destinations = [stories[key]["title"] for key in row["storyIds"] if key in stories and key != story_id]
            entry = source(row)
            if isinstance(recorded.get(key), str) and recorded[key].strip():
                entries["excluded"].append({**entry, "note": recorded[key]})
            elif key in source_ids:
                entries["linked"].append(entry)
            elif destinations:
                entries["elsewhere"].append({**entry, "destinations": destinations})
            else:
                entries["unconfirmed"].append(entry)

        notes = read(self.case / "story-source-notes.json", {}).get(story_id, [])
        examples = [{**note, "clips": [source(by_id[key]) for key in note["sourceIds"] if key in by_id]}
                    for note in notes if note.get("bodyHash") == quality.signature(story["body"].encode())]
        from interview_episode_ledger import audited_items

        return {"examples": examples, "entries": entries, "episodes": audited_items(work).get(story_id, []),
                "voiceComparison": work.get("voiceComparison", {}).get(story_id)}

    def story_audio_preview(self, revision, story_id):
        from stage_book_interview import assemble_audio

        with self.lock:
            work = quality.load_workspace(self.case)
            if quality.book_revision(work) != revision:
                raise ValueError("原稿が更新されました。最新版から試聴してください。")
            story = next((row for row in work["draft"]["stories"]
                          if row["id"] == story_id and row["include"]), None)
            if not story or not listening_spans(story):
                raise ValueError("この話の収録音声がありません。")
            sources = self.sources
        item = self.story_audio_item(story)
        for span in item["spans"]:
            part = span["part"]
            if not (1 <= part <= len(sources) and 0 <= span["from"] < span["to"] <= sources[part - 1]["duration"]):
                raise ValueError("音声の収録区間を確認してください。")
        # The export and preview use the same clip order, pauses and encoding.
        key = json.dumps([item["spans"], [source["sha256"] for source in sources]], sort_keys=True)
        item["file"] = hashlib.sha256(key.encode()).hexdigest() + ".m4a"
        with self.preview_lock:
            if self.preview_dir is None:
                self.preview_dir = tempfile.TemporaryDirectory(prefix="tateyoko-audio-preview-")
            output = Path(self.preview_dir.name)
            path = output / item["file"]
            if not path.exists():
                try:
                    assemble_audio(item, output, lambda part: self.case / sources[part - 1]["file"])
                except (OSError, subprocess.SubprocessError, AssertionError):
                    path.unlink(missing_ok=True)
                    raise ValueError("収録音声を準備できませんでした。") from None
        return path

    @staticmethod
    def story_audio_item(story):
        spans = [{"part": span["part"], "from": span["start"], "to": span["end"]}
                 for span in listening_spans(story)]
        return {"title": story["title"], "spans": spans,
                "seconds": sum(span["to"] - span["from"] for span in spans) + 0.3 * (len(spans) - 1)}

    def export(self, data):
        from stage_book_interview import assemble_audio

        book = read(self.case / "test-book.json")
        if not book or book["revision"] != data.get("revision"):
            raise ValueError("反映した版を確認してください")
        revision = book["revision"]
        batch_path = self.case / f"export-{revision}"
        batch_path.mkdir(mode=0o700, exist_ok=True)
        batch_id_path = self.case / "batch.json"
        batch_id = read(batch_id_path)
        if batch_id is None:
            batch_id = str(uuid.uuid4())
            write(batch_id_path, batch_id)
        sources = self.sources
        entries = []
        for story in book["stories"]:
            identity = str(uuid.uuid5(uuid.UUID(batch_id), story["id"]))
            item = {**self.story_audio_item(story), "body": story["body"],
                    "theme": current_book_theme(story["theme"])}
            item.update(answer_id=identity, file=f"01-{identity}.m4a",
                        route="title", refs=[], preferred_question_id=None)
            assemble_audio(item, batch_path, lambda part: self.case / sources[part - 1]["file"])
            entries.append(item)
        write(batch_path / "batch.json", batch_id)
        write(batch_path / "import-manifest-private.json", entries)

    def print_edition(self, stories, book=None):
        from paper_template import SETTINGS
        book = book or {}
        codes = {label: code for code, label, _ in interview_themes(self.case)}
        codes["その他"] = "interview-other"
        binding = self.binding
        return {
            "title": binding.get("bookTitle") or "わたしの物語（制作TEST）",
            "subjectName": binding.get("label") or "語り手",
            "mode": "draft", "includeWebBookQr": book.get("includeWebBookQr", binding.get("includeWebBookQr", False)) is True,
            "subtitle": book.get("subtitle", binding.get("subtitle", "")),
            "footerText": book.get("footerText", binding.get("footerText", "")), **SETTINGS,
            "stories": [{"id": row["id"], "question": row["title"], "body": row["body"],
                         "themeCode": row.get("themeCode") or codes.get(current_book_theme(row["theme"]), "interview-other"),
                         "themeLabel": current_book_theme(row["theme"]), "themeOrder": row.get("themeOrder"),
                         "photos": row.get("photos", []), "photoLayout": row.get("photoLayout"),
                         "hasAudio": row.get("hasAudio", bool(row.get("audio") or row.get("spans")))}
                        for row in stories],
        }

    def proof_version(self, edition, book):
        from paper_template import REVISION
        digest = hashlib.sha256(json.dumps(edition, sort_keys=True).encode()).hexdigest()
        return [REVISION, book["revision"], digest]

    def has_proof(self):
        book = read(self.case / "test-book.json")
        if not book or not (self.case / "proof.pdf").is_file():
            return False
        if book.get("confirmed"):
            return True
        edition = self.print_edition(self.print_stories(book), book)
        return read(self.case / "proof-version.json") == self.proof_version(edition, book)

    def proof(self, data):
        book = read(self.case / "test-book.json")
        if not book or book["revision"] != data.get("revision"):
            raise ValueError("反映した版を確認してください")
        if book.get("confirmed"):
            if self.has_proof():
                return
            raise ValueError("確定済みの校正PDFは再作成できません")
        from paper_template import RENDERER
        edition = self.print_edition(self.print_stories(book), book)
        source = self.case / "edition.json"
        pending = self.case / "pending-proof.pdf"
        write(source, edition)
        with (self.case / "proof.log").open("ab") as log:
            subprocess.run(["node", str(RENDERER), str(source), str(pending)],
                           stdout=log, stderr=log, timeout=200, check=True)
        pending.replace(self.case / "proof.pdf")
        write(self.case / "proof-version.json", self.proof_version(edition, book))


def serve(console, port):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            return

        def reply(self, content, status=200, content_type="application/json; charset=utf-8"):
            if not isinstance(content, bytes):
                content = json.dumps(content, ensure_ascii=False).encode()
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(content)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            self.wfile.write(content)

        def send_audio(self, path, media):
            size = path.stat().st_size
            start, end = 0, size - 1
            header = self.headers.get("Range")
            if header:
                match = re.fullmatch(r"bytes=(\d*)-(\d*)", header)
                if match and match[1]:
                    start = int(match[1])
                    if match[2]:
                        end = min(end, int(match[2]))
                elif match and match[2]:
                    start = max(0, size - int(match[2]))
                else:
                    start = size
                if start > end:
                    self.send_response(416)
                    self.send_header("Content-Range", f"bytes */{size}")
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
            self.send_response(206 if header else 200)
            if header:
                self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Type", media)
            self.send_header("Content-Length", str(end - start + 1))
            self.end_headers()
            try:
                with path.open("rb") as audio:
                    audio.seek(start)
                    remaining = end - start + 1
                    while remaining:
                        chunk = audio.read(min(remaining, 64 * 1024))
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                        remaining -= len(chunk)
            except (BrokenPipeError, ConnectionResetError):
                pass

        def route(self):
            if self.headers.get("Host") != f"127.0.0.1:{self.server.server_port}":
                return None
            origin = self.headers.get("Origin")
            if origin and origin != f"http://127.0.0.1:{self.server.server_port}":
                return None
            path = urlsplit(self.path).path
            stem = "/" + console.token + "/"
            return path[len(stem):] if path.startswith(stem) else None

        def do_GET(self):
            route = self.route()
            if route == "":
                return self.reply((HERE / "interview_test_admin.html").read_bytes(), content_type="text/html; charset=utf-8")
            if route == "identity":
                binding = console.binding
                return self.reply({key: binding.get(key) for key in ("caseId", "bookId", "batch")})
            if route == "state":
                with console.lock:
                    return self.reply(console.state())
            if route == "gate-transcript":
                if not console.transcript_confirmation:
                    return self.reply({"error": "ページがありません"}, 404)
                import interview_transcript_gate as gate

                with console.lock:
                    return self.reply(gate.full_transcript(console.case))
            if route in {"quality-ui.js", "transcript-gate-ui.js", "transcript-desktop-ui.js"}:
                return self.reply((HERE / route).read_bytes(), content_type="text/javascript; charset=utf-8")
            if route and route.startswith("story-chat/"):
                from interview_story_chat import chat_view

                try:
                    with console.lock:
                        return self.reply(chat_view(console, route.split("/", 1)[1]))
                except ValueError as exc:
                    return self.reply({"error": str(exc)}, 400)
            if route == "book-chat":
                from interview_book_chat import book_history

                with console.lock:
                    try:
                        return self.reply(book_history(console))
                    except ValueError as exc:
                        return self.reply({"error": str(exc)}, 400)
            if console.transcript_confirmation and route == "clean-text":
                from interview_clean_text import preview

                try:
                    with console.lock:
                        return self.reply(preview(console.case))
                except ValueError as error:
                    return self.reply({"error": str(error)}, 400)
            if console.transcript_confirmation and route and (match := re.fullmatch(
                    r"story-editions/(quality-[a-f0-9]{12}-[0-9]+)/([A-Za-z0-9_-]{1,100})", route)):
                from interview_clean_text import story_comparison

                try:
                    with console.lock:
                        work = quality.load_workspace(console.case)
                        if quality.book_revision(work) != match[1]:
                            raise ValueError("原稿が更新されました。最新版をご確認ください。")
                        story = next((s for s in work["draft"]["stories"] if s["id"] == match[2] and s["include"]), None)
                        if not story:
                            raise ValueError("話が見つかりません。")
                        return self.reply(story_comparison(console.case, work, story))
                except ValueError as error:
                    return self.reply({"error": str(error)}, 400)
            if route == "quality":
                with console.lock:
                    try:
                        return self.reply(quality.view(console))
                    except ValueError as error:
                        return self.reply({"error": str(error)}, 400)
            if route in {"comparison", "quality-comparison"}:
                approved = console.case / "comparison-reference.json"
                first = console.case / "first-editorial-draft.json"
                review_path = console.case / "review.json"
                if not all(path.is_file() for path in (approved, first, review_path)):
                    return self.reply({"error": "原稿生成後に承認版と比較できます"}, 404)
                from compare_interview_draft import load, comparison_markdown
                with console.lock:
                    current = quality.load_workspace(console.case)["draft"]["stories"] if route == "quality-comparison" else load(review_path)
                    report = comparison_markdown(load(first), current, load(approved))
                return self.reply(report.encode("utf-8"), content_type="text/markdown; charset=utf-8")
            if console.transcript_confirmation and route and (match := re.fullmatch(
                    r"draft-pages/(quality-[a-f0-9]{12}-[0-9]+)", route)):
                try:
                    return self.reply(console.draft_page_count(match[1]))
                except ValueError as error:
                    return self.reply({"error": str(error)}, 400)
            if console.transcript_confirmation and route and (match := re.fullmatch(
                    r"story-interview/(quality-[a-f0-9]{12}-[0-9]+)/([A-Za-z0-9_-]{1,100})", route)):
                try:
                    with console.lock:
                        return self.reply(console.story_interview_context(match[1], match[2]))
                except ValueError as error:
                    return self.reply({"error": str(error)}, 400)
            if console.transcript_confirmation and route and (match := re.fullmatch(
                    r"story-source-disposition/(quality-[a-f0-9]{12}-[0-9]+)/([A-Za-z0-9_-]{1,100})", route)):
                try:
                    with console.lock:
                        return self.reply(console.story_source_disposition(match[1], match[2]))
                except ValueError as error:
                    return self.reply({"error": str(error)}, 400)
            if console.transcript_confirmation and route and (match := re.fullmatch(
                    r"draft-audio/(quality-[a-f0-9]{12}-[0-9]+)/([A-Za-z0-9_-]{1,100})", route)):
                try:
                    path = console.story_audio_preview(match[1], match[2])
                except ValueError as error:
                    return self.reply({"error": str(error)}, 400)
                return self.send_audio(path, "audio/mp4")
            if route and (match := re.fullmatch(r"audio/(\d+)", route)):
                n = int(match[1])
                if 1 <= n <= len(console.sources):
                    source = console.sources[n - 1]
                    return self.send_audio(console.case / source["file"], source["media"])
            if route and (match := re.fullmatch(r"reference-audio/(\d+)/(\d+(?:\.\d+)?)/(\d+(?:\.\d+)?)", route)):
                n, start, end = int(match[1]), float(match[2]), float(match[3])
                sources = console.sources
                if not (1 <= n <= len(sources) and 0 <= start < end and end - start <= 60 and start < 86400):
                    return self.reply({"error": "試聴区間を確認してください"}, 400)
                try:
                    samples = decode(console.case / sources[n - 1]["file"], start=start, end=end)
                    output = BytesIO()
                    with wave.open(output, "wb") as audio:
                        audio.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
                        audio.writeframes((samples * 32768).astype("<i2").tobytes())
                    return self.reply(output.getvalue(), content_type="audio/wav")
                except (OSError, subprocess.SubprocessError):
                    return self.reply({"error": "基準区間の音声を読み込めませんでした"}, 400)
            if route in {"web-book", "family-shelf"}:
                book = read(console.case / "test-book.json")
                if not book:
                    return self.reply({"error": "TEST BOOKを反映してください"}, 404)
                if route == "family-shelf":
                    body = ('<h1>家族の本棚（ローカルTEST）</h1>' +
                            ('<p><a href="web-book">完成したTEST Web BOOKを開く</a></p>'
                             if book["confirmed"] else '<p>制作中</p>'))
                else:
                    body = '<h1>わたしの物語（ローカルTEST）</h1>'
                    for row in book["stories"]:
                        clips = ''.join(f'<audio controls preload="none" src="audio/{span["part"]}#t={span["start"]},{span["end"]}"></audio>'
                                        for span in listening_spans(row))
                        body += (f'<article><small>{escape(current_book_theme(row["theme"]))}</small><h2>{escape(row["title"])}</h2>'
                                 f'<p style="white-space:pre-wrap">{escape(row["body"])}</p>{clips}</article>')
                page = ('<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width">'
                        '<style>body{background:#faf8f2;color:#25463a;font:17px/1.75 system-ui,sans-serif;margin:auto;padding:22px;max-width:750px}article{border-top:1px solid #c8d1c6;padding:22px 0}audio{max-width:100%}</style>'
                        '<a href="./">管理画面</a>' + body + '</html>')
                return self.reply(page.encode(), content_type="text/html; charset=utf-8")
            if route == "proof.pdf" and console.has_proof():
                return self.reply((console.case / "proof.pdf").read_bytes(), content_type="application/pdf")
            return self.reply({"error": "ページがありません"}, 404)

        def do_POST(self):
            route = self.route()
            if route not in {"upload", "transcribe", "prepare-terms", "suggest", "generate", "pause", "arrange", "review", "answers",
                             "review-proposal", "restore-draft", "reference-feedback", "reference-selection", "preflight-names",
                             "gate-scan", "gate-voice", "gate-auto", "gate-material", "gate-identity", "gate-answer", "gate-role", "gate-line", "gate-undo", "gate-redo", "gate-confirm", "clean-text-confirm", "apply", "proof", "complete", "export", "quality", "story-chat", "story-chat-apply", "book-chat", "book-chat-apply"}:
                return self.reply({"error": "ページがありません"}, 404)
            try:
                length = int(self.headers["Content-Length"])
                with console.lock:
                    if route == "upload":
                        self.upload(length)
                    else:
                        if not 0 < length <= 8 * 1024 * 1024:
                            raise ValueError("送信サイズを確認してください")
                        data = json.loads(self.rfile.read(length))
                        if route in {"transcribe", "prepare-terms", "suggest", "generate", "gate-scan"}:
                            console.start(route, data.get("references"), data.get("background", data.get("notes", "")),
                                          data.get("mode", "assisted"), data.get("corrections"), data.get("cleanRevision"))
                        elif route == "clean-text-confirm":
                            from interview_clean_text import confirm

                            if not console.transcript_confirmation or console.job or read(console.case / "test-book.json", {}).get("confirmed"):
                                raise ValueError("編集できるTEST案件を開いてください。")
                            confirm(console.case, data.get("revision"))
                        elif route.startswith("gate-"):
                            console.update_transcript_gate(route, data)
                        elif route == "preflight-names":
                            console.save_preflight_names(data)
                        elif route == "reference-feedback":
                            console.review_reference(data)
                        elif route == "reference-selection":
                            console.save_reference_selection(data)
                        elif route == "pause":
                            if not console.job:
                                raise ValueError("停止できる処理がありません")
                            (console.case / "pause-request").touch()
                        elif route == "arrange":
                            console.arrange_sources(data)
                        elif route == "review":
                            console.save_review(data)
                        elif route == "answers":
                            console.save_answers(data)
                        elif route == "review-proposal":
                            console.accept_proposal(data)
                        elif route == "restore-draft":
                            console.restore_draft(data)
                        elif route in {"book-chat", "book-chat-apply"}:
                            from interview_book_chat import apply_book_proposal, run_book_chat

                            action = run_book_chat if route == "book-chat" else apply_book_proposal
                            return self.reply(action(console, data))
                        elif route in {"story-chat", "story-chat-apply"}:
                            from interview_story_chat import chat_apply, submit

                            return self.reply((submit if route == "story-chat" else chat_apply)(console, data))
                        elif route == "quality":
                            return self.reply(quality.change(console, data))
                        elif route == "apply":
                            console.apply(data)
                        elif route == "proof":
                            console.proof(data)
                        elif route == "export":
                            console.export(data)
                        elif route == "complete":
                            book = read(console.case / "test-book.json")
                            if not book or book["revision"] != data["revision"] or not console.has_proof():
                                raise ValueError("反映した版の校正PDFを確認してください")
                            if not book["confirmed"]:
                                book["confirmed"] = True
                                write(console.case / "test-book.json", book)
                return self.reply({"ok": True})
            except (subprocess.SubprocessError, OSError):
                return self.reply({"error": "成果物を生成できませんでした。案件のログを確認してください"}, 500)
            except (ValueError, KeyError, TypeError) as exc:
                return self.reply({"error": str(exc)}, 400)

        def upload(self, length):
            if not 0 < length <= MAX_AUDIO or console.job or any(console.case.glob("transcript-*.json")):
                raise ValueError("録音のサイズまたは案件の状態を確認してください")
            filename = Path(unquote(self.headers.get("X-Audio-Name", ""))).name
            suffix = Path(filename).suffix.lower()
            if suffix not in ALLOWED_SUFFIX:
                raise ValueError("音声ファイルを指定してください")
            path = console.case / "incoming"
            digest = hashlib.sha256()
            try:
                with path.open("wb") as file:
                    remaining = length
                    while remaining:
                        data = self.rfile.read(min(remaining, 1024 * 1024))
                        if not data:
                            raise ValueError("音声の受信が途中で止まりました")
                        remaining -= len(data)
                        digest.update(data)
                        file.write(data)
                sources = console.sources
                checksum = digest.hexdigest()
                if not any(s["sha256"] == checksum for s in sources):
                    stored = f"source-{uuid.uuid4().hex}{suffix}"
                    path.replace(console.case / stored)
                    media = {".m4a": "audio/mp4", ".mp4": "video/mp4", ".wav": "audio/wav",
                             ".mp3": "audio/mpeg", ".flac": "audio/flac", ".ogg": "audio/ogg"}[suffix]
                    from interview_test_worker import get_duration
                    duration = get_duration(console.case / stored)
                    if duration is None:
                        (console.case / stored).unlink()
                        raise ValueError("録音ファイルの長さを取得できませんでした")
                    source = {"name": filename, "file": stored, "sha256": checksum, "duration": duration,
                              "bytes": length, "media": media}
                    if console.transcript_confirmation:
                        from voice_memo_alignment import has_embedded_transcript

                        source["embeddedTranscript"] = has_embedded_transcript(console.case / stored, source)
                    sources.append(source)
                    write(console.case / "sources.json", sources)
            finally:
                path.unlink(missing_ok=True)

    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    print(f"http://127.0.0.1:{server.server_port}/{console.token}/", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--case", type=Path, required=True)
    parser.add_argument("--models", type=Path, required=True)
    parser.add_argument("--port", type=int, default=0)
    parser.add_argument("--transcript-confirmation", action="store_true")
    args = parser.parse_args()
    serve(Console(args.case.resolve(), args.models.resolve(), args.transcript_confirmation), args.port)
