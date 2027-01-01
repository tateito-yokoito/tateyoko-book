"""Offline TEST worker for the interview operations console."""
import hashlib
import json
import math
import re
import subprocess
import sys
import time
from collections import defaultdict
from pathlib import Path
from functools import lru_cache

import interview_generation_timing as timing

THEMES = [
    ("childhood", "幼い頃", "子供 小供 小さい 小学校 幼い 雪 畑 生まれ 実家 裏山"),
    ("student", "学生時代", "中学 高校 大学 学生 生徒 部活 合宿 先生 クラス"),
    ("work", "仕事・役割", "銀行 仕事 預金 支店 会社 運賃 給料 経営 赴任"),
    ("turning", "人生の苦難と転機", "辞め 退職 苦し 失敗 決断 葛藤 社長にな 引き継 閉鎖"),
    ("people", "人とのつながり", "恩人 出会 友達 仲間 同級生 お世話 親友"),
    ("family", "家族の記憶と想い", "家族 結婚 妻 母 父 兄 弟 姉 妹 子育て きょうだい"),
    ("future", "今とこれから", "孫 これから 今は 今の 願い 将来 伝え 生き"),
    ("favorites", "私の好きなこと", "趣味 ボウリング 楽しみ 好きな"),
]


@lru_cache(maxsize=1)
def book_theme_catalog():
    catalog_path = Path(__file__).resolve().parents[3] / "supabase/functions/_shared/book-curriculum-20261214.json"
    return json.loads(catalog_path.read_text(encoding="utf-8"))


def current_book_theme(label):
    return next((theme["label"] for theme in book_theme_catalog()["themes"]
                 if label in theme.get("previousLabels", [])), label)


def interview_themes(case):
    metadata = case / "case.json"
    if not metadata.exists() or json.loads(metadata.read_text()).get("curriculumVersion") != "koebook_20261214":
        return THEMES
    catalog = book_theme_catalog()
    keywords = {theme: words for theme, _, words in THEMES}
    keyword_groups = {
        "childhood": ("childhood",), "youth": ("student",), "work": ("work",),
        "turning_points": ("turning", "people"), "family": ("family",), "now_future": ("future",),
    }
    themes = [("ty_20261214_" + theme["id"], theme["label"], " ".join(keywords[key] for key in keyword_groups[theme["id"]]))
              for theme in catalog["themes"] if theme["order"] > 0]
    return themes + [("ty_20261214_likes_appendix", catalog["themes"][0]["appendixLabel"], keywords["favorites"])]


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
    if timing.current and timing.current.case == case:
        timing.current.enter(name)
    write(case / "stage.json", {"name": name, **details})


class PauseRequested(Exception):
    pass


def check_pause(case):
    if (case / "pause-request").exists():
        stage(case, "paused")
        raise PauseRequested()


