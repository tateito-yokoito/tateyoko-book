"""Book-scope editing requests for the private Mac TEST manuscript."""
import copy
import json
import re
import subprocess
import sys
import tempfile
import threading
import uuid
from pathlib import Path

from interview_chat_runtime import (QUEUE_TIMEOUT, ChatStalled, begin, chat_clock, snapshot, stop_process, timings,
                                    wait_for_output)
from interview_editorial_round import fingerprint, original_transcript_rows, story_material
from interview_quality_review import change, load_workspace, paragraphs, read, write
from interview_story_context import listening_spans

HISTORY = "book-editing-chat.json"
AUDIT = "book-audio-order-audit.json"
DIRECTIVE_AUDITS = "book-directive-audits.json"
AUDIO_ORDER = re.compile(
    r"(?:なるべく|できるだけ)?(?:音声|原音|録音|語り)の(?:順番?|流れ)に(?:沿って|合わせて)"
    r"(?:文章|原稿|本文)に(?:して|し直して)(?:ください)?[。！!\s]*"
)


def book_scope(message, stories):
    titles = sorted(((s["title"], index) for index, s in enumerate(stories)),
                    key=lambda item: len(item[0]), reverse=True)
    if not titles:
        raise ValueError("点検する原稿がありません。")
    alternatives = "|".join(re.escape(title) for title, _ in titles)
    ref = "(?:" + alternatives + ")"
    hook = r"[\s」』】）]*(?:という話|の話|この話|の回|という回)?\s*"
    limits = {title: i for title, i in titles}
    ranged = re.search(r"(" + ref + ")" + hook + r"から[\s「『【（]*(?P<end>" + ref + ")" + hook + r"まで", message)
    if ranged:
        first, last = limits[ranged[1]], limits[ranged["end"]]
        if first > last:
            raise ValueError("点検範囲の最初の話と最後の話の順番を確認してください。")
        return stories[first:last+1], f"「{stories[first]['title']}」から「{stories[last]['title']}」まで"
    bound = re.search(r"(" + ref + ")" + hook + r"(?P<direction>以降|以後|から先|から最後まで|以降全部|以降すべて|から|まで)", message)
    if bound:
        index = limits[bound[1]]
        if bound["direction"] == "から" and "まで" in re.split(r"[。！!?？\n]", message[bound.end():], 1)[0]:
            raise ValueError("点検範囲の最後の話を、右の一覧の見出しで指定してください。")
        if bound["direction"] == "まで":
            return stories[:index+1], f"「{bound[1]}」まで"
        return stories[index:], f"「{bound[1]}」以降"
    only = re.search(r"(" + ref + ")" + hook + r"(?:だけ|のみ)", message)
    if only:
        return [stories[limits[only[1]]]], f"「{only[1]}」のみ"
    if re.search(r"話[\s」』]*(?:以降|以後|から先|から最後|まで|だけ|のみ)|[」』](?:以降|以後|から先|だけ|のみ)", message):
        raise ValueError("点検範囲を特定できませんでした。右の一覧にある見出しを入れてください。")
    return stories, "BOOK全体"



def theme_scope(theme, stories):
    from interview_test_worker import current_book_theme

    if not isinstance(theme, str):
        raise ValueError("点検するテーマを選んでください。")
    chosen = [story for story in stories if current_book_theme(story["theme"]) == theme]
    if not chosen:
        raise ValueError("最新版にあるテーマを選び直してください。")
    return chosen, theme


def review_key(story, material):
    return fingerprint([story, material])


def book_history(console):
    work = load_workspace(console.case)
    from interview_story_chat import story_matches

    stories = {story["id"]: story for story in work["draft"]["stories"] if story["include"]}
    messages = read(console.case / HISTORY, [])
    for item in messages:
        if item["status"] == "running" and item["id"] != console.book_chat_job:
            item["status"] = "interrupted"
        if item["status"] == "running" and console.book_chat_progress:
            item["progress"] = snapshot(console.book_chat_progress)
        item["canRetry"] = item["status"] in {"failed", "interrupted", "incomplete"}
        for proposal in item["proposals"]:
            proposal["applied"] = f'{item["id"]}/{proposal["storyId"]}' in work.get("bookChatApplied", {})
            story = stories.get(proposal["storyId"])
            proposal["canApply"] = bool(story and not proposal["applied"] and story_matches(work, story, proposal))
    return {"messages": messages[-12:]}


