"""TEST-only transcript handoff. Source transcripts remain unchanged."""
import hashlib
import json
import re
from collections import Counter, defaultdict
from difflib import SequenceMatcher
from pathlib import Path

from interview_reference_terms import contextual_corrections, reference_term_candidates, replace_names
from interview_test_worker import (
    recheck_continuous_speech, reference_anchors, reference_ranges, review_remaining_speakers, speaker_measurements,
    speaker_rows, stage, suggest_references, transcript, write,
)
from voice_memo_alignment import normalize

INPUT = "transcript-gate-input.json"
REPORT = "transcript-gate-report.json"
ROWS = "transcript-gate-rows.json"
CONFIRMED = "transcript-gate-confirmed.json"
ROLE_LABELS = {"narrator": "本人", "interviewer": "聞き手", "other": "同席者", "excluded": "原稿から保留"}
ROLES = {"narrator", "interviewer"}
SELF = re.compile(r"家内|うちの会社|自分が|私が|私の父|僕が")
QUESTION = re.compile(r"おっしゃ|いらっしゃ|らっしゃ|奥様|お聞き|教えていただ|伺っても")


def read(path, default=None):
    return json.loads(path.read_text()) if path.is_file() else default


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def load_inputs(case):
    return read(case / INPUT, {})


def sources_and_transcripts(case):
    sources = read(case / "sources.json", [])
    transcripts = [read(case / f"transcript-{i}.json") for i in range(1, len(sources) + 1)]
    return sources, [t for s, t in zip(sources, transcripts) if t and s["sha256"] == t.get("source")]


def revision(case, include_answers=False):
    sources, transcripts = sources_and_transcripts(case)
    inputs = load_inputs(case)
    names = read(case / "preflight-names.json", {})
    excluded = {"answers", "roles", "lineEdits", "editHistory"} if not include_answers else {"editHistory"}
    state_inputs = {k: v for k, v in inputs.items() if k not in excluded}
    if include_answers and inputs.get("editHistory"):
        state_inputs["editSerial"] = inputs["editHistory"]["serial"]
    return digest({"inputs": state_inputs,
                   "source": sources, "transcripts": [digest(t) for t in transcripts],
                   "names": names, "identity": identity(case)})


def edit_status(inputs):
    history = inputs.get("editHistory", {})
    return {"serial": history.get("serial", 0), "canUndo": bool(history.get("past")),
            "canRedo": bool(history.get("future")), "affected": history.get("affected")}


def apply_edit(inputs, field, key, after, segment):
    previous = inputs.get(field, {}).get(key)
    if previous == after:
        return
    inputs.setdefault(field, {})[key] = after
    record_edit(inputs, {"field": field, "key": key, "before": previous, "after": after, "segment": segment})


def apply_group_edit(inputs, field, assignments):
    values = inputs.setdefault(field, {})
    changes = [{"field": field, "key": key, "before": values.get(key), "after": value}
               for key, value in assignments.items()]
    values.update(assignments)
    record_edit(inputs, {"changes": changes, "segment": next(iter(assignments))})


def apply_narrator_excerpt(inputs, segment, text):
    changes = []
    for field, after in (("lineEdits", {"kind": "edit", "value": text}), ("roles", "narrator")):
        values = inputs.setdefault(field, {})
        before = values.get(segment)
        if before != after:
            changes.append({"field": field, "key": segment, "before": before, "after": after})
            values[segment] = after
    if changes:
        record_edit(inputs, {"changes": changes, "segment": segment})


def record_edit(inputs, item):
    history = inputs.setdefault("editHistory", {"serial": 0, "past": [], "future": []})
    history["past"] = [*history["past"], item][-200:]
    history["future"] = []
    history["serial"] += 1
    history["affected"] = item["segment"]


