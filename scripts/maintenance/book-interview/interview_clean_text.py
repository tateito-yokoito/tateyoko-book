"""A minimally edited transcript, saved independently of manuscript generation."""
import re

from interview_reference_terms import editor_text
from interview_transcript_gate import handoff, read
from interview_test_worker import write
from interview_story_context import question_runs

PUNCTUATION = re.compile(r"[。！？!?…」』）)]$")
COUNTS = re.compile(r"(?<![0-9０-９])[1-9１-９](?=回(?:ぐらい|くらい|ほど|は|も|、|。|$))")
NUMERALS = str.maketrans("123456789１２３４５６７８９", "一二三四五六七八九一二三四五六七八九")
SPEAKERS = {"narrator", "interviewer", "other"}


def ordered(rows):
    return sorted(rows, key=lambda row: (row["part"], row["start"], row["end"]))


def cleaned_rows(rows):
    """Keep every phrase and speaker. Normalize whitespace, simple counts and turn endings."""
    items = ordered(rows)
    result = []
    for index, row in enumerate(items):
        if row["speaker"] not in SPEAKERS:
            continue
        original = editor_text(row)
        cleaned = COUNTS.sub(lambda match: match[0].translate(NUMERALS), re.sub(r"[ \t　]+", " ", original).strip())
        following = items[index + 1] if index + 1 < len(items) else None
        end_of_turn = (not following or following["speaker"] != row["speaker"]
                       or following["part"] != row["part"] or following["start"] - row["end"] > 3)
        if cleaned and end_of_turn and not PUNCTUATION.search(cleaned) and cleaned[-1] not in "、,，":
            cleaned += "。"
        result.append({**{key: row[key] for key in ("id", "part", "start", "end", "speaker")},
                       "original": original, "clean": cleaned})
    return result


def snapshot_path(case, revision):
    if not isinstance(revision, str) or not re.fullmatch("[a-f0-9]{64}", revision):
        raise ValueError("文字起こしの版を確認してください。")
    return case / f"clean-transcript-{revision}.json"


def saved_clean_text(case, revision):
    return read(snapshot_path(case, revision))


def preview(case):
    snapshot = handoff(case)
    revision = snapshot["revision"]
    saved = saved_clean_text(case, revision)
    return {"revision": revision, "confirmed": bool(saved),
            "rows": saved["rows"] if saved else cleaned_rows(snapshot["rows"])}


def confirm(case, revision):
    path = snapshot_path(case, revision)
    snapshot = handoff(case, revision)
    if not path.exists():
        write(path, {"revision": revision, "rows": cleaned_rows(snapshot["rows"])})


def story_comparison(case, work, story):
    from interview_episode_ledger import audited_items

    draft = work["draft"]
    revision = draft.get("cleanTranscriptRevision")
    saved = saved_clean_text(case, revision) if revision else None
    # Legacy drafts have no historical clean-text edition. Use the draft's original
    # confirmed transcript when available, with the working coverage for later splits.
    options = read(case / "options.json", {})
    source_revision = draft.get("transcriptGateRevision") or options.get("transcriptGateRevision")
    current = read(case / "transcript-gate-confirmed.json", {})
    snapshot = current if current.get("revision") == source_revision else {}
    if source_revision and not snapshot:
        snapshot_path(case, source_revision)  # Validate the archived revision before opening it.
        snapshot = read(case / f"transcript-gate-confirmed-{source_revision}.json", {})
    coverage = draft.get("coverage", [])
    originals = {row["id"]: row for row in snapshot.get("rows", [])}
    source_rows = []
    for row in coverage:
        original = originals.get(row["id"])
        # The working rows may include a later split or correction.
        source_rows.append(original if original and all(
            original[key] == row[key] for key in ("part", "start", "end", "speaker", "text")
        ) and original.get("confirmedNames") == row.get("confirmedNames") else row)

    clean = {row["id"]: row for row in (saved["rows"] if saved else cleaned_rows(source_rows))}
    working = {row["id"]: row for row in cleaned_rows(source_rows)}
    dispositions = audited_items(work).get(story["id"], [])
    keys = set(story["sourceIds"])
    for item in dispositions:
        keys.update(item["sourceIds"])
    for question in question_runs(ordered(source_rows)):
        if question["id"] in story.get("questionIds", []):
            keys.update(question["sourceIds"])
    timeline = ordered(source_rows)
    # Include a brief interviewer interjection between two selected rows.
    for left, row, right in zip(timeline, timeline[1:], timeline[2:]):
        if (row["speaker"] == "interviewer" and left["id"] in keys and right["id"] in keys
                and left["part"] == row["part"] == right["part"]
                and right["start"] - left["end"] <= 3):
            keys.add(row["id"])
    selected = [row for row in timeline if row["id"] in keys]
    comparisons = []
    for row in selected:
        latest = working.get(row["id"])
        stored = clean.get(row["id"])
        if saved and latest and (not stored or any(latest[key] != stored[key]
                 for key in ("original", "part", "start", "end", "speaker"))):
            comparisons.append({**latest, "clean": None})
        elif stored:
            comparisons.append({**stored, "original": latest["original"] if latest else stored["original"]})
        else:
            comparisons.append({**{key: row[key] for key in ("id", "part", "start", "end", "speaker")},
                                "original": editor_text(row), "clean": None})

    destinations = {s["id"]: s["title"] for s in draft["stories"] if s["include"]}
    source_decisions = work.get("sourceDecisions", {})
    recorded = {key for item in dispositions for key in item["sourceIds"]}
    other = []
    unrecorded = keys - recorded
    for row in coverage:
        if row["id"] not in unrecorded or row["speaker"] != "narrator":
            continue
        reason = source_decisions.get(row["id"])
        if reason:
            other.append({"label": row["text"], "status": "omitted", "reason": reason,
                          "sourceIds": [row["id"]]})
        elif story["id"] not in row.get("storyIds", []):
            titles = [destinations[key] for key in row.get("storyIds", []) if key in destinations]
            other.append({"label": row["text"], "status": "pending",
                          "destinationTitle": "、".join(titles),
                          "reason": "収録先または移動・見送りの理由を確認できません。",
                          "sourceIds": [row["id"]]})
    review = read(case / "source-first-review.json", {})
    scoped = review.get("stories", {}).get(story["id"])
    if scoped and (scoped.get("baseBody", scoped["before"]) != story["body"] or review.get("revision") != source_revision):
        scoped = None
    return {"confirmed": bool(saved), "rows": comparisons, "body": story["body"],
            "paragraphs": story.get("paragraphs", []), "dispositions": dispositions + other,
            "sourceFirst": scoped}