def validate_request(console, data):
    if not console.transcript_confirmation or read(console.case / "test-book.json", {}).get("confirmed"):
        raise ValueError("編集できるTEST原稿を開いてください。")
    work = load_workspace(console.case)
    if (data.get("baseHash"), data.get("version")) != (work["baseHash"], work["version"]):
        raise ValueError("原稿が更新されました。最新版でやり直してください。")
    return work


def ordered_blocks(story, source_rows):
    """Find proved whole-paragraph inversions in the order of the actual listening ranges."""
    order = {}
    for clip, span in enumerate(listening_spans(story)):
        for key in story["sourceIds"]:
            row = source_rows.get(key)
            if (row and row["part"] == span["part"] and span["start"] <= row["start"] < span["end"]
                    and key not in order):
                order[key] = (clip, row["start"])
    blocks = paragraphs(story)
    starts = []
    for block in blocks:
        marks = [order.get(key) for key in block["sourceIds"]]
        if not marks or None in marks:
            return {}
        starts.append((min(marks), max(marks)))
    if not starts:
        return {}
    indexed = sorted(range(len(starts)), key=lambda i: starts[i][0])
    if indexed == list(range(len(starts))):
        return {"note": "段落の出典は再生順に並んでいます。"}
    if any(starts[left][1] >= starts[right][0] for left, right in zip(indexed, indexed[1:])):
        return {}
    # A block that relies on the preceding context must be handled as a rewrite.
    if any(blocks[i]["body"].startswith(("その", "そこで", "それ", "こうして", "このとき", "ただ", "でも"))
           for i in indexed if indexed[i] != i):
        return {}
    return {"blocks": [blocks[i] for i in indexed], "note": "出典が重ならない段落を、通し再生で聞こえる順に並べる案です。"}


def checked_blocks(story, blocks):
    from interview_test_editor import contains_editing_instructions

    if not isinstance(blocks, list) or not 1 <= len(blocks) <= 80:
        return None
    known = set(story["sourceIds"])
    used = set()
    for block in blocks:
        if not isinstance(block, dict):
            return None
        text, sources = block.get("body"), block.get("sourceIds")
        if (not isinstance(text, str) or not text.strip() or len(text) > 3200 or contains_editing_instructions(text)
                or not isinstance(sources, list) or not sources
                or any(not isinstance(key, str) or key not in known for key in sources)):
            return None
        used.update(sources)
    if used != known or [b["body"] for b in blocks] == [b["body"] for b in paragraphs(story)]:
        return None
    return blocks


