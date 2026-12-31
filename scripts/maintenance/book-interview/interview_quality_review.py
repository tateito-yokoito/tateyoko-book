"""Review a separate local TEST draft and its measured quality."""
from collections import Counter
import hashlib
import json
import re
import sys
import uuid
from pathlib import Path

from interview_review_questions import review_questions
from interview_test_worker import current_book_theme, write

WORKING = "quality-review.json"
STAGES = (
    ("transcribe", "文字起こし"),
    ("speaker", "話者識別"),
    ("extract", "語りの抽出"),
    ("edit", "構成・原稿編集"),
    ("coverage", "照合・反映前確認"),
)
BREAKS = re.compile(r"\n[ \t　]*\n+")
SENTENCES = re.compile(r"[。！？!?]+")
WEAK_TITLE = {"見出し", "タイトル", "へー", "うん", "あのー"}
FALLBACK = "元発言を保持"


def read(path, default=None):
    return json.loads(path.read_text()) if path.is_file() else default


def length(text):
    return len(re.sub(r"\s+", "", text))


def paragraphs(story):
    rows = story.get("paragraphs", [])
    if "\n\n".join(row["body"] for row in rows) != story["body"]:
        return [{"body": story["body"], "sourceIds": story.get("sourceIds", []), "check": []}]
    return rows


def slices(paragraph, rule):
    return [s for s in rule.split(paragraph["body"]) if length(s)]


def stamp(coverage):
    return {key: coverage[key] for key in ("part", "start", "end")}


def source_target(row, action):
    return {"id": row["id"], "title": row["text"][:65], "before": row["text"],
            "span": stamp(row), "action": action, "sourceId": row["id"]}


def story_target(story, action, before=None, **details):
    result = {"id": story["id"], "storyId": story["id"], "title": story["title"],
              "before": before if before is not None else story["body"][:800], "action": action, **details}
    if story.get("spans"):
        result["span"] = stamp(story["spans"][0])
    return result


def signature(raw):
    return hashlib.sha256(raw).hexdigest()


def load_workspace(case):
    original_path = case / "review.json"
    if not original_path.is_file():
        raise ValueError("生成原稿がありません")
    raw = original_path.read_bytes()
    digest = signature(raw)
    current = read(case / WORKING)
    if current and current["baseHash"] == digest:
        return current
    draft = json.loads(raw)
    return {"baseHash": digest, "baseRevision": draft["revision"], "version": 0,
            "draft": draft, "human": {}, "resolved": {}, "exceptions": {}, "checked": [],
            "repairs": [], "approved": False}


def metric(id_, title, standard, *, targets=(), count=None, total=None, human=None,
           passed=None, note="", optional=False, override=False):
    targets = list(targets)
    if passed is None and total is not None:
        passed = count == total if total else None
    status = "pass" if passed is True else "fix" if passed is False else "pending"
    if human and passed is None:
        status = "human"
    if optional:
        status = "optional"
    return {"id": id_, "title": title, "standard": standard, "status": status, "targets": targets,
            "count": count, "total": total, "points": (round(100*count/total) if total else None),
            "human": bool(human), "note": note, "override": override}


def humane(work, id_, title, standard, targets=()):
    approval = work["human"].get(id_)
    return metric(id_, title, standard, targets=targets, passed=True if approval else None,
                  human=True, note=approval["note"] if approval else "")


