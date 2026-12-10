"""Loopback-only interview operations TEST console. Never uses production credentials."""
import argparse
import fcntl
import hashlib
from html import escape
import json
import os
import re
import secrets
import subprocess
import sys
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

from interview_test_worker import THEMES, write

HERE = Path(__file__).resolve().parent
MAX_AUDIO = 200 * 1024 * 1024
ALLOWED_SUFFIX = {".m4a", ".mp3", ".wav", ".flac", ".ogg", ".mp4"}


def read(path, default=None):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else default


class Console:
    def __init__(self, case, models):
        self.case = case
        self.models = models
        self.token = secrets.token_urlsafe(24)
        self.lock = threading.RLock()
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

    def state(self):
        return {
            "caseLabel": self.binding.get("label"),
            "bookTitle": self.binding.get("bookTitle"),
            "bookId": self.binding.get("bookId"),
            "batch": self.binding.get("batch"),
            "targetLabel": self.binding.get("targetLabel"),
            "registeredBatches": len(self.book_batches()),
            "sources": self.sources,
            "running": self.job,
            "error": self.error,
            "transcripts": [read(self.case / f"transcript-{n}.json")
                            for n in range(1, len(self.sources) + 1)
                            if (self.case / f"transcript-{n}.json").exists()],
            "speakers": read(self.case / "speaker-review.json", []),
            "review": read(self.case / "review.json"),
            "book": read(self.case / "test-book.json"),
            "themes": [row[1] for row in THEMES],
            "stage": read(self.case / "stage.json"),
            "pausing": (self.case / "pause-request").exists(),
            "options": read(self.case / "options.json", {}),
            "sourcesLocked": any(self.case.glob("transcript-*.json")),
            "hasProof": (self.case / "proof.pdf").is_file(),
        }

    def start(self, action, refs=None, notes=""):
        sources = self.sources
        if self.job or not sources:
            raise ValueError("録音を登録し、処理中の作業が終わってから実行してください")
        options = read(self.case / "options.json", {})
        if action == "generate":
            if (self.case / "first-draft.json").exists():
                raise ValueError("初回原稿を保存済みです。確認・修正画面を使ってください")
            if refs is not None and set(refs) != {"narrator", "interviewer"}:
                raise ValueError("基準音声を使う場合は本人と聞き手の両方を指定してください")
            for ref in (refs or {}).values():
                if type(ref["part"]) is not int or not 1 <= ref["part"] <= len(sources):
                    raise ValueError("基準区間の録音を確認してください")
                if not (0 <= ref["start"] < ref["end"] and
                        3 <= ref["end"] - ref["start"] <= 60):
                    raise ValueError("基準区間には同じ話者が一人で話す3〜60秒を指定してください")
                known = sources[ref["part"] - 1].get("duration")
                if known is not None and ref["end"] > known:
                    raise ValueError("基準区間が録音の長さを超えています")
            options = {"references": refs, "notes": notes.strip()[:2000]}
            write(self.case / "options.json", options)
        (self.case / "pause-request").unlink(missing_ok=True)
        self.job, self.error = action, None

        def run():
            started = time.monotonic()
            try:
                cmd = [sys.executable, str(HERE / "interview_test_worker.py"), action,
                       str(self.case), str(self.models)]
                if action == "draft" and refs:
                    cmd.append(json.dumps(refs))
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
        valid = set(row[1] for row in THEMES) | {"テーマ確認"}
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
        write(self.case / "review.json", {"revision": state["revision"] + 1, "stories": rows})

    def apply(self, data):
        state = read(self.case / "review.json")
        if self.job or not state or state["revision"] != data.get("revision"):
            raise ValueError("最新のレビュー版を選んでください")
        previous = read(self.case / "test-book.json")
        if previous and previous["revision"] == state["revision"]:
            self.publish_local_batch(previous)
            return
        if previous and previous.get("confirmed"):
            raise ValueError("完成確定済みのTEST作品です")
        selected = [r for r in state["stories"] if r["include"]]
        if not selected:
            raise ValueError("確認済みの語りを一つ以上収録してください")
        rank = {row[1]: index for index, row in enumerate(THEMES)}
        selected.sort(key=lambda row: rank[row["theme"]])
        (self.case / "proof.pdf").unlink(missing_ok=True)
        book = {"revision": state["revision"], "stories": selected, "confirmed": False}
        write(self.case / "test-book.json", book)
        self.publish_local_batch(book)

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
            spans = [{"part": span["part"], "from": span["start"], "to": span["end"]}
                     for span in story["spans"]]
            item = {key: story[key] for key in ("theme", "title", "body")}
            item.update(answer_id=identity, file=f"01-{identity}.m4a", spans=spans,
                        route="title", refs=[], preferred_question_id=None,
                        seconds=sum(span["to"] - span["from"] for span in spans)
                                + 0.3 * (len(spans) - 1))
            assemble_audio(item, batch_path, lambda part: self.case / sources[part - 1]["file"])
            entries.append(item)
        write(batch_path / "batch.json", batch_id)
        write(batch_path / "import-manifest-private.json", entries)

    def proof(self, data):
        book = read(self.case / "test-book.json")
        if not book or book["revision"] != data.get("revision"):
            raise ValueError("反映した版を確認してください")
        codes = {label: code for code, label, _ in THEMES}
        binding = self.binding
        edition = {
            "title": binding.get("bookTitle") or "わたしの物語（制作TEST）",
            "subjectName": binding.get("label") or "語り手",
            "mode": "draft", "includeWebBookQr": False, "paperLayout": {"version": "photo-first-v1"},
            "stories": [{"id": row["id"], "question": row["title"], "body": row["body"],
                         "themeCode": codes[row["theme"]], "themeLabel": row["theme"]}
                        for row in self.print_stories(book)],
        }
        source = self.case / "edition.json"
        pending = self.case / "pending-proof.pdf"
        write(source, edition)
        with (self.case / "proof.log").open("ab") as log:
            subprocess.run(["node", str(HERE.parents[1] / "render_book_pdf.mjs"), str(source), str(pending)],
                           stdout=log, stderr=log, timeout=200, check=True)
        pending.replace(self.case / "proof.pdf")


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
            if route and (match := re.fullmatch(r"audio/(\d+)", route)):
                n = int(match[1])
                if 1 <= n <= len(console.sources):
                    source = console.sources[n - 1]
                    return self.send_audio(console.case / source["file"], source["media"])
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
                                        for span in row["spans"])
                        body += (f'<article><small>{escape(row["theme"])}</small><h2>{escape(row["title"])}</h2>'
                                 f'<p style="white-space:pre-wrap">{escape(row["body"])}</p>{clips}</article>')
                page = ('<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width">'
                        '<style>body{background:#faf8f2;color:#25463a;font:17px/1.75 system-ui,sans-serif;margin:auto;padding:22px;max-width:750px}article{border-top:1px solid #c8d1c6;padding:22px 0}audio{max-width:100%}</style>'
                        '<a href="./">管理画面</a>' + body + '</html>')
                return self.reply(page.encode(), content_type="text/html; charset=utf-8")
            if route == "proof.pdf" and (console.case / "proof.pdf").exists():
                return self.reply((console.case / "proof.pdf").read_bytes(), content_type="application/pdf")
            return self.reply({"error": "ページがありません"}, 404)

        def do_POST(self):
            route = self.route()
            if route not in {"upload", "transcribe", "draft", "generate", "pause", "arrange", "review", "apply", "proof", "complete", "export"}:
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
                        if route in {"transcribe", "draft", "generate"}:
                            console.start(route, data.get("references"), data.get("notes", ""))
                        elif route == "pause":
                            if not console.job:
                                raise ValueError("停止できる処理がありません")
                            (console.case / "pause-request").touch()
                        elif route == "arrange":
                            console.arrange_sources(data)
                        elif route == "review":
                            console.save_review(data)
                        elif route == "apply":
                            console.apply(data)
                        elif route == "proof":
                            console.proof(data)
                        elif route == "export":
                            console.export(data)
                        elif route == "complete":
                            book = read(console.case / "test-book.json")
                            if not book or book["revision"] != data["revision"] or not (console.case / "proof.pdf").exists():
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
                    sources.append({"name": filename, "file": stored, "sha256": checksum, "duration": duration,
                                    "bytes": length, "media": media})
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
    args = parser.parse_args()
    serve(Console(args.case.resolve(), args.models.resolve()), args.port)