def run_book_chat(console, data):
    work = validate_request(console, data)
    message = data.get("message")
    if not isinstance(message, str) or not 1 <= len(message.strip()) <= 1200:
        raise ValueError("編集への指示を1〜1,200文字で入力してください。")
    if console.book_chat_job:
        raise ValueError("複数話の点検を実行中です。")
    message = message.strip()
    history = read(console.case / HISTORY, [])
    stories = [story for story in work["draft"]["stories"] if story["include"]]
    retry_id = data.get("retryId")
    prior = next((item for item in history if item["id"] == retry_id), None) if retry_id else None
    if retry_id and (not prior or prior["message"] != message or prior["id"] == console.book_chat_job):
        raise ValueError("保存済みの指示を確認してください。")
    theme = prior.get("theme") if prior else data.get("theme")
    stories, scope = theme_scope(theme, stories) if theme is not None else book_scope(message, stories)
    order_request = bool(AUDIO_ORDER.fullmatch(message))
    report = {"id": retry_id or uuid.uuid4().hex, "message": message, "status": "running", "total": len(stories),
              "scope":scope, "theme":theme, "findings": [], "proposals": [], "activeTitle": stories[0]["title"]}
    if prior:
        history[history.index(prior)] = report
    else:
        history = history[-11:] + [report]
    write(console.case / HISTORY, history)
    console.book_chat_job = report["id"]

    def run():
        from interview_story_chat import order_reply, source_reply, source_signature, voice_preserving_proposal

        model = BookModel(console)
        try:
            originals = original_transcript_rows(console.case)
            coverage = {r["id"]: r for r in work["draft"].get("coverage", [])}
            verified = (read(console.case / AUDIT, {}) if order_request else
                        read(console.case / DIRECTIVE_AUDITS, {}).get(fingerprint(message), {}))
            for story in stories:
                with console.lock:
                    console.book_chat_progress = None
                    report["activeTitle"] = story["title"]
                    write(console.case / HISTORY, history)
                material = story_material(work, story, originals)
                item = verified.get(story["id"], {})
                if item.get("material") != review_key(story, material):
                    item = ordered_blocks(story, coverage) if order_request else {}
                if not item:
                    reviewed = source_reply(work, story, message) or order_reply(console.case, work, story, material, message)
                    if reviewed:
                        item = {"note": reviewed["reply"], "blocks": reviewed.get("proposal", {}).get("blocks"),
                                "sources": reviewed.get("sources", [])}
                    elif voice := voice_preserving_proposal(story, material, message):
                        item = {"note": voice["reply"], "blocks": [
                            {**block, "body": text, "check": [] if text != block["body"] else block.get("check", [])}
                            for block, text in zip(paragraphs(story), voice["proposal"]["paragraphs"])
                        ]}
                    else:
                        item = ask_story(model, story, material, message)
                blocks = checked_blocks(story, item.get("blocks"))
                note = item.get("note") or "変更箇所を絞り込めませんでした。"
                status = "未点検" if item.get("unreviewed") else (
                    "要確認" if item.get("uncertain") or item.get("blocks") and blocks is None else
                    "改稿案あり" if blocks else "変更なし")
                with console.lock:
                    report["findings"].append({"storyId": story["id"], "title": story["title"], "status": status,
                                               "note": note, "sources": item.get("sources", []),
                                               **({"timing": item["timing"]} if "timing" in item else {})})
                    if blocks:
                        report["proposals"].append({"storyId": story["id"], "title": story["title"],
                                                    "storyHash": fingerprint(story), "sourceHash": source_signature(work, story),
                                                    "note": note, "blocks": blocks,
                                                    "before": story["body"],
                                                    "after": "\n\n".join(b["body"] for b in blocks)})
                    write(console.case / HISTORY, history)
            report["status"] = "incomplete" if any(f["status"] == "未点検" for f in report["findings"]) else "complete"
        except (OSError, ValueError):
            report["status"] = "failed"
        finally:
            model.close()
            with console.lock:
                report["activeTitle"] = None
                write(console.case / HISTORY, history)
                console.book_chat_job = None
                console.book_chat_progress = None

    threading.Thread(target=run, daemon=True).start()
    return book_history(console)


class BookModel:
    """Reuse a running model and restart it for the next story after a failure."""

    def __init__(self, console):
        self.console = console
        self.process = None
        self.folder = None
        self.has_slot = False
        self.timing = None
        self.fail_reason = None

    def answer(self, material, message):
        job = {"queued": chat_clock()}
        self.console.book_chat_progress = job
        self.fail_reason = None
        self.timing = None
        try:
            fresh = self.process is None
            if fresh:
                if not self.console.editorial_model_lock.acquire(timeout=QUEUE_TIMEOUT):
                    raise ChatStalled("編集モデルの順番待ちが15分を超えました。")
                self.has_slot = True
                self.folder = tempfile.TemporaryDirectory(prefix="tateyoko-book-chat-")
            output = Path(self.folder.name) / f"{uuid.uuid4().hex}.json"
            progress = output.with_suffix(".progress")
            begin(job, progress, "loading" if fresh else "sources")
            if fresh:
                with (self.console.case / "book-chat.log").open("ab") as log:
                    self.process = subprocess.Popen(
                        [sys.executable, str(Path(__file__).with_name("interview_story_chat.py")),
                         str(self.console.models), "--book-worker"], stdin=subprocess.PIPE, stdout=log, stderr=log)
            command = {"material": material, "prior": [], "message": message,
                       "output": str(output), "progressPath": str(progress), "book": True}
            self.process.stdin.write((json.dumps(command, ensure_ascii=False) + "\n").encode())
            self.process.stdin.flush()
            return wait_for_output(self.process, output, job)
        except (OSError, RuntimeError, ValueError) as exc:
            self.fail_reason = str(exc) if isinstance(exc, (ChatStalled, RuntimeError)) else (
                "編集モデルとの通信が中断しました。")
        finally:
            self.timing = timings(job)
            if job.get("progress"):
                progress.unlink(missing_ok=True)
                output.unlink(missing_ok=True)
            if self.fail_reason:
                self.close()

    def close(self):
        try:
            if self.process:
                stop_process(self.process)
                try:
                    self.process.stdin.close()
                except OSError:
                    pass
                self.process = None
            if self.folder:
                self.folder.cleanup()
                self.folder = None
        finally:
            if self.has_slot:
                self.console.editorial_model_lock.release()
                self.has_slot = False