def evaluation(work, transcripts, decisions=None):
    from interview_reference_terms import reference_term_candidates
    from interview_test_editor import UNTITLED, contains_editing_instructions, draft_title

    draft = work["draft"]
    coverage = {row["id"]: row for row in draft.get("coverage", [])}
    stories = [row for row in draft["stories"] if row.get("include")]
    known = {row["id"] for row in draft["stories"]}
    included_ids = {row["id"] for row in stories}
    included_sources = {key for story in stories for key in story.get("sourceIds", [])}
    eligible_sources = {
        key for key, row in coverage.items()
        if not (row["speaker"] == "interviewer" and row["status"] in {"context", "excluded"}
                and key not in included_sources and not included_ids.intersection(row.get("storyIds", [])))
    }
    questions = review_questions(draft)
    source_targets = {}
    confirmed = {}
    corrected = {repair["target"] for repair in work["repairs"]
                 if repair["metric"] == "transcript" and repair["before"] != repair["after"]}
    corrected.update(work.get("confirmedSources", []))
    decisions = decisions or {}
    for item in reference_term_candidates(transcripts):
        for clip in item["clips"][:1]:
            if decisions.get(item["key"], {}).get("status") == "confirmed":
                confirmed.setdefault(clip["id"], set()).add(item["term"])
                continue
            if (clip["id"] in eligible_sources and clip["id"] not in corrected
                    and item["term"] in coverage[clip["id"]]["text"]):
                target = source_target(coverage[clip["id"]], "asr")
                target.update(title=item["term"], reason=item["reason"])
                source_targets[target["id"]] = target
    for question in questions:
        if question["kind"] not in {"name", "date", "word", "relative"}:
            continue
        for key in question["sourceIds"][:1]:
            if (key in eligible_sources and key not in source_targets and key not in corrected
                    and question["term"] not in confirmed.get(key, set())):
                target = source_target(coverage[key], "asr")
                target.update(title=question["term"], reason=question["reason"])
                source_targets[key] = target
    unassigned = [source_target(coverage[q["key"]], "speaker") for q in questions
                  if q["kind"] == "speaker" and q["key"] not in work["resolved"]]
    off_topic = [story_target(s, "exclude") for s in stories if length(s["body"])<=80 and
                 re.fullmatch(r".{0,25}(?:休憩|録音(?:の確認)?|ちょっと休も).{0,10}", re.sub(r"\s+", "", s["body"]))]
    repeats = Counter(story["title"].strip() for story in stories)
    titles, weak, large, lines, unedited = [], [], [], [], []
    valid_title = valid_para = valid_line = formatted = para_total = line_total = 0
    for story in stories:
        title = story["title"].strip()
        bad_length = not 4 <= length(title) <= 30
        if bad_length:
            titles.append(story_target(story, "title", title))
        else:
            valid_title += 1
        if repeats[title] > 1 or title in WEAK_TITLE or draft_title(title) == UNTITLED:
            weak.append(story_target(story, "title", title))
        has_fallback = False
        for index, paragraph in enumerate(paragraphs(story)):
            para_slices = slices(paragraph, BREAKS)
            sent_slices = [x for block in para_slices for x in SENTENCES.split(block) if length(x)]
            para_total += len(para_slices)
            line_total += len(sent_slices)
            valid_para += sum(length(x)<=240 for x in para_slices)
            valid_line += sum(length(x)<=100 for x in sent_slices)
            if any(length(x)>240 for x in para_slices):
                large.append(story_target(story, "paragraph", paragraph["body"], id=f'{story["id"]}:{index}', index=index))
            if any(length(x)>100 for x in sent_slices):
                lines.append(story_target(story, "paragraph", paragraph["body"], id=f'{story["id"]}:{index}', index=index))
            if (any(isinstance(check, str) and FALLBACK in check for check in paragraph.get("check", []))
                    or contains_editing_instructions(paragraph["body"])):
                has_fallback = True
                unedited.append(story_target(story, "paragraph", paragraph["body"], id=f'{story["id"]}:{index}', index=index))
        if not has_fallback:
            formatted += 1
    for targets in (large, lines, unedited):
        for target in targets:
            story = next(s for s in stories if s["id"] == target["storyId"])
            ids = paragraphs(story)[target["index"]]["sourceIds"]
            if ids and ids[0] in coverage:
                target["span"] = stamp(coverage[ids[0]])
    missing_spans = [story_target(s, None) for s in stories if not s.get("spans")
                     or not all(0 <= x.get("start",-1) < x.get("end",-1) for x in s["spans"])]
    included = {s["id"] for s in stories}
    unmatched = []
    for row in coverage.values():
        if (row["speaker"] == "narrator" and row["id"] in work["resolved"]
                and row["id"] not in work.get("sourceDecisions", {})
                and not set(row.get("storyIds", [])) & included):
            target = source_target(row, "recover")
            target["reason"] = "本人と確認した発言が、収録予定の話に紐づいていません。"
            unmatched.append(target)
    questionable = [source_target(r, None) for r in coverage.values() if r.get("reason") == "テーマと収録先を確認"]
    for target in questionable:
        row = coverage[target["sourceId"]]
        destination_titles = [s["title"] for s in stories if s["id"] in row["storyIds"]]
        target["reason"] = "収録先候補　" + ("、".join(destination_titles) or "収録候補なし")
    stale = [story_target(s, "story", changed=work["stale"][s["id"]]) for s in stories if s["id"] in work.get("stale", {})]
    def sizes(id_, name, standard, targets, count, total):
        allowed = work["exceptions"].get(id_, {})
        pending = [x for x in targets if x["id"] not in allowed]
        return metric(id_, name, standard, targets=targets, count=count, total=total,
                      passed=not pending if total else None, override=True,
                      note=f"{len(allowed)}箇所は理由を記録して維持" if allowed else "")
    phases = [
        [metric("timestamps","元録音と時刻","発言すべてに元録音と有効な時刻がある", count=sum(
            bool(s.get("part") and 0 <= s["start"] < s["end"]) for s in coverage.values()),total=len(coverage)),
         humane(work,"transcript","聞き取り・文字起こし","原音を確認し、誤記や不確かな名称を点検",source_targets.values())],
        [metric("speaker-queue","判断が必要な発言","判定が本文に影響する発言者を確認する",targets=unassigned,
                human=True,passed=True if not unassigned else None,note=f"{len(unassigned)}件残っています"),
         humane(work,"speaker","本人への帰属","本人・聞き手・同席者の混同がないことを確認")],
        [metric("noise","休憩・進行会話","本題外だけの話を収録予定に含めない",targets=off_topic,
                count=len(stories)-len(off_topic),total=len(stories)),
         metric("unplaced","収録先がない確認済みの発言","本人と確認した発言は拾い直すか、未収録の理由を記録",targets=unmatched,
                passed=not unmatched,note=f"{len(unmatched)}件残っています"),
         humane(work,"extraction","必要な語りの網羅性","出来事・情景・本人の想いが本文に残ることを照合")],
        [sizes("titles","タイトルの長さ","4〜30文字を目安に見直す",titles,valid_title,len(stories)),
         metric("title-errors","見出しの重複・仮見出し","重複や内容のない仮見出しは解消",targets=weak,count=len(stories)-len(weak),total=len(stories)),
         humane(work,"structure","構成と見出しの一致","本文に沿う見出しと、時系列・因果のつながりを確認"),
         sizes("paragraphs","段落の長さ","240文字超は意味の切れ目を確認",large,valid_para,para_total),
         sizes("sentences","一文の長さ","100文字超は読みやすさを確認",lines,valid_line,line_total),
         metric("fallback","未整形の原稿","文字起こしのまま残った段落は再編集",targets=unedited,count=formatted,total=len(stories)),
         metric("source-changes","元発言の変更を反映","話者・文字起こしを変えた場合は対応する話を再編集",targets=stale,
                passed=not stale)],
        [metric("spans","原稿から音声へ","全収録話から元音声をたどれる",targets=missing_spans,count=len(stories)-len(missing_spans),total=len(stories)),
         metric("ledger","発言の追跡","理由があり、収録先が存在する",count=sum(bool(r.get("reason")) and
                 set(r.get("storyIds", [])) <= known
                 for r in coverage.values()),total=len(coverage)),
         humane(work,"coverage","本文と出典の一致","内容と収録先・除外理由を照合する",questionable),
         metric("effort","人の確認工数","試聴・編集時間をAI処理時間と分けて記録",optional=True)]
    ]
    result = []
    for (key,title), items in zip(STAGES,phases):
        scores = [m["points"] for m in items if m["points"] is not None]
        for item in items:
            for target in item["targets"]:
                if target.get("sourceId") in coverage:
                    target["storyIds"] = coverage[target["sourceId"]].get("storyIds", [])
                target["resolved"] = target["id"] in work["exceptions"].get(item["id"], {})
        statuses = [m["status"] for m in items]
        status = next((s for s in ("fix","human","pending") if s in statuses),"pass")
        result.append({"id":key,"title":title,"items":items,"status":status,"checked":key in work["checked"],
                       "points":round(sum(scores)/len(scores)) if scores else None})
    measured = [m["points"] for phase in result for m in phase["items"] if m["points"] is not None]
    return result, {"points":round(sum(measured)/len(measured)) if measured else None,
                    "measured":len(measured),"total":sum(len(s["items"]) for s in result),
                    "ready":all(s["status"]=="pass" and s["checked"] for s in result) and bool(stories),
                    "stories":len(stories)}