def step_edit(inputs, undo):
    history = inputs.get("editHistory", {})
    origin, destination = ("past", "future") if undo else ("future", "past")
    if not history.get(origin):
        raise ValueError("元に戻す回答がありません。" if undo else "やり直す回答がありません。")
    item = history[origin][-1]
    changes = item.get("changes", [item])
    before, after = ("after", "before") if undo else ("before", "after")
    if any(inputs.get(change["field"], {}).get(change["key"]) != change[before] for change in changes):
        raise ValueError("回答が別の操作で変更されました。最新の状態を開き直してください。")
    history[origin].pop()
    for change in changes:
        values, key, value = inputs.setdefault(change["field"], {}), change["key"], change[after]
        if value is None:
            values.pop(key, None)
        else:
            values[key] = value
    history[destination].append(item)
    history["serial"] += 1
    history["affected"] = item["segment"]


def identity(case):
    binding = {**read(case / "case.json", {}), **load_inputs(case).get("identity", {})}
    return {label: str(binding[key]).strip()[:160] for key, label in (
        ("label", "案件の対象者名"), ("accountName", "アカウント表示名"), ("applicationName", "申込名"))
        if isinstance(binding.get(key), str) and binding[key].strip()}


def automatic_references(groups, transcripts):
    """Map two acoustic groups only if several independent clips support each role."""
    per_part = {t["segments"][0]["part"]: t["segments"] for t in transcripts if t.get("segments")}
    selected = {}
    for group in groups:
        votes = defaultdict(list)
        for clip in group["clips"]:
            overlapping = [r for r in per_part.get(clip["part"], [])
                           if min(r["end"], clip["end"]) - max(r["start"], clip["start"]) >= .45]
            versions = ["".join(r.get(key) or "" for r in overlapping) for key in ("text", "iphone")]
            speaker = any(SELF.search(text) for text in versions)
            question = any(QUESTION.search(text) for text in versions)
            if speaker and question:
                return {}
            if speaker or question:
                votes["narrator" if speaker else "interviewer"].append(clip)
        confident = [role for role in ROLES if len(votes[role]) >= 2 and not votes[next(iter(ROLES - {role}))]]
        if len(confident) != 1 or confident[0] in selected:
            return {}
        selected[confident[0]] = votes[confident[0]][:3]
    return selected if set(selected) == ROLES else {}


def align_alternate(text, rows):
    """Find unique, strongly aligned lines. A labelled line still requires content agreement."""
    index, row_text = defaultdict(set), {}
    for row in rows:
        key, norm = row["id"], normalize(row["text"])
        row_text[key] = norm
        for i in range(len(norm) - 4):
            index[norm[i:i+5]].add(key)
    result = {}
    for line in text.splitlines()[:5000]:
        match = re.match(r"^\s*(\d+:\d+)\s*[\t ]\s*(.+)$", line)
        alt = match[2] if match else line.strip()
        norm = normalize(alt)
        if not 12 <= len(norm) <= 500:
            continue
        candidates = Counter()
        if match:
            candidates[match[1]] = 1
        else:
            for i in range(len(norm) - 4):
                keys = index.get(norm[i:i+5], ())
                if len(keys) <= 25:
                    candidates.update(keys)
        ranked = sorted(((SequenceMatcher(None, row_text[key], norm, autojunk=False).ratio(), key)
                         for key, _ in candidates.most_common(10) if key in row_text), reverse=True)
        if not ranked or ranked[0][0] < .86 or (len(ranked) > 1 and ranked[0][0] - ranked[1][0] < .09):
            continue
        value, key = ranked[0]
        if key not in result or value > result[key]["agreement"]:
            result[key] = {"text": alt, "agreement": round(value, 3)}
    return result


