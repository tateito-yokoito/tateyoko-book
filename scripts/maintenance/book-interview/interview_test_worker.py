"""Offline TEST worker for the interview operations console."""
import hashlib
import json
import re
import subprocess
import sys
import time
from collections import defaultdict
from pathlib import Path

THEMES = [
    ("childhood", "幼い頃", "子供 小供 小さい 小学校 幼い 雪 畑 生まれ 実家 裏山"),
    ("student", "学生時代", "中学 高校 大学 学生 生徒 部活 合宿 先生 クラス"),
    ("work", "仕事・役割", "銀行 仕事 預金 支店 会社 運賃 給料 経営 赴任"),
    ("turning", "人生の転機と苦難", "辞め 退職 苦し 失敗 決断 葛藤 社長にな 引き継 閉鎖"),
    ("people", "人とのつながり", "恩人 出会 友達 仲間 同級生 お世話 親友"),
    ("family", "家族の記憶と想い", "家族 結婚 妻 母 父 兄 弟 姉 妹 子育て きょうだい"),
    ("future", "今とこれから", "孫 これから 今は 今の 願い 将来 伝え 生き"),
    ("favorites", "私の好きなこと", "趣味 ボウリング 楽しみ 好きな"),
]


def write(path, data):
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    temp.replace(path)


def decode(path, *, start=None, end=None):
    import imageio_ffmpeg
    import numpy as np

    window = [] if start is None else ["-ss", str(start)]
    duration = [] if end is None else ["-t", str(end - (start or 0))]
    result = subprocess.run(
        [imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-nostdin", *window, "-i", str(path),
         *duration, "-map", "0:a:0", "-ac", "1", "-ar", "16000", "-f", "s16le", "-"],
        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=600, check=True,
    )
    return np.frombuffer(result.stdout, dtype="<i2").astype(np.float32) / 32768


def get_duration(path):
    import imageio_ffmpeg
    result = subprocess.run(
        [imageio_ffmpeg.get_ffmpeg_exe(), "-hide_banner", "-nostdin", "-i", str(path)],
        stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True, timeout=12,
    )
    match = re.search(r"Duration: (\d+):(\d+):(\d+\.\d+)", result.stderr)
    if match and "Audio:" in result.stderr:
        hours, minutes, seconds = map(float, match.groups())
        return 3600 * hours + 60 * minutes + seconds
    return None


def stage(case, name, **details):
    write(case / "stage.json", {"name": name, **details})


class PauseRequested(Exception):
    pass


def check_pause(case):
    if (case / "pause-request").exists():
        stage(case, "paused")
        raise PauseRequested()