HUMAN_METRICS = {"transcript", "speaker", "extraction", "structure", "coverage"}


def result_with_confirmed_spellings(console, pending, result):
    """Keep current operator decisions when displaying or adopting a partial ASR result."""
    target = pending["target"]
    if target["action"] != "asr" or not isinstance(result.get("after"), str):
        return result
    from interview_reference_terms import contextual_corrections, reference_term_candidates, replace_names

    transcripts = console.available_transcripts()
    decisions = console.spelling_decisions(transcripts)
    original = next((row for part in transcripts for row in part["segments"] if row["id"] == target["sourceId"]), None)
    contextual = contextual_corrections(original, console.binding.get("label")) if original else {}
    for item in reference_term_candidates(transcripts):
        decision = decisions.get(item["key"])
        if not decision or not any(clip["id"] == target["sourceId"] for clip in item["clips"]):
            continue
        if decision["status"] == "confirmed":
            contextual[item["term"]] = decision["spelling"]
        elif decision["status"] == "deferred":
            contextual.pop(item["term"], None)
    return {**result, "after": replace_names(result["after"], contextual)}


def view(console):
    work = load_workspace(console.case)
    transcripts = console.available_transcripts()
    phases, total = evaluation(work, transcripts, console.spelling_decisions(transcripts))
    pending = work.get("pending")
    result = read(console.case / "quality-result.json") if pending else None
    if pending and (not result or result["id"] != pending["id"]):
        result = None if console.job == "quality" else {"error": "再処理が中断されました。案を閉じて再試行できます。"}
    if pending and result:
        result = result_with_confirmed_spellings(console, pending, result)
    from interview_editorial_round import REPORT, editorial_fingerprint, fingerprint

    review_round = read(console.case / REPORT)
    if review_round:
        review_round["current"] = review_round.get("draftHash") == editorial_fingerprint(work)
        if console.job != "editorial-round" and review_round["status"] in {"queued", "running"}:
            review_round["status"] = "interrupted"
    human_questions = [
        {"metric": item["id"], "target": target}
        for phase in phases for item in phase["items"] if item["id"] in {"transcript", "speaker-queue"}
        for target in item["targets"] if not target["resolved"]
    ]
    from interview_chief_review import accepted_reviews, sections
    from interview_story_scores import display_scores

    chief = None
    if console.transcript_confirmation and review_round and review_round.get("current"):
        chief = sections(work, review_round, human_questions)
        review_round["stories"] = accepted_reviews(work, review_round.get("stories", {}))
    from interview_episode_ledger import audited_items, ledger_summary

    episodes = audited_items(work)
    summary = ledger_summary(episodes)
    if chief:
        chief["scores"] = display_scores(console.case, review_round)
        chief["episodes"] = summary
        for key, items in episodes.items():
            pending_sources = [{"id": item["confirmationId"], "label": item["label"],
                                "openingContext": item.get("openingContext", False)}
                               for item in items if item["status"] == "pending"]
            if pending_sources:
                chief["stories"][key]["applicable"] = False
                chief["stories"][key]["episodePending"] = True
                chief["stories"][key]["pendingSources"] = pending_sources
        if summary["pending"]:
            chief["book"]["status"] = "再点検が必要"
            chief["ready"] = sum(s["applicable"] for s in chief["stories"].values())
    return {"chiefReview": chief, "chiefLastChange": work.get("chiefLastChange"),
            "bookRevision": book_revision(work), "version": work["version"], "baseHash": work["baseHash"], "baseRevision": work["baseRevision"],
            "phases": phases, "total": total, "pending": pending, "result": result, "approved": work["approved"],
            "stories": [{**{k: s[k] for k in ("id", "title", "body", "spans", "sourceIds", "questionIds", "listeningSpans") if k in s},
                         "theme": current_book_theme(s["theme"]),
                         "hasVoiceComparison": s["id"] in work.get("voiceComparison", {}),
                         "narrativeAudit": work.get("narrativeAudit", {}).get(s["id"])
                         if work.get("narrativeAudit", {}).get(s["id"], {}).get("fingerprint") == fingerprint(s)
                         else None}
                        for s in work["draft"]["stories"] if s["include"]],
            "canCompare": all((console.case / p).is_file() for p in ("comparison-reference.json", "first-editorial-draft.json")),
            "repairs": work["repairs"], "editorialRound": review_round, "humanQuestions": human_questions,
            "episodePendingStories": [key for key, items in episodes.items()
                                      if any(item["status"] == "pending" for item in items)]}