def reconciliation(case, transcripts, rows):
    inputs, metadata = load_inputs(case), identity(case)
    names = read(case / "preflight-names.json", {})
    subject = next(iter(metadata.values()), "")
    # Treat conflicting account and order names as separate evidence, never as an automatic rename.
    if len({normalize(name) for name in metadata.values()}) > 1:
        subject = ""
    sources = [{"name": name, "kind": "登録情報", "value": value} for name, value in metadata.items()]
    if any(t.get("iphoneVersion") for t in transcripts):
        sources.append({"name": "iPhoneボイスメモの文字起こし", "kind": "副文字起こし",
                        "used": sum(bool(row.get("iphone")) for row in rows)})
    references = defaultdict(list)
    for item in inputs.get("materials", []):
        source = {"name": item["name"], "kind": item["kind"], "id": item["id"]}
        if item["kind"] == "別の文字起こし":
            alternate = align_alternate(item["text"], rows)
            source["used"] = len(alternate)
            for key, alt in alternate.items():
                references[key].append({"name": item["name"], **alt})
        else:
            source["value"] = item["text"]
        sources.append(source)
    candidates = reference_term_candidates(transcripts)
    row_by_id = {r["id"]: r for r in rows}
    flags = []
    for row in rows:
        evidence = defaultdict(dict)
        for term, answer in contextual_corrections(row, subject).items():
            evidence[term][answer] = ["録音の主文字起こし", "iPhoneボイスメモとの照合"]
            if answer.endswith("さん"):
                evidence[term][answer].extend(metadata)
        for alt in references.get(row["id"], []):
            for term, answer in contextual_corrections({**row, "iphone": alt["text"], "agreement": alt["agreement"]}, subject).items():
                where = evidence[term].setdefault(answer, [])
                where.append(alt["name"])
                if answer.endswith("さん"):
                    where.extend(metadata)
        entries = row.setdefault("gateEvidence", {})
        for term, choices in evidence.items():
            if len(choices) == 1:
                answer, where = next(iter(choices.items()))
                entries[term] = (answer, list(dict.fromkeys(where)))
            else:
                flags.append({"term": term, "kind": "表記", "source": row, "key": digest([row["id"], term])[:24],
                              "reason": "参考資料の表記が一致しません。"})
    for item in candidates:
        decision = names.get(item["key"])
        for clip in item["clips"]:
            row = row_by_id[clip["id"]]
            term = item["term"]
            if decision and decision["status"] == "confirmed":
                row["gateEvidence"][term] = (decision["spelling"], ["運営が確定した表記"])
            elif decision and decision["status"] == "deferred":
                row["gateEvidence"].pop(term, None)
            if row["speaker"] == "interviewer" or term in row["gateEvidence"]:
                continue
            flags.append({"key": digest([row["id"], term])[:24], "term": term, "kind": "表記",
                          "source": row, "reason": item["reason"]})
    flags = {issue["key"]: issue for issue in flags if issue["source"]["speaker"] != "interviewer"
             and issue["term"] not in issue["source"]["gateEvidence"]}
    # Explicit, segment-bound operational directives take precedence. Other chat text is context.
    for item in inputs.get("materials", []):
        correction = item.get("correction")
        if not correction:
            continue
        row = row_by_id.get(correction["id"])
        if row and correction["term"] in row["text"]:
            row["gateEvidence"][correction["term"]] = (correction["value"], [item["name"]])
            flags = {key: issue for key, issue in flags.items() if not (
                issue["source"]["id"] == row["id"] and issue["term"] == correction["term"])}
    return sources, references, flags


def sample_transcripts(case, models, sources, groups):
    """Use only the short candidate clips when a full transcript is not ready."""
    import mlx_whisper
    from interview_test_worker import check_pause, decode

    by_part = defaultdict(list)
    for group in groups:
        for clip in group["clips"]:
            check_pause(case)
            source = sources[clip["part"] - 1]
            audio = decode(case / source["file"], start=clip["start"], end=clip["end"])
            result = mlx_whisper.transcribe(audio, path_or_hf_repo=str(models / "whisper"),
                                            language="ja", verbose=None, condition_on_previous_text=False)
            by_part[clip["part"]].append({**clip, "text": result["text"].strip()})
    return [{"segments": rows} for rows in by_part.values()]