def transcript(case, models):
    from voice_memo_alignment import compare, stitch

    batch = json.loads((case / "sources.json").read_text())
    for idx, source in enumerate(batch, 1):
        path = case / f"transcript-{idx}.json"
        if path.exists():
            data = json.loads(path.read_text())
            if data.get("source") != source["sha256"]:
                raise ValueError("登録音源と文字起こしが一致しません")
            if "iphoneVersion" not in data:
                compare(case, source, data)
                write(path, data)
            continue
        started = time.monotonic()
        import mlx_whisper
        import mlx.core as mx
        mx.set_cache_limit(32*1024*1024)
        samples = round(source["duration"] * 16000)
        rows = []
        chunk_samples = 240 * 16000
        for offset in range(0, samples, chunk_samples):
            check_pause(case)
            checkpoint = case / f"transcript-{idx}-at-{offset}.json"
            if checkpoint.exists():
                saved = json.loads(checkpoint.read_text())
                if saved["source"] != source["sha256"]:
                    raise ValueError("録音と処理済み区間の照合に失敗しました")
                chunk_rows = saved["segments"]
            else:
                lead = max(0, offset - 32000)
                tail = min(samples, offset + chunk_samples + 32000)
                stage(case, "transcribe", part=idx, count=len(batch),
                      processedSeconds=offset // 16000, duration=samples // 16000)
                output = mlx_whisper.transcribe(
                    decode(case / source["file"], start=lead/16000, end=tail/16000), path_or_hf_repo=str(models / "whisper"), language="ja",
                    condition_on_previous_text=False, verbose=None,
                )
                chunk_rows = []
                for row in output["segments"]:
                    begin, end = row["start"] + lead / 16000, row["end"] + lead / 16000
                    midpoint = (begin + end) / 2
                    if (offset / 16000 <= midpoint < min(samples, offset + chunk_samples) / 16000
                            and end > begin and row["text"].strip()):
                        chunk_rows.append({"part": idx, "start": round(begin, 2),
                                           "end": round(min(end, samples / 16000), 2),
                                           "text": row["text"].strip()})
                write(checkpoint, {"source": source["sha256"], "segments": chunk_rows})
            rows.extend(chunk_rows)
        rows = stitch(rows)
        for pos, row in enumerate(rows, 1):
            row["id"] = f"{idx}:{pos}"
        write(path, compare(case, source, {"source": source["sha256"], "duration": samples / 16000,
                     "elapsed": round(time.monotonic() - started, 1), "segments": rows}))


def speaker_measurements(models, *, minimum_seconds=1.5):
    import numpy as np
    import sherpa_onnx

    extractor = sherpa_onnx.SpeakerEmbeddingExtractor(sherpa_onnx.SpeakerEmbeddingExtractorConfig(
        model=str(models / "speaker.onnx"), num_threads=2,
    ))

    def embedding(wave, start, end):
        data = wave[round(start * 16000):round(end * 16000)]
        if len(data) < round(minimum_seconds * 16000):
            return None
        stream = extractor.create_stream()
        stream.accept_waveform(16000, data)
        stream.input_finished()
        if not extractor.is_ready(stream):
            return None
        vector = np.asarray(extractor.compute(stream), dtype=np.float32)
        norm = np.linalg.norm(vector)
        return vector / norm if norm else None

    def windows(wave, start, end, width):
        edges = np.linspace(start, end, max(1, round((end - start) / width)) + 1)
        return [vec for a, b in zip(edges, edges[1:]) if (vec := embedding(wave, a, b)) is not None]

    def centroid(vectors):
        mean = np.mean(vectors, axis=0)
        return mean / np.linalg.norm(mean)

    return embedding, windows, centroid


def reference_ranges(references):
    return {role: clips if isinstance(clips, list) else [clips]
            for role, clips in (references or {}).items()}


def reference_anchors(case, batch, references, windows, centroid, require_consensus=False):
    anchors = {}
    for role, clips in reference_ranges(references).items():
        vectors = []
        for clip in clips:
            wave = decode(case / batch[clip["part"] - 1]["file"], start=clip["start"], end=clip["end"])
            vectors.extend(windows(wave, 0, len(wave) / 16000, 4))
        if not vectors:
            raise ValueError("基準区間で声の特徴を確認できません。声が明瞭な区間を試聴して選び直してください")
        if require_consensus and (len(vectors) != len(clips) or len(vectors) < 2 or any(
                float(vector @ other) < .55 for i, vector in enumerate(vectors) for other in vectors[i + 1:])):
            raise ValueError("同じ役割の候補で声の特徴が揃いませんでした。本人と聞き手の声を確認してください。")
        if len(vectors) == 1:
            anchors[role] = vectors[0]
            continue
        # Keep the main voice shared by the clips. A short backchannel can produce an outlying window.
        seed = max(vectors, key=lambda vector: sum(max(0, float(vector @ other) - .48) for other in vectors))
        coherent = [vector for vector in vectors if float(seed @ vector) >= .53]
        if len(clips) > 1 and len(coherent) < 2:
            raise ValueError("同じ役割に指定した区間の声が揃っていません。試聴して区間を選び直してください")
        anchors[role] = centroid(coherent)
    return anchors


def suggest_references(case, models, options):
    import numpy as np

    embedding, windows, centroid = speaker_measurements(models)
    batch = json.loads((case / "sources.json").read_text())
    candidates = []
    references = reference_ranges(options.get("references"))
    anchors = reference_anchors(case, batch, references, windows, centroid)
    selected = [ref for clips in references.values() for ref in clips]
    omitted = selected + options.get("omit", [])
    for part, source in enumerate(batch, 1):
        check_pause(case)
        stage(case, "reference", part=part, count=len(batch))
        wave = decode(case / source["file"], end=360)
        checkpoint = case / f"transcript-{part}.json"
        segments = []
        if checkpoint.is_file():
            cached = json.loads(checkpoint.read_text())
            if cached.get("source") == source["sha256"]:
                segments = cached["segments"]
        for start in range(0, len(wave) // 16000 - 4, 5):
            check_pause(case)
            end = start + 5
            sample = wave[start * 16000:end * 16000]
            active = float(np.mean(np.sqrt(np.mean(sample.reshape(-1, 1600)**2, axis=1)) > .004))
            if segments:
                spoken = sum(max(0, min(end, row["end"]) - max(start, row["start"]))
                             for row in segments if row["start"] < end and row["end"] > start)
                active = min(active, spoken / 5)
            if active < .48 or any(ref["part"] == part and ref["start"] < end and ref["end"] > start
                                   for ref in omitted):
                continue
            first, last = embedding(wave, start, start + 2.5), embedding(wave, start + 2.5, end)
            if first is None or last is None:
                continue
            agreement = float(first @ last)
            if agreement >= .58:
                candidates.append((agreement + .35 * active, {"part": part, "start": start, "end": end},
                                   centroid([first, last])))
    choices = suggested_groups(candidates, anchors)
    write(case / "reference-candidates.json", {
        "sources": [source["sha256"] for source in batch],
        "references": references,
        "groups": choices,
    })
    stage(case, "confirm-reference")


def suggested_groups(candidates, anchors):
    ranked = sorted(candidates, key=lambda row: row[0], reverse=True)
    groups = []
    for role, center in anchors.items():
        groups.append((role, center, [row for row in ranked if float(row[2] @ center) >= .68]))
    while len(groups) < 2:
        distant = [row for row in ranked if all(float(row[2] @ center) < .67 for _, center, _ in groups)]
        if not distant:
            break
        seed = max(distant, key=lambda row: (sum(float(row[2] @ other[2]) >= .68 for other in distant), row[0]))
        groups.append((None, seed[2], [row for row in distant if float(row[2] @ seed[2]) >= .68]))
    result = []
    used = set()
    for role, _, items in groups:
        clips = []
        for _, ref, _ in items:
            key = (ref["part"], ref["start"], ref["end"])
            if key in used:
                continue
            used.add(key)
            clips.append(ref)
            if len(clips) == 4:
                break
        if clips:
            result.append({"role": role, "clips": clips})
    return result


def speaker_rows(case, models, batch, options, ask):
    from interview_test_editor import verified_transcript

    stage(case, "speaker")
    embedding, windows, centroid = speaker_measurements(models)
    references = options.get("references")
    anchors = reference_anchors(case, batch, references, windows, centroid)
    if len(anchors) == 2 and float(anchors["narrator"] @ anchors["interviewer"]) > .85:
        raise ValueError("基準音声の声が近すぎます。本人と聞き手の単独発話を確認してください")

    rows, measurements = [], []
    for part, source in enumerate(batch, 1):
        check_pause(case)
        stage(case, "speaker", part=part, count=len(batch))
        data = verified_transcript(case, part, source)
        wave, origin, limit = None, 0, 0
        for index, row in enumerate(data["segments"]):
            if index % 40 == 0:
                check_pause(case)
                if options.get("gateProgress"):
                    stage(case, "speaker", part=part, count=len(batch), processed=index, total=len(data["segments"]))
            if wave is None or row["end"] > limit or row["start"] < origin:
                origin = int(row["start"])
                limit = min(data["duration"], max(origin + 240, row["end"]))
                wave = decode(case / source["file"], start=origin, end=limit)
            start, end = row["start"] - origin, row["end"] - origin
            vectors = windows(wave, start, end, 3)
            if vectors and len(vectors) == 1 and row["end"] - row["start"] >= 3.5:
                # Compare both ends to catch a speaker change inside a transcription segment.
                first = embedding(wave, start, min(start + 2, end))
                last = embedding(wave, max(start, end - 2), end)
                if first is not None and last is not None:
                    vectors = [first, last]
            rows.append(row)
            measurements.append(vectors)

    if not references:
        from interview_test_editor import automatic_speaker_anchors
        anchors = automatic_speaker_anchors(ask, rows, measurements, centroid)
    method = "paired" if references else "automatic"
    def vote(vector, minimum, margin):
        if len(anchors) != 2:
            return None
        scores = {role: float(vector @ anchor) for role, anchor in anchors.items()}
        best = max(scores, key=scores.get)
        return best if scores[best] >= minimum and abs(scores["narrator"] - scores["interviewer"]) >= margin else None

    for row, vectors in zip(rows, measurements):
        verdicts = [vote(vector, .42, .15) for vector in vectors]
        consistent = not row.get("boundaryReview") and verdicts and None not in verdicts and len(set(verdicts)) == 1
        row["speaker"] = verdicts[0] if consistent else "review"
        row["speakerBasis"] = method if consistent else "unresolved"
    if options.get("gateProgress"):
        stage(case, "speaker-recheck")
        wave, part, origin, limit = None, None, 0, 0
        for row, vectors in zip(rows, measurements):
            if row["speaker"] != "review" or row.get("boundaryReview") or not vectors:
                continue
            start, end = row["start"], row["end"]
            if not 2 <= end - start <= 6:
                continue
            check_pause(case)
            if row["part"] != part or end > limit or start < origin:
                part, origin = row["part"], int(start)
                source = batch[part - 1]
                limit = min(source["duration"], max(origin + 240, end))
                wave = decode(case / source["file"], start=origin, end=limit)
            start, end = start - origin, end - origin
            # Require agreement across the original and two shifted windows, all inside the utterance.
            width = max(1.5, (end - start) * .75)
            shifted = [embedding(wave, start, start + width), embedding(wave, end - width, end)]
            if any(vector is None for vector in shifted):
                continue
            checked = [vote(vector, .54, .20) for vector in shifted]
            original = [vote(vector, .30, .07) for vector in vectors]
            if checked[0] and len(set([*checked, *original])) == 1:
                row["speaker"] = checked[0]
                row["speakerBasis"] = "rechecked"
    return rows, method


def recheck_continuous_speech(case, models, batch, references, rows, inputs):
    """Use nearby audio only when the short segment itself also matches the voice."""
    roles = inputs.get("roles", {})
    edits = inputs.get("lineEdits", {})
    candidates = []
    for left, row, right in zip(rows, rows[1:], rows[2:]):
        role = roles.get(left["id"], left["speaker"])
        if (row["speaker"] == "review" and row["id"] not in roles and .75 <= row["end"] - row["start"] < 2
                and role in ("narrator", "interviewer") and roles.get(right["id"], right["speaker"]) == role
                and left["part"] == row["part"] == right["part"]
                and 0 <= row["start"] - left["end"] <= .12 and 0 <= right["start"] - row["end"] <= .12
                and left["end"] - left["start"] >= .4 and right["end"] - right["start"] >= .4
                and not any(edits.get(r["id"], {}).get("kind") in {"omit", "backchannel"}
                            or r.get("boundaryReview") for r in (left, row, right))):
            candidates.append((row, role))
    if not candidates:
        return
    embedding, windows, centroid = speaker_measurements(models, minimum_seconds=.75)
    anchors = reference_anchors(case, batch, references, windows, centroid)
    for row, role in candidates:
        check_pause(case)
        pad = .3
        start, end = row["start"] - pad, row["end"] + pad
        wave = decode(case / batch[row["part"] - 1]["file"], start=start, end=end)
        duration = end - start
        short = row["end"] - row["start"] < 1.5
        isolated_minimum, context_minimum, margin = (.50, .50, .25) if short else (.30, .46, .20)
        checks = [(pad, duration - pad, isolated_minimum), (0, duration - pad, context_minimum),
                  (pad, duration, context_minimum)]
        other = "interviewer" if role == "narrator" else "narrator"
        for first, last, minimum in checks:
            vector = embedding(wave, first, last)
            if (vector is None or float(vector @ anchors[role]) < minimum
                    or float(vector @ (anchors[role] - anchors[other])) < margin):
                break
        else:
            row["speaker"] = role
            row["speakerBasis"] = "continuity"


def review_remaining_speakers(case, models, batch, references, rows, inputs):
    """Check the target audio against the reference and adjacent confirmed speech."""
    roles = inputs.get("roles", {})
    edits = inputs.get("lineEdits", {})
    pending = [i for i, row in enumerate(rows) if row["speaker"] == "review" and row["id"] not in roles
               and edits.get(row["id"], {}).get("kind") not in {"omit", "backchannel"}]
    if not pending:
        return
    embedding, windows, centroid = speaker_measurements(models, minimum_seconds=.60)
    anchors = reference_anchors(case, batch, references, windows, centroid)
    wave, part, origin, limit = None, None, 0, 0
    accepted = []
    for index in pending:
        check_pause(case)
        row = rows[index]
        start, end = row["start"], row["end"]
        if row.get("boundaryReview"):
            row["speakerReviewReason"] = "boundary"
            continue
        if end - start < .60:
            row["speakerReviewReason"] = "short"
            continue
        neighbors = []
        for side in (-1, 1):
            if not 0 <= index + side < len(rows):
                continue
            neighbor = rows[index + side]
            role = roles.get(neighbor["id"], neighbor["speaker"])
            gap = start - neighbor["end"] if side < 0 else neighbor["start"] - end
            if (neighbor["part"] == row["part"] and 0 <= gap <= .65 and role in anchors
                    and neighbor["end"] - neighbor["start"] >= 1
                    and not neighbor.get("boundaryReview")
                    and edits.get(neighbor["id"], {}).get("kind") not in {"omit", "backchannel"}):
                neighbors.append((side, neighbor, role))
        if len({role for _, _, role in neighbors}) > 1:
            row["speakerReviewReason"] = "boundary"
            continue
        if not neighbors:
            row["speakerReviewReason"] = "context"
            continue
        if row["part"] != part or end + 4 > limit or start - 4 < origin:
            part, origin = row["part"], max(0, int(start) - 4)
            source = batch[part - 1]
            limit = min(source["duration"], max(origin + 90, end + 4))
            wave = decode(case / source["file"], start=origin, end=limit)
        duration = end - start
        # Inspect different parts of longer utterances so a single clear voice cannot mask a turn.
        width = min(3, max(.60, duration * .7))
        steps = max(2, math.ceil((duration - width) / (width * .75)))
        starts = sorted({start + (duration - width) * step / steps for step in range(steps + 1)})
        target = [embedding(wave, point - origin, point + width - origin) for point in starts]
        if any(vector is None for vector in target):
            row["speakerReviewReason"] = "short"
            continue
        role = neighbors[0][2]
        other = "narrator" if role == "interviewer" else "interviewer"
        if any(float(vector @ anchors[other]) >= .44
               and float(vector @ (anchors[other] - anchors[role])) >= .16 for vector in target):
            row["speakerReviewReason"] = "boundary"
            continue
        nearby = []
        for side, neighbor, _ in neighbors:
            left, right = neighbor["start"], neighbor["end"]
            a, b = (max(left, right - 3), right) if side < 0 else (left, min(right, left + 3))
            vector = embedding(wave, a - origin, b - origin)
            if vector is not None and float(vector @ anchors[role]) >= .44 and float(vector @ (anchors[role] - anchors[other])) >= .16:
                nearby.append(vector)
        if not nearby:
            row["speakerReviewReason"] = "context"
            continue
        minimum, margin, local = (.46, .22, .58) if len(nearby) == 2 else (.51, .25, .61)
        reference = anchors[role] - anchors[other]
        evidence = [(float(vector @ anchors[role]), float(vector @ reference),
                     max(float(vector @ near) for near in nearby)) for vector in target]
        matched = all(a >= minimum and b >= margin and c >= local for a, b, c in evidence)
        if not matched and duration >= 2:
            # A single weak window can be caused by a pause or a quiet syllable. Only accept it
            # when the wider audio and nearby confirmed speech independently support the role.
            center = centroid(target)
            mean_minimum, mean_margin = (.42, .20) if len(nearby) == 2 else (.49, .24)
            matched = (float(center @ anchors[role]) >= mean_minimum and float(center @ reference) >= mean_margin
                       and all(a >= .27 and b >= .10 for a, b, _ in evidence)
                       and sum(c >= local for _, _, c in evidence) > len(evidence) / 2)
        if matched:
            accepted.append((row, role))
        else:
            row["speakerReviewReason"] = "voice"
    for row, role in accepted:
        row["speaker"] = role
        row["speakerBasis"] = "context-review"


def group(case, models, options):
    from interview_test_editor import load_editor, manuscript, record
    from interview_review_questions import make_proposal, reviewed_terms
    from interview_reference_terms import attach_confirmed_names, contextual_corrections
    from pathlib import Path

    batch = json.loads((case / "sources.json").read_text())
    rules = Path(__file__).with_name("editing-standard.md").read_bytes()
    if options.get("transcriptGateRevision"):
        from interview_transcript_gate import handoff

        snapshot = handoff(case, options["transcriptGateRevision"])
        rows, method = snapshot["rows"], snapshot["voice"]["method"]
        if options.get("cleanTranscriptRevision"):
            from interview_clean_text import saved_clean_text

            clean_version = options["cleanTranscriptRevision"]
            clean = saved_clean_text(case, clean_version)
            if not clean or clean_version != snapshot["revision"]:
                raise ValueError("確定済みの整文版を読み直してください。")
            cleaned = {row["id"]: row["clean"] for row in clean["rows"]}
            rows = [{**row, **({"cleanedText": cleaned[row["id"]]} if row["id"] in cleaned else {})}
                    for row in rows]
        stage(case, "transcript-confirmed", revision=snapshot["revision"])
        ask = load_editor(models)
    else:
        allowed = {key: options.get(key) for key in ("references",)}
        rules = Path(__file__).with_name("editing-standard.md").read_bytes()
        method_version = b"paired-speaker-windows-v2" if allowed["references"] else b"paired-speaker-windows-v1"
        method_version += b"".join(hashlib.sha256((case / f"transcript-{i+1}.json").read_bytes()).digest() for i in range(len(batch)))
        speaker_key = hashlib.sha256(json.dumps([batch, allowed], sort_keys=True).encode() + method_version).hexdigest()
        stage(case, "speaker")
        ask = None if allowed["references"] else load_editor(models)
        rows, method = record(case, "speaker.json", speaker_key, lambda: speaker_rows(case, models, batch, options, ask))
        if ask is None:
            ask = load_editor(models)
        overrides = options.get("corrections") or {}
        for row in rows:
            if row["id"] not in overrides:
                continue
            decision = overrides[row["id"]]
            row["speaker"] = {"include": "narrator", "mixed": "review"}.get(decision, decision)
            row["speakerBasis"] = "operator"
            row["keep"] = decision == "include"
        reviewed_terms(rows, options.get("terms", {}))
        decisions = options.get("preflightNames", {})
        attach_confirmed_names(rows, decisions)
        deferred = {(clip["id"], entry["term"]) for entry in decisions.values()
                    if entry["status"] == "deferred" for clip in entry["clips"]}
        subject = json.loads((case / "case.json").read_text()).get("label") if (case / "case.json").exists() else None
        for row in rows:
            corrections = {term: value for term, value in contextual_corrections(row, subject).items()
                           if (row["id"], term) not in deferred}
            if corrections:
                row["confirmedNames"] = {**corrections, **row.get("confirmedNames", {})}
    stories, coverage = manuscript(case, rows, ask, options.get("background", ""),
                                   hashlib.sha256(rules + Path(__file__).with_name("interview_test_editor.py").read_bytes()
                                                  + ask.model_name.encode()).hexdigest())
    check_pause(case)
    prior_path = case / "review.json"
    prior = json.loads(prior_path.read_text()) if prior_path.exists() else None
    if prior:
        target = case / f"review-before-regeneration-{prior['revision']}.json"
        if not target.exists():
            write(target, prior)
    draft = {"revision": prior["revision"] + 1 if prior else 0, "stories": stories, "coverage": coverage,
             "editorial": True, "speakerMethod": method, "standard": "1.0", "model": ask.model_name}
    for key in ("transcriptGateRevision", "cleanTranscriptRevision"):
        if options.get(key):
            draft[key] = options[key]
    first = case / "first-editorial-draft.json"
    if not first.exists():
        write(first, draft)
    write(case / "speaker-review.json", rows)
    proposal_path = case / "proposed-review.json"
    if prior and (prior.get("editorial") or prior.get("manualBase")):
        write(proposal_path, make_proposal(prior, draft))
    else:
        write(prior_path, draft)
        proposal_path.unlink(missing_ok=True)
    stage(case, "review", referencesUsed=bool(options.get("references")))


def main():
    action, directory, model_dir, *rest = sys.argv[1:]
    case, models = Path(directory), Path(model_dir)
    if action in {"transcribe", "prepare-terms"}:
        transcript(case, models)
        if action == "prepare-terms":
            stage(case, "terms-ready")
    elif action == "gate-scan":
        from interview_transcript_gate import run_scan

        run_scan(case, models)
    elif action == "suggest":
        options = json.loads((case / "reference-options.json").read_text())
        suggest_references(case, models, options)
    elif action == "generate":
        options = json.loads((case / "options.json").read_text())
        generation = timing.GenerationTiming(case)
        timing.current = generation
        try:
            generation.enter("transcribe")
            sources = json.loads((case / "sources.json").read_text())
            generation.reused = all(
                checkpoint.is_file() and json.loads(checkpoint.read_text()).get("source") == source["sha256"]
                for part, source in enumerate(sources, 1)
                for checkpoint in (case / f"transcript-{part}.json",)
            )
            transcript(case, models)
            group(case, models, options)
        except PauseRequested:
            generation.finish("paused")
            raise
        except Exception:
            generation.finish("failed")
            raise
        else:
            generation.finish("complete")
        finally:
            timing.current = None
    else:
        raise ValueError("Unknown TEST worker action")


if __name__ == "__main__":
    # Helpers call check_pause through the importable worker module. Keep the
    # same exception type when this file is launched as the entry point.
    sys.modules["interview_test_worker"] = sys.modules[__name__]
    try:
        main()
    except PauseRequested:
        pass