def book_revision(work):
    return f'quality-{work["baseHash"][:12]}-{work["version"]}'


def prepare_job(console, work, target):
    draft = work["draft"]
    story = next((s for s in draft["stories"] if s["id"] == target.get("storyId")), None)
    rows = {row["id"]: row for row in draft.get("coverage", [])}
    action = target["action"]
    job = {"id": uuid.uuid4().hex, "target": target}
    if story:
        job.update(story=story, titles=[s["title"] for s in draft["stories"] if s["include"] and s is not story])
    if action in {"paragraph", "story"}:
        ids = paragraphs(story)[target["index"]]["sourceIds"] if action == "paragraph" else story["sourceIds"]
        job["rows"] = [rows[i] for i in ids if i in rows and rows[i]["speaker"] == "narrator"]
        options = read(console.case / "options.json", {})
        job["notes"] = options.get("background", options.get("notes", ""))
        from interview_reference_terms import attach_confirmed_names
        from interview_reference_terms import reference_term_candidates
        transcripts = console.available_transcripts()
        decisions = console.spelling_decisions(transcripts)
        candidates = reference_term_candidates(transcripts)
        attach_confirmed_names(job["rows"], {item["key"]: {**item, **decisions[item["key"]]}
                                              for item in candidates if item["key"] in decisions})
    if action == "recover":
        job["row"] = rows[target["sourceId"]]
        job["titles"] = [s["title"] for s in draft["stories"] if s["include"]]
    if action in {"asr", "speaker"}:
        job["sources"] = console.sources
        job["references"] = read(console.case / "options.json", {}).get("references")
    return job