def run_scan(case, models):
    sources, transcripts = sources_and_transcripts(case)
    inputs = load_inputs(case)
    saved = inputs.get("voice", {})
    selected = reference_ranges(saved.get("references"))
    method = saved.get("method")
    existing = read(case / "reference-candidates.json")
    if not selected:
        if not existing or existing.get("sources") != [source["sha256"] for source in sources]:
            suggest_references(case, models, {"references": {}, "omit": []})
            existing = read(case / "reference-candidates.json", {})
        groups = existing.get("groups", [])
        if len(transcripts) != len(sources) and groups:
            stage(case, "reference")
            previews = sample_transcripts(case, models, sources, groups)
        else:
            previews = transcripts
        selected = automatic_references(groups, previews)
        method = "automatic"
    stamp = revision(case)
    if set(selected) != ROLES:
        write(case / REPORT, {"revision": stamp, "status": "voice",
                              "reason": "候補の発言だけでは本人と聞き手を特定できませんでした。"})
        stage(case, "confirm-reference")
        return
    if method == "automatic":
        try:
            _, windows, centroid = speaker_measurements(models)
            anchors = reference_anchors(case, sources, selected, windows, centroid, require_consensus=True)
            if float(anchors["narrator"] @ anchors["interviewer"]) > .80:
                raise ValueError("本人と聞き手の候補の声が近く、区別に確信が持てませんでした。")
        except ValueError as exc:
            write(case / REPORT, {"revision": stamp, "status": "voice", "reason": str(exc)})
            stage(case, "confirm-reference")
            return
    transcript(case, models)
    sources, transcripts = sources_and_transcripts(case)
    stamp = revision(case)
    from interview_test_editor import record

    stage(case, "speaker")
    key = digest([[digest(t) for t in transcripts], selected, "transcript-gate-v2"])
    try:
        rows, _ = record(case, "transcript-gate-speakers.json", key,
                         lambda: speaker_rows(case, models, sources, {"references": selected, "gateProgress": True}, None))
    except ValueError as exc:
        write(case / REPORT, {"revision": stamp, "status": "voice", "reason": str(exc)})
        stage(case, "confirm-reference")
        return
    if method == "automatic" and not all(sum(r["speaker"] == role for r in rows) >= 3 for role in ROLES):
        write(case / REPORT, {"revision": stamp, "status": "voice", "reason": "話者の自動判定が十分に安定しませんでした。"})
        stage(case, "confirm-reference")
        return
    stage(case, "speaker-recheck")
    recheck_continuous_speech(case, models, sources, selected, rows, inputs)
    review_remaining_speakers(case, models, sources, selected, rows, inputs)
    stage(case, "transcript-reconcile")
    materials, extra, issues = reconciliation(case, transcripts, rows)
    prepared = []
    for row in rows:
        prepared.append({**row, "gateAlternates": extra.get(row["id"], [])})
    stamp = revision(case)
    write(case / ROWS, {"revision": stamp, "rows": prepared})
    write(case / REPORT, {"revision": stamp, "status": "review", "voice": {"method": method, "references": selected},
                          "materials": materials, "issues": [{**issue, "source": {
                              **{k: issue["source"][k] for k in ("id", "part", "start", "end", "text", "speaker")},
                              "iphone": issue["source"].get("iphone"), "alternates": extra.get(issue["source"]["id"], [])
                          }} for issue in issues.values()]})
    stage(case, "terms-ready")


def line_speaker(inputs, row):
    decision = inputs.get("lineEdits", {}).get(row["id"], {})
    if decision.get("kind") == "backchannel":
        return "interviewer"
    return inputs.get("roles", {}).get(row["id"], row.get("speaker"))


def omit_line(decision):
    return decision.get("kind") in {"omit", "backchannel"}


