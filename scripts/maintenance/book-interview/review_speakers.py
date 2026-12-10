"""Compare interview spans against two temporary reference speakers on a local CPU."""

import argparse
from contextlib import ExitStack
import json
import math
import os
from pathlib import Path
import time
import wave

RATE = 16_000
MIN_WINDOW = 1.5
WINDOW = 5
REVIEW_MARGIN = 0.03


def check_span(span):
    if not (0 <= span["start"] < span["end"] and math.isfinite(span["end"])):
        raise ValueError(f"Invalid audio range: {span}")


def overlaps(a, b):
    return a["part"] == b["part"] and min(a["end"], b["end"]) > max(a["start"], b["start"])


def midpoint(values, key):
    highest_other = max(row[key] for speaker, row in values if speaker == "interviewer")
    lowest_narrator = min(row[key] for speaker, row in values if speaker == "narrator")
    return (highest_other + lowest_narrator) / 2, lowest_narrator


def verdict(score, rules, needs_calibration):
    if needs_calibration:
        return "review", "review"
    similarity, low_narrator, margin = rules
    delta = score["narrator"] - similarity
    narrator_only = "review" if abs(delta) < REVIEW_MARGIN else (
        "narrator" if delta > 0 else "other"
    )
    delta = score["margin"] - margin
    floor = low_narrator - 0.12
    if score["narrator"] < floor - 0.05 or delta <= -REVIEW_MARGIN:
        paired = "other"
    elif score["narrator"] >= floor and delta >= REVIEW_MARGIN:
        paired = "narrator"
    else:
        paired = "review"
    return narrator_only, paired


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--pcm", type=Path, required=True, help="Directory with mono 16 kHz part-N.wav")
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True, help="Private review JSON")
    args = parser.parse_args()

    import numpy as np
    import sherpa_onnx as sherpa

    began = time.monotonic()
    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    refs = manifest["references"]
    cal = manifest.get("calibration", [])
    intervals = manifest["intervals"]
    for span in [*refs, *cal, *intervals]:
        check_span(span)
    roles = ("narrator", "interviewer")
    if any(span["speaker"] not in roles for span in [*refs, *cal]):
        raise ValueError("Unknown reference or calibration speaker")
    if len({span["id"] for span in intervals}) != len(intervals):
        raise ValueError("Review interval IDs must be unique")
    for role in roles:
        if sum(item["end"] - item["start"] for item in refs if item["speaker"] == role) < MIN_WINDOW:
            raise ValueError(f"Missing usable reference: {role}")
    if any(overlaps(ref, span) for ref in refs for span in [*cal, *intervals]):
        raise ValueError("References overlap with calibration or review spans")
    if any(overlaps(sample, span) for sample in cal for span in intervals):
        raise ValueError("Calibration overlaps with review spans")
    config = sherpa.SpeakerEmbeddingExtractorConfig(model=str(args.model), num_threads=1)
    extractor = sherpa.SpeakerEmbeddingExtractor(config)
    with ExitStack() as stack:
        parts = {i["part"] for i in [*refs, *cal, *intervals]}
        tracks = {
            n: stack.enter_context(wave.open(str(args.pcm / f"part-{n}.wav"), "rb"))
            for n in parts
        }
        for track in tracks.values():
            if (track.getframerate(), track.getnchannels(), track.getsampwidth()) != (RATE, 1, 2):
                raise ValueError("Audio must be 16 kHz, mono, signed PCM16")

        def embed(part, start, end):
            track = tracks[part]
            if round(end * RATE) > track.getnframes():
                raise ValueError(f"Range past end of recording {part}: {start}–{end}")
            track.setpos(round(start * RATE))
            frames = track.readframes(round(end * RATE) - round(start * RATE))
            samples = np.frombuffer(frames, dtype="<i2").astype(np.float32) / 32768
            stream = extractor.create_stream()
            stream.accept_waveform(RATE, samples)
            stream.input_finished()
            if not extractor.is_ready(stream):
                raise ValueError(f"Too little audio for embedding: recording {part}, {start}–{end}")
            result = np.asarray(extractor.compute(stream), dtype=float)
            norm = np.linalg.norm(result)
            if not np.isfinite(norm) or norm == 0:
                raise ValueError(f"Invalid embedding: recording {part}, {start}–{end}")
            return result / norm

        centroids = {}
        for role in roles:
            features = []
            for sample in refs:
                if sample["speaker"] != role:
                    continue
                edges = np.linspace(sample["start"], sample["end"],
                                    max(1, round((sample["end"] - sample["start"]) / 7)) + 1)
                features.extend(embed(sample["part"], a, b) for a, b in zip(edges, edges[1:]))
            average = np.mean(features, axis=0)
            centroids[role] = average / np.linalg.norm(average)

        def score(part, start, end):
            vector = embed(part, start, end)
            narrator, interviewer = (float(centroids[role] @ vector) for role in roles)
            return dict(narrator=narrator, interviewer=interviewer, margin=narrator - interviewer)

        usable_cal = {r["speaker"] for r in cal} == set(roles)
        rules = None
        if usable_cal:
            calibration = [(r["speaker"], score(r["part"], r["start"], r["end"])) for r in cal]
            similarity, lowest = midpoint(calibration, "narrator")
            margin, _ = midpoint(calibration, "margin")
            rules = similarity, lowest, margin

        results = []
        for span in intervals:
            part, start, end = span["part"], span["start"], span["end"]
            if end - start < MIN_WINDOW:
                results.append(dict(id=span["id"], assessment="review", reason="short", windows=[]))
                continue
            edges = np.linspace(start, end, max(1, round((end - start) / WINDOW)) + 1)
            windows = []
            for a, b in zip(edges, edges[1:]):
                affinity = score(part, a, b)
                one, paired = verdict(affinity, rules, not usable_cal)
                windows.append(dict(start=round(a, 3), end=round(b, 3), paired=paired,
                                    narrator_only=one, affinity={k: round(v, 4) for k, v in affinity.items()}))
            votes = {w["paired"] for w in windows}
            assessment = next(iter(votes)) if len(votes) == 1 else "review"
            results.append(dict(id=span["id"], assessment=assessment,
                                reason="mixed_windows" if len(votes) > 1 else None, windows=windows))

    with args.output.open("x", encoding="utf-8") as out:
        json.dump(dict(calibrated=usable_cal, elapsed_seconds=round(time.monotonic() - began, 2),
                       intervals=results), out, ensure_ascii=False, indent=2)
        out.write("\n")


if __name__ == "__main__":
    os.umask(0o077)
    main()