def make_candidate(case, models, job):
    target = job["target"]
    action = target["action"]
    if action == "exclude":
        return {"after": "未収録に移します。元の発言と時刻は収録先の記録に残します。"}
    if action == "recover":
        from interview_test_editor import LABELS, edit_request, load_editor
        ask = load_editor(models)
        row = job["row"]
        result = ask('この本人の発言に合うテーマと4〜30文字の見出しを一つ返します。'
                     '発言にない事実は加えません。JSON {"theme":"…","title":"…"}',
                     {"発言": row["text"], "テーマ候補": sorted(LABELS), "使用済み見出し": job["titles"]}, 130) or {}
        title = result.get("title")
        if (result.get("theme") not in LABELS or not isinstance(title, str) or not 4 <= length(title) <= 30
                or title in job["titles"] or title in WEAK_TITLE or "\n" in title):
            raise ValueError("見出しとテーマを確定できませんでした。")
        request, parse = edit_request([row], result["theme"], title, "")
        paragraph = parse(ask(*request))
        if any(isinstance(c, str) and FALLBACK in c for c in paragraph["check"]):
            raise ValueError("編集案を作れませんでした。元の発言は保持しています。")
        return {"after": title + "\n" + paragraph["body"], "story": {
            "id": "recovered-" + row["id"], "title": title, "theme": result["theme"], "include": True,
            "body": paragraph["body"], "paragraphs": [paragraph], "spans": [stamp(row)], "sourceIds": [row["id"]],
        }}
    if action in {"title", "paragraph", "story"}:
        from interview_test_editor import edit_request, load_editor
        ask = load_editor(models)
        story = job["story"]
        if action == "title":
            result = ask('この語りの具体的な出来事に合った日本語の見出しを4〜30文字で一つ選びます。'
                         '材料にない事実や人名は加えません。年代が曖昧な場合は見出しに入れません。本文が話し言葉でも、表記は見出しに整えます。'
                         'JSON {"title":"見出し"}',
                         {"今の見出し": story["title"], "本文": story["body"][:1500], "使用済み見出し": job["titles"]}, 100)
            title = str((result or {}).get("title", "")).strip()
            if not 4 <= length(title) <= 30 or title in WEAK_TITLE or title in job["titles"] or title == story["title"] or "\n" in title:
                raise ValueError("採用できる見出し案が得られませんでした。見出しを手入力できます。")
            return {"after": title}
        if not job["rows"] and action == "paragraph":
            raise ValueError("対応する本人の発言を確認できませんでした。話者と出典を確認してください。")
        # A source correction reruns the affected paragraphs only and keeps the existing paragraph boundaries.
        blocks = paragraphs(story)
        rows = {r["id"]: r for r in job["rows"]}
        indices = [target["index"]] if action == "paragraph" else [
            i for i, p in enumerate(blocks) if set(p["sourceIds"]) & set(target["changed"])]
        if not indices:
            raise ValueError("修正した発言と対応する段落を特定できませんでした。")
        updates = []
        for i in indices:
            group = [rows[id_] for id_ in blocks[i]["sourceIds"] if id_ in rows]
            if not group:
                if action == "story":
                    updates.append({"index": i, "paragraph": None})
                    continue
                raise ValueError("対象段落の本人の発言を確認してください。")
            request, parse = edit_request(group, story["theme"], story["title"], job["notes"])
            candidate = parse(ask(*request))
            if any(isinstance(c, str) and FALLBACK in c for c in candidate["check"]):
                raise ValueError("原文を保った編集案が得られませんでした。")
            updates.append({"index": i, "paragraph": candidate})
        after = "\n\n".join(u["paragraph"]["body"] for u in updates if u["paragraph"])
        if not after and len(updates) == len(blocks):
            raise ValueError("本人の発言が残らないため、収録可否を確認してください。")
        return {"after": after or "対象段落を削除します。", "updates": updates}
    from interview_test_worker import decode, reference_anchors, speaker_measurements
    span, sources = target["span"], job["sources"]
    audio = decode(case / sources[span["part"] - 1]["file"], start=span["start"], end=span["end"])
    if action == "asr":
        import mlx_whisper
        text = mlx_whisper.transcribe(audio, path_or_hf_repo=str(models / "whisper"), language="ja")["text"].strip()
        if not text:
            raise ValueError("区間の再文字起こしに発言が含まれませんでした。")
        return {"after": text}
    if action == "speaker":
        embedding, windows, centroid = speaker_measurements(models)
        anchors = reference_anchors(case, sources, job["references"], windows, centroid)
        if set(anchors) != {"narrator", "interviewer"} or float(anchors["narrator"] @ anchors["interviewer"]) > .85:
            raise ValueError("区別できる本人と聞き手の基準区間を確認してください。")
        end = len(audio) / 16000
        vectors = windows(audio, 0, end, 3)
        if len(vectors) == 1 and end >= 3.5:
            edges = [embedding(audio, 0, 2), embedding(audio, end - 2, end)]
            if all(v is not None for v in edges):
                vectors = edges
        scores = [(float(v @ anchors["narrator"]), float(v @ anchors["interviewer"])) for v in vectors]
        votes = ["narrator" if a > b else "interviewer" for a, b in scores if max(a, b) >= .42 and abs(a - b) >= .15]
        role = votes[0] if len(votes) == len(scores) and len(set(votes)) == 1 else None
        return {"after": {"narrator": "本人", "interviewer": "聞き手"}.get(role, "判定保留"),
                "role": role, "scores": scores}
    raise ValueError("この項目は再処理できません。")