def transcript(case, models):
    import mlx_whisper

    batch = json.loads((case / "sources.json").read_text())
    options_path = case / "options.json"
    options = json.loads(options_path.read_text()) if options_path.exists() else {}
    for idx, source in enumerate(batch, 1):
        path = case / f"transcript-{idx}.json"
        if path.exists():
            continue
        started = time.monotonic()
        wave = decode(case / source["file"])
        rows = []
        chunk_samples = 240 * 16000
        for offset in range(0, len(wave), chunk_samples):
            check_pause(case)
            checkpoint = case / f"transcript-{idx}-at-{offset}.json"
            if checkpoint.exists():
                saved = json.loads(checkpoint.read_text())
                if saved["source"] != source["sha256"]:
                    raise ValueError("録音と処理済み区間の照合に失敗しました")
                chunk_rows = saved["segments"]
            else:
                lead = max(0, offset - 32000)
                tail = min(len(wave), offset + chunk_samples + 32000)
                stage(case, "transcribe", part=idx, count=len(batch),
                      processedSeconds=offset // 16000, duration=len(wave) // 16000)
                output = mlx_whisper.transcribe(
                    wave[lead:tail], path_or_hf_repo=str(models / "whisper"), language="ja",
                    condition_on_previous_text=False, verbose=None,
                    initial_prompt=options.get("notes", "")[:500] or None,
                )
                chunk_rows = []
                for row in output["segments"]:
                    begin, end = row["start"] + lead / 16000, row["end"] + lead / 16000
                    midpoint = (begin + end) / 2
                    if (offset / 16000 <= midpoint < min(len(wave), offset + chunk_samples) / 16000
                            and end > begin and row["text"].strip()):
                        chunk_rows.append({"part": idx, "start": round(begin, 2),
                                           "end": round(min(end, len(wave) / 16000), 2),
                                           "text": row["text"].strip()})
                write(checkpoint, {"source": source["sha256"], "segments": chunk_rows})
            rows.extend(chunk_rows)
        for pos, row in enumerate(rows, 1):
            row["id"] = f"{idx}:{pos}"
        write(path, {"source": source["sha256"], "duration": len(wave) / 16000,
                     "elapsed": round(time.monotonic() - started, 1), "segments": rows})


def group(case, models, references):
    import numpy as np
    import sherpa_onnx

    batch = json.loads((case / "sources.json").read_text())
    config = sherpa_onnx.SpeakerEmbeddingExtractorConfig(
        model=str(models / "speaker.onnx"), num_threads=2,
    )
    extractor = sherpa_onnx.SpeakerEmbeddingExtractor(config)

    def embedding(wave, start, end):
        data = wave[round(start * 16000):round(end * 16000)]
        if len(data) < 24000:
            return None
        stream = extractor.create_stream()
        stream.accept_waveform(16000, data)
        stream.input_finished()
        if not extractor.is_ready(stream):
            return None
        vector = np.asarray(extractor.compute(stream), dtype=np.float32)
        norm = np.linalg.norm(vector)
        return vector / norm if norm else None

    stage(case, "speaker")
    vectors = {}
    for name, ref in (references or {}).items():
        wave = decode(case / batch[ref["part"] - 1]["file"], start=ref["start"], end=ref["end"])
        vector = embedding(wave, 0, len(wave) / 16000)
        if vector is not None:
            vectors[name] = vector
    if references and set(vectors) != {"narrator", "interviewer"}:
        raise ValueError("本人と聞き手の基準音声が必要です")

    rows, stories = [], []
    for part, source in enumerate(batch, 1):
        check_pause(case)
        data = json.loads((case / f"transcript-{part}.json").read_text())
        wave = decode(case / source["file"], end=data["duration"])
        if data["source"] != source["sha256"]:
            raise ValueError("録音と文字起こしの照合に失敗しました")
        for row in data["segments"]:
            marks = []
            begin, end = row["start"], row["end"]
            for offset in (np.linspace(begin, max(begin, end - 3), 3) if vectors else []):
                vector = embedding(wave, offset, min(offset + 3, end))
                if vector is None:
                    continue
                scores = {role: float(vector @ anchor) for role, anchor in vectors.items()}
                role = max(scores, key=scores.get)
                if scores[role] >= .36 and abs(scores["narrator"] - scores["interviewer"]) >= .14:
                    marks.append(role)
            row["speaker"] = marks[0] if len(marks) == 3 and len(set(marks)) == 1 else "review"
            rows.append(row)

    # An extractive baseline leaves source wording intact for the first review.
    # Contiguous passages retain context. The operator can regroup and edit them.
    stage(case, "extract")
    collections = []
    for row in rows:
        if row["speaker"] != "narrator":
            continue
        if collections and collections[-1][-1]["part"] == row["part"] and (
            row["start"] - collections[-1][-1]["end"] < 9
            and row["end"] - collections[-1][0]["start"] < 140
        ):
            collections[-1].append(row)
        else:
            collections.append([row])
    stage(case, "edit")
    for i, passage in enumerate(collections, 1):
        body = "".join(r["text"] for r in passage)
        theme = max(THEMES, key=lambda t: sum(body.count(word) for word in t[2].split()))
        if not any(word in body for word in theme[2].split()):
            theme = ("unassigned", "テーマ確認", "")
        title = re.split(r"[。！？\n]", body, maxsplit=1)[0][:32]
        stories.append({"id": str(i), "theme": theme[1], "title": title,
                        "body": body, "include": theme[0] != "unassigned",
                        "spans": [{key: row[key] for key in ("part", "start", "end")} for row in passage]})
    stage(case, "coverage")
    write(case / "speaker-review.json", rows)
    write(case / "first-draft.json", stories)
    write(case / "review.json", {"revision": 0, "stories": stories})
    stage(case, "review", referencesUsed=bool(references))


def main():
    action, directory, model_dir, *rest = sys.argv[1:]
    case, models = Path(directory), Path(model_dir)
    if action == "transcribe":
        transcript(case, models)
    elif action == "draft":
        group(case, models, json.loads(rest[0]) if rest else None)
    elif action == "generate":
        options = json.loads((case / "options.json").read_text())
        transcript(case, models)
        group(case, models, options.get("references"))
    else:
        raise ValueError("Unknown TEST worker action")


if __name__ == "__main__":
    try:
        main()
    except PauseRequested:
        pass