def is_issue_visible(issue, inputs):
    row = issue["source"]
    decision = inputs.get("lineEdits", {}).get(row["id"], {})
    if omit_line(decision) or line_speaker(inputs, row) in {"interviewer", "excluded"}:
        return False
    return decision.get("kind") != "edit" or issue["term"] in decision["value"]


def speaker_review_groups(rows, inputs):
    groups, current, previous = [], [], None
    for row in rows:
        edit = inputs.get("lineEdits", {}).get(row["id"], {})
        if line_speaker(inputs, row) != "review" or omit_line(edit):
            previous = None
            continue
        if (previous is None or previous["part"] != row["part"]
                or previous.get("boundaryReview") or row.get("boundaryReview")
                or not 0 <= row["start"] - previous["end"] <= .35
                or row["end"] - current[0]["start"] > 20 or len(current) >= 10):
            current = []
            groups.append(current)
        current.append({**{key: row[key] for key in ("id", "part", "start", "end")},
                        "text": edit["value"] if edit.get("kind") == "edit" else row["text"],
                        "reason": row.get("speakerReviewReason")})
        previous = row
    return groups


def state(case):
    inputs = load_inputs(case)
    report = read(case / REPORT, {})
    fresh = report.get("revision") == revision(case)
    confirmed = read(case / CONFIRMED, {})
    prepared = read(case / ROWS, {}) if fresh and report.get("status") == "review" else {}
    if fresh and report.get("status") == "review" and prepared.get("revision") != report["revision"]:
        fresh = False
        prepared = {}
    rows = prepared.get("rows", [])
    issues = [{**issue, "answer": inputs.get("answers", {}).get(issue["key"])} for issue in report.get("issues", [])
              if is_issue_visible(issue, inputs)] if fresh else []
    changes = []
    for row in rows:
        edit = inputs.get("lineEdits", {}).get(row["id"], {})
        if omit_line(edit):
            continue
        text = edit["value"] if edit.get("kind") == "edit" else row["text"]
        changes.extend({"id": row["id"], "term": term, "value": value, "evidence": evidence}
                       for term, (value, evidence) in row.get("gateEvidence", {}).items()
                       if term != value and term in text)
    speaker_groups = speaker_review_groups(rows, inputs)
    return {"status": report.get("status") if fresh else "scan", "reason": report.get("reason") if fresh else None,
            "voice": (report.get("voice") if fresh else None) or inputs.get("voice"),
            "issues": issues, "changes": changes, "materials": report.get("materials", []) if fresh else [],
            "identity": identity(case),
            "added": [{key: item[key] for key in ("id", "kind", "name")} for item in inputs.get("materials", [])],
            "speakerCounts": dict(Counter(line_speaker(inputs, r) for r in rows)),
            "recheckedSpeakers": sum(row.get("speakerBasis") in {"rechecked", "continuity", "context-review"}
                                     and row["id"] not in inputs.get("roles", {})
                                     and not omit_line(inputs.get("lineEdits", {}).get(row["id"], {}))
                                     for row in rows),
            "uncertainVoices": [row for group in speaker_groups for row in group],
            "speakerReviewGroups": speaker_groups,
            "confirmed": bool(confirmed and confirmed.get("revision") == revision(case, include_answers=True)),
            "confirmedCounts": (confirmed or {}).get("counts", {}), "hadConfirmation": bool(confirmed),
            "edit": edit_status(inputs), "hasTranscript": bool(sources_and_transcripts(case)[1])}