def accept(work, target, result):
    action = target["action"]
    draft = work["draft"]
    if target.get("sourceId"):
        key = target["sourceId"]
        row = next(r for r in draft["coverage"] if r["id"] == key)
        if action == "recover":
            if result.get("exclude"):
                work.setdefault("sourceDecisions", {})[key] = result["note"]
                row.update(status="excluded", reason=result["note"])
            else:
                story = result["story"]
                draft["stories"] = [s for s in draft["stories"] if s["id"] != story["id"]] + [story]
                row.update(storyIds=[story["id"]], status="included", reason="発言者と照合して追加")
            changed = False
        elif action == "speaker":
            if result.get("role") not in {"narrator", "interviewer", "other"}:
                raise ValueError("本人・聞き手・同席者を音声で確認してください。")
            changed = row["speaker"] != result["role"]
            row["speaker"] = result["role"]
            work["resolved"][key] = result["role"]
        else:
            changed = row["text"] != result["after"]
            row["text"] = result["after"]
        if changed:
            for story in draft["stories"]:
                if story["include"] and (key in story["sourceIds"] or story["id"] in row.get("storyIds", [])):
                    keys = work.setdefault("stale", {}).setdefault(story["id"], [])
                    if key not in keys:
                        keys.append(key)
    else:
        story = next(s for s in draft["stories"] if s["id"] == target["storyId"])
        if action == "title":
            story["title"] = result["after"]
        elif action == "exclude":
            story["include"] = False
            for row in draft.get("coverage", []):
                if story["id"] in row.get("storyIds", []):
                    row["storyIds"].remove(story["id"])
                    if not row["storyIds"]:
                        row.update(status="excluded", reason="確認者が未収録と判断")
        else:
            updated = {x["index"]: x["paragraph"] for x in result["updates"]}
            blocks = [updated.get(i, p) for i, p in enumerate(paragraphs(story))]
            story["paragraphs"] = [p for p in blocks if p]
            story["body"] = "\n\n".join(p["body"] for p in story["paragraphs"])
            if action == "story":
                from interview_test_editor import source_spans
                story["sourceIds"] = list(dict.fromkeys(i for p in story["paragraphs"] for i in p["sourceIds"]))
                source_ids = set(story["sourceIds"])
                story["spans"] = source_spans([r for r in draft["coverage"] if r["id"] in source_ids])
                for row in draft["coverage"]:
                    if story["id"] in row.get("storyIds", []) and row["id"] not in source_ids:
                        row["storyIds"].remove(story["id"])
                        if not row["storyIds"]:
                            row.update(status="context", reason="話者確認後、本文外の文脈として保持")
                work["stale"].pop(story["id"], None)
    work["repairs"].append({"metric": result["metric"], "target": target["id"], "title": target["title"],
                            "before": target["before"], "after": result["after"], "note": result.get("note", "")})