def ask_story(model, story, material, message):
    answer = model.answer(material, message)
    if model.fail_reason:
        return {"unreviewed": True, "note": model.fail_reason, "timing": model.timing}
    from interview_story_chat import parse_answer

    parsed = parse_answer(answer, story)
    if parsed.get("status") == "failed":
        return {"unreviewed": True, "note": parsed["reply"], "timing": model.timing}
    proposal = parsed.get("proposal")
    if proposal:
        return {"blocks": [{**copy.deepcopy(block), "body": text, "check": [] if text != block["body"]
                            else block.get("check", [])}
                           for block, text in zip(paragraphs(story), proposal["paragraphs"])],
                "note": parsed["reply"], "timing": model.timing}
    if isinstance(answer, dict) and answer.get("verdict") == "unchanged" and parsed.get("status") != "failed":
        return {"note": parsed["reply"], "timing": model.timing}
    return {"uncertain": True, "note": parsed["reply"], "timing": model.timing}


def apply_book_proposal(console, data):
    from interview_story_chat import story_matches

    work = validate_request(console, data)
    history = read(console.case / HISTORY, [])
    report = next((item for item in history if item["id"] == data.get("requestId")), None)
    story_id = data.get("storyId")
    proposal = next((p for p in report["proposals"] if p["storyId"] == story_id), None) if report else None
    story = next((s for s in work["draft"]["stories"] if s["id"] == story_id and s["include"]), None)
    if (not proposal or proposal.get("applied") or not story or not story_matches(work, story, proposal)
            or not checked_blocks(story, proposal["blocks"])):
        raise ValueError("提案後に本文が変わりました。最新版を点検し直してください。")
    change(console, {"baseHash": work["baseHash"], "version": work["version"], "action": "chief-book-chat",
                     "requestId": report["id"], "storyId": story_id, "approve": data.get("approve") is True})
    return book_history(console)


def apply_checked_proposal(console, work, data):
    from interview_story_chat import story_matches

    # Resolve the proposal again from disk. A browser cannot submit arbitrary source IDs.
    story_id = data["storyId"]
    history = read(console.case / HISTORY, [])
    report = next((item for item in history if item["id"] == data.get("requestId")), None)
    proposal = next((p for p in report["proposals"] if p["storyId"] == story_id), None) if report else None
    story = next((s for s in work["draft"]["stories"] if s["id"] == story_id and s["include"]), None)
    if not proposal or not story or proposal.get("applied") or not story_matches(work, story, proposal):
        raise ValueError("最新版の改稿案を確認してください。")
    apply_preserved_blocks(work, story, proposal["blocks"])
    work.setdefault("bookChatApplied", {})[f'{report["id"]}/{story_id}'] = fingerprint(story)
    if data.get("approve") is True:
        work.setdefault("chiefAccepted", {})[story_id] = fingerprint(story)
        return f'「{story["title"]}」に改稿案を反映し、担当者のOKを記録しました'
    return f'「{story["title"]}」にBOOK編集チャットの改稿案を反映しました'


def apply_preserved_blocks(work, story, proposal):
    blocks = checked_blocks(story, proposal)
    if blocks is None:
        raise ValueError("元発言の対応を確認できません。")
    old_body = story["body"]
    story["paragraphs"] = copy.deepcopy(blocks)
    story["body"] = "\n\n".join(b["body"] for b in blocks)
    work.setdefault("voiceComparison", {})[story["id"]] = {"before": old_body, "after": story["body"]}