def full_transcript(case):
    inputs = load_inputs(case)
    current = state(case)
    report = read(case / ROWS, {})
    _, tracks = sources_and_transcripts(case)
    rows = report.get("rows", []) if current["status"] == "review" else [
        row for track in tracks for row in track.get("segments", [])
    ]
    per_row = defaultdict(list)
    for issue in current["issues"]:
        per_row[issue["source"]["id"]].append(issue)
    output = []
    for row in rows:
        row_id = row["id"]
        changes = {term: {"value": entry[0], "evidence": entry[1]}
                   for term, entry in row.get("gateEvidence", {}).items()}
        issues = per_row[row_id]
        held = False
        for issue in issues:
            answer = issue["answer"]
            if not answer:
                continue
            if answer["kind"] == "spelling":
                changes[issue["term"]] = {"value": answer["value"], "evidence": ["確認して保存した回答"]}
            else:
                held = True
        speaker = line_speaker(inputs, row)
        decision = inputs.get("lineEdits", {}).get(row_id, {})
        held = held or omit_line(decision) or speaker == "excluded" or (current["confirmed"] and speaker == "review")
        latest = decision["value"] if decision.get("kind") == "edit" else row["text"]
        output.append({**{k: row[k] for k in ("id", "part", "start", "end", "text")},
                       "latest": "" if omit_line(decision) else replace_names(latest, {term: change["value"] for term, change in changes.items()}),
                       "lineEdit": decision.get("kind"),
                       "iphone": row.get("iphone"), "alternates": row.get("gateAlternates", []),
                       "speaker": speaker, "hold": held, "changes": changes,
                       "speakerFromContext": row.get("speakerBasis") in {"continuity", "context-review"}
                       and row_id not in inputs.get("roles", {}) and not omit_line(decision),
                       "issueKeys": [issue["key"] for issue in issues if not issue["answer"]]})
    return {"rows": output, "reviewed": current["status"] == "review", "confirmed": current["confirmed"],
            "edit": current["edit"]}


def confirm(case, omit_uncertain):
    view = state(case)
    if view["status"] != "review" or any(not issue["answer"] for issue in view["issues"]):
        raise ValueError("最新の照合を行い、残っている表記の確認に回答してください。")
    if view["uncertainVoices"] and omit_uncertain is not True:
        raise ValueError("話者が未確定の発言を確認するか、原稿から保留することを選んでください。")
    inputs = load_inputs(case)
    decisions, held = defaultdict(dict), set()
    for issue in view["issues"]:
        row_id = issue["source"]["id"]
        if issue["answer"]["kind"] == "hold":
            held.add(row_id)
        else:
            decisions[row_id][issue["term"]] = issue["answer"]["value"]
    output = []
    for row in read(case / ROWS)["rows"]:
        key = row["id"]
        decision = inputs.get("lineEdits", {}).get(key, {})
        speaker = line_speaker(inputs, row)
        if speaker == "review" or key in held or omit_line(decision):
            speaker = "excluded"
        names = {term: item[0] for term, item in row.get("gateEvidence", {}).items()}
        names.update(decisions[key])
        # Preserve source evidence in the original view. Do not let the alternate
        # transcript reintroduce wording deliberately removed from the editor snapshot.
        cleaned = dict(row)
        if decision.get("kind") == "edit":
            cleaned["text"] = decision["value"]
            for field in ("iphone", "agreement", "gateAlternates"):
                cleaned.pop(field, None)
        output.append({**cleaned, "speaker": speaker, "confirmedNames": names})
    counts = dict(Counter(r["speaker"] for r in output))
    if not counts.get("narrator"):
        raise ValueError("確定版に本人の発言が残っていることを確認してください。")
    version = revision(case, include_answers=True)
    previous = read(case / CONFIRMED)
    if previous and previous.get("revision") != version:
        archive = case / ("transcript-gate-confirmed-" + previous["revision"] + ".json")
        if not archive.exists():
            write(archive, previous)
    write(case / CONFIRMED, {"revision": version, "voice": view["voice"], "counts": counts, "rows": output})


def handoff(case, expected=None):
    snapshot = read(case / CONFIRMED)
    if not snapshot or snapshot["revision"] != revision(case, include_answers=True):
        raise ValueError("参考資料や回答が更新されています。原稿生成の前に文字起こしを確定してください。")
    if expected and expected != snapshot["revision"]:
        raise ValueError("指定した確定版と一致しません。")
    return snapshot