def apply_linked_spelling(work, target, spelling):
    """Apply an explicit spelling answer only where its source is unambiguous."""
    term, key = target["title"], target["sourceId"]
    if term == spelling:
        return
    draft = work["draft"]
    sources = {row["id"]: row for row in draft["coverage"]}
    for story in draft["stories"]:
        if not story.get("include") or key not in story.get("sourceIds", []):
            continue
        blocks = paragraphs(story)
        changed = False
        unresolved = False
        for paragraph in blocks:
            if term not in paragraph["body"]:
                continue
            ids = paragraph["sourceIds"]
            if key not in ids or any(term in sources.get(id_, {}).get("text", "") for id_ in ids if id_ != key):
                unresolved = True
                continue
            paragraph["body"] = paragraph["body"].replace(term, spelling)
            changed = True
        if changed:
            story["paragraphs"] = blocks
            story["body"] = "\n\n".join(p["body"] for p in blocks)
        if term not in story["title"] and not unresolved:
            stale = work.get("stale", {})
            if story["id"] in stale:
                stale[story["id"]] = [id_ for id_ in stale[story["id"]] if id_ != key]
                if not stale[story["id"]]:
                    stale.pop(story["id"])


def change(console, data):
    case = console.case
    work = load_workspace(case)
    if (data.get("baseHash"), data.get("version")) != (work["baseHash"], work["version"]):
        raise ValueError("別の画面で原稿が更新されました。画面を開き直してください。")
    from interview_chief_review import ACTIONS, apply

    action, metric_id = data["action"], data.get("metric")
    if console.job and (console.job != "editorial-round" or action not in ACTIONS):
        raise ValueError("処理が終わってから操作してください。")
    transcripts = console.available_transcripts()
    phases, total = evaluation(work, transcripts, console.spelling_decisions(transcripts))
    if action in ACTIONS:
        if work.get("pending"):
            raise ValueError("先に再処理案を閉じてください。")
        apply(console, work, phases, data)
        return view(console)
    if work.get("pending") and action not in {"adopt", "discard"}:
        raise ValueError("再処理案を採用するか、取り下げてください。")
    phase = next((p for p in phases if p["id"] == data.get("phase") or
                  metric_id and any(m["id"] == metric_id for m in p["items"])), None)
    item = next((m for m in phase["items"] if m["id"] == metric_id), None) if phase else None
    target = next((t for t in item["targets"] if t["id"] == data.get("target")), None) if item else None
    note = str(data.get("note", "")).strip()[:600]
    if action == "editorial-round":
        if read(case / "test-book.json", {}).get("confirmed"):
            raise ValueError("完成確認済みの原稿です。")
        console.run_editorial_round(work)
        return view(console)
    if action == "answer":
        if not target or (metric_id, target["action"]) not in {("transcript", "asr"), ("speaker-queue", "speaker")}:
            raise ValueError("回答する発言を選び直してください。")
        answer = data.get("value")
        if not isinstance(answer, str) or not answer.strip() or len(answer.strip()) > 64 or any(c in answer for c in "\r\n\t"):
            raise ValueError("確認した内容を一行で入力してください。")
        answer = answer.strip()
        if target["action"] == "speaker":
            role_label = {"narrator": "本人", "interviewer": "聞き手", "other": "同席者"}.get(answer)
            if not role_label:
                raise ValueError("発言者を選んでください。")
            result = {"role": answer, "after": role_label}
        else:
            term = target["title"]
            original = target["before"]
            if term not in original:
                raise ValueError("確認する語句と修正後の表記を確認してください。")
            result = {"after": original.replace(term, answer)}
            if term == answer:
                work.setdefault("confirmedSources", []).append(target["sourceId"])
            from interview_reference_terms import reference_term_candidates

            matches = [
                item for item in reference_term_candidates(transcripts)
                if item["term"] == term and any(clip["id"] == target["sourceId"] for clip in item["clips"])
            ]
            if matches:
                console.save_preflight_names({"decisions": {
                    item["key"]: {"status": "confirmed", "spelling": answer} for item in matches
                }})
        accept(work, target, {**result, "metric": metric_id, "note": note or "運営が確認して入力"})
        if target["action"] == "asr":
            apply_linked_spelling(work, target, answer)
        work["editorialInputRevision"] = work.get("editorialInputRevision", 0) + 1
        clear_human(work, phases, phase["id"])
        invalidate(work, phase["id"])
    elif action == "run":
        if not target or not target["action"]:
            raise ValueError("再処理できる箇所を選択してください。")
        job = prepare_job(console, work, target)
        work["pending"] = {"id": job["id"], "target": target, "metric": metric_id, "phase": phase["id"]}
        write(case / "quality-job.json", job)
    elif action in {"adopt", "discard"}:
        pending = work.get("pending")
        if not pending:
            raise ValueError("再処理案がありません。")
        if action == "adopt":
            result = read(case / "quality-result.json", {})
            if result.get("id") != pending["id"] or result.get("error"):
                raise ValueError("採用できる案がありません。")
            result = result_with_confirmed_spellings(console, pending, result)
            accept(work, pending["target"], {**result, "metric": pending["metric"], "note": note})
            clear_human(work, phases, pending["phase"])
            invalidate(work, pending["phase"])
        work.pop("pending")
    elif action in {"exception", "record", "manual", "exclude-source"}:
        if not note:
            raise ValueError("判断の根拠を入力してください。")
        if action == "exception" and target and item["override"]:
            work["exceptions"].setdefault(metric_id, {})[target["id"]] = note
        elif action == "record" and metric_id in HUMAN_METRICS and item:
            work["human"][metric_id] = {"note": note}
        elif action == "exclude-source" and target and target["action"] == "recover":
            accept(work, target, {"exclude": True, "after": "未収録", "note": note, "metric": metric_id})
            clear_human(work, phases, phase["id"])
        elif action == "manual" and target and target["action"] in {"title", "asr", "speaker"}:
            value = str(data.get("value", "")).strip()
            if not value or len(value) > 3000 or (target["action"] == "title" and ("\n" in value or length(value)>80)):
                raise ValueError("確定する内容を確認してください。")
            label = {"narrator": "本人", "interviewer": "聞き手", "other": "同席者"}.get(value)
            result = {"metric": metric_id, "after": label if target["action"] == "speaker" else value, "role": value, "note": note}
            accept(work, target, result)
            # A scope change invalidates prior human judgments that may have used the old draft.
            clear_human(work, phases, phase["id"])
        else:
            raise ValueError("判断を記録できる項目を選択してください。")
        invalidate(work, phase["id"])
    elif action == "confirm":
        index = phase_index(phase["id"]) if phase else -1
        if index < 0 or phase["status"] != "pass" or not all(p["checked"] for p in phases[:index]):
            raise ValueError("前の工程と、この工程の全評価項目を確認してください。")
        if phase["id"] not in work["checked"]:
            work["checked"].append(phase["id"])
    elif action == "advance":
        review = view(console) if console.transcript_confirmation else None
        if review and ((review.get("editorialRound") or {}).get("status") != "complete"
                       or (review.get("chiefReview") or {}).get("book", {}).get("status") != "入稿可"):
            raise ValueError("編集長レビューでBOOK全体の判定を先に確認してください。")
        if not total["ready"] or work["approved"]:
            raise ValueError("すべての工程の判定を確認してください。")
        work["approved"] = True
    else:
        raise ValueError("操作を確認してください。")
    work["version"] += 1
    write(case / WORKING, work)
    if action == "run":
        console.run_quality_job()
    updated = view(console)
    if (action == "answer" and not updated["humanQuestions"] and updated["editorialRound"]
            and not (case / "proposed-review.json").exists()):
        console.run_editorial_round(work)
        return view(console)
    return updated


def phase_index(id_):
    return next(i for i, (key, _) in enumerate(STAGES) if key == id_)


def clear_human(work, phases, id_):
    for phase in phases[phase_index(id_):]:
        for item in phase["items"]:
            work["human"].pop(item["id"], None)
            if item["override"]:
                work["exceptions"].pop(item["id"], None)


def invalidate(work, id_):
    later = {key for key, _ in STAGES[phase_index(id_):]}
    work["checked"] = [key for key in work["checked"] if key not in later]
    work["approved"] = False


if __name__ == "__main__":
    case, models = (Path(v) for v in sys.argv[1:])
    job = read(case / "quality-job.json")
    try:
        outcome = make_candidate(case, models, job)
    except ValueError as error:
        outcome = {"error": str(error)}
    write(case / "quality-result.json", {"id": job["id"], **outcome})
