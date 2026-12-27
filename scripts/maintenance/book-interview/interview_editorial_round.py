"""Repeatable editorial assessment of the current private interview manuscript."""
import json
import re
import sys
from pathlib import Path

from interview_quality_review import load_workspace, paragraphs, read, signature
from interview_test_worker import write
from interview_test_editor import PRESERVE_NARRATIVE_ORDER, PRESERVE_NARRATOR_VOICE
from interview_source_first import cue_windows, source_claims

REPORT = "editorial-round.json"
CACHE = "editorial-story-assessments.json"
ASSESS = PRESERVE_NARRATOR_VOICE + PRESERVE_NARRATIVE_ORDER + (
    "有料の日本語回想BOOKの校閲です。文章が読みやすいか、見出しが内容に合うか、"
    "提示した元発言から事実・因果・心理を勝手に足していないかを点検してください。"
    "発言は主文字起こしとiPhone参考文字起こしを同じ発言として扱います。片方の表記だけで誤りと判断しません。"
    "段落別の出典の録音時刻を使い、連続した語りで会話や出来事の順が不要に逆転していたら要修正とします。"
    "本人らしい比較・留保・言い回しが落ちたときも、出典の語句と時刻を根拠に挙げてください。"
    "場面の有無とは別に、元の動詞と本文の動詞、会話の返しと本文の返し、結びを一つずつ照合します。"
    "意味が通る本人の言葉が同義語に置き換わっていたら、元の語と置換後の語を示して戻す案を出します。"

    "本文の核になる語りが通し再生の範囲外にある場合は、必要な音声の時刻を改良方針に挙げてください。"
    "自然な質問・相づちや細かな口語の整理は許容します。"
    "不一致を指摘するときは、本文の具体的な語句と対応する発言の要点を理由に入れてください。"
    "元発言から本文の方向にも照合してください。場面を支える行動・会話・数字・理由が"
    "同じ主題の一般的な言葉に置き換わって失われていたら要修正です。"
    "提示外のことは推測しません。人名・年・話者の断定はしません。"
    "本文で具体的に問題を指摘できるなら要修正、資料が足りなければ判定保留、"
    "それ以外は掲載候補。断定的な保証やお世辞は不要です。"
    "JSONだけ返してください。"
    '{"result":"掲載候補 または 要修正 または 判定保留","reason":"具体的な理由を日本語で80字以内","improvement":"原稿に即した改良方針。良稿なら何を活かすか","proposal":{"title":"改良見出し","paragraphs":["元の段落と同じ数で改稿。改良不要ならproposalを省略"]}}'
)
BOOK_ASSESS = (
    "有料の日本語回想BOOKの全体を、テーマ構成、話の重複、見出しの並びから点検してください。"
    "一覧や抜粋から確認できる範囲で、読者に分かりづらい箇所を具体的に挙げてください。"
    'JSONだけ返してください。{"result":"掲載候補 または 要修正 または 判定保留","reason":"日本語で120字以内","improvement":"そのまま編集に使える具体的な改良方針"}'
)


RECHECK = PRESERVE_NARRATOR_VOICE + PRESERVE_NARRATIVE_ORDER + (
    "改稿後の回想を、本人の元発言の抜粋に照らして再点検してください。見出しの一致、文章の流れ、"
    "付け足した事実や断定と、抜けた具体的な出来事・行動・会話・金額を確認します。判断の根拠が抜粋にない場合は判定保留。"
    "先に元発言の理由・願い・留保を確認し、本文に同じ対象、強さ、つながりが残っているか一件ずつ照合します。"
    "本人の特徴的な語句や数字の強調・留保の抜け、連続した語りの不必要な順序変更も確認してください。"
    "同義語への変更で本人の動詞・返し・結びが失われていないかを、場面の収録有無とは別に確認します。"

    "本文の大事な場面が通し再生から抜けている場合も、元の発言と時刻を添えてください。"
    "JSONだけを返してください。"
    '{"result":"掲載候補 または 要修正 または 判定保留","reason":"具体的な根拠を60字以内",'
    '"improvement":"必要なら残った修正方針を60字以内"}'
)


def excerpts(material):
    """Keep source-led claims even when their words no longer appear in the draft."""
    entries = []
    for entry in material["段落別の資料"]:
        text = entry["本文"]
        chars = re.sub(r"[\W_]", "", text)
        terms = {chars[i:i + 2] for i in range(len(chars) - 1)}
        sources = entry["本人の元発言"]
        def overlap(source):
            return sum(term in source["発言"] for term in terms)

        ranked = sorted(range(len(sources)), key=lambda i: overlap(sources[i]), reverse=True)
        claimed = {index for _, _, _, window in cue_windows(sources) for index in window}
        chosen = sorted(claimed | set(ranked[:6]))
        entries.append({"本文": text, "本人の元発言": [sources[i] for i in chosen]})
    return {**material, "段落別の資料": entries}


def fingerprint(value):
    return signature(json.dumps(value, ensure_ascii=False, sort_keys=True).encode())


def editorial_fingerprint(work):
    return fingerprint([work["draft"], work.get("editorialInputRevision", 0)])


def decision(value, limit):
    if isinstance(value, dict) and value.get("result") in {"掲載候補", "要修正", "判定保留"}:
        reason = value.get("reason")
        if isinstance(reason, str) and reason.strip() and not re.fullmatch(r"(?:日本語で)?[0-9０-９]+字以内[。．]?", reason.strip()):
            review = {"result": value["result"], "reason": reason.strip()[:limit]}
            if isinstance(value.get("improvement"), str):
                review["improvement"] = value["improvement"].strip()[:220]
            proposed = value.get("proposal")
            if isinstance(proposed, dict) and isinstance(proposed.get("title"), str):
                review["proposal"] = {"title": proposed["title"].strip(), "paragraphs": proposed.get("paragraphs")}
            return review
    return {"result": "判定保留", "reason": "校閲結果を取得できませんでした。再点検の対象です。"}


def story_material(work, story, original_rows):
    by_id = {row["id"]: row for row in work["draft"].get("coverage", [])}
    from interview_reference_terms import editor_text
    from interview_story_context import listening_spans

    playback = listening_spans(story)
    entries = []
    for paragraph in paragraphs(story):
        rows = [by_id[key] for key in paragraph["sourceIds"] if key in by_id
                and by_id[key]["speaker"] == "narrator"]
        sources = []
        for row in sorted(rows, key=lambda item: (item["part"], item["start"])):
            source = {"発言": editor_text(row), "音源": row["part"], "秒": row["start"], "終秒": row["end"]}
            if not any(zone["part"] == row["part"] and zone["start"] < row["end"]
                       and row["start"] < zone["end"] for zone in playback):
                source["音声"] = "通し再生の範囲外"
            original = original_rows.get(row["id"], {})
            if (original.get("start") == row["start"] and original.get("end") == row["end"]
                    and not row.get("confirmedNames")
                    and editor_text(original) == source["発言"]
                    and original.get("iphone") and original.get("agreement", 0) >= .65
                    and original["iphone"] != source["発言"]):
                source["iPhone参考"] = original["iphone"]
            sources.append(source)
        entries.append({"本文": paragraph["body"], "本人の元発言": sources})
    material = {"テーマ": story["theme"], "見出し": story["title"], "段落別の資料": entries}
    if story.get("questionIds"):
        from interview_story_context import question_runs

        chosen = set(story["questionIds"])
        material["見出しの参考にした実際の質問"] = [q["text"] for q in question_runs(by_id.values()) if q["id"] in chosen]
    return material


def summarize_scope(stories, assessments, label):
    issues = [(story, assessments[story["id"]]) for story in stories
              if assessments[story["id"]]["result"] != "掲載候補"]
    ready = len(stories) - len(issues)
    reason = f"{label}の{len(stories)}話を点検し、{ready}話が入稿可。"
    if not issues:
        return {"result": "掲載候補", "reason": reason, "improvement": "見出しの並びと本編の流れを維持する。"}
    result = "要修正" if any(review["result"] == "要修正" for _, review in issues) else "判定保留"
    story, review = issues[0]
    return {"result": result, "reason": f'{reason}「{story["title"]}」など{len(issues)}話に確認が残る。',
            "improvement": review.get("improvement") or review["reason"]}


def original_transcript_rows(case):
    options = read(case / "options.json", {})
    if options.get("transcriptGateRevision"):
        from interview_transcript_gate import handoff

        snapshot = handoff(case, options["transcriptGateRevision"])
        return {row["id"]: row for row in snapshot["rows"] if row["speaker"] == "narrator"}
    return {row["id"]: row for path in case.glob("transcript-*.json")
            for row in read(path, {}).get("segments", [])}


def source_review(material):
    from interview_polish_review import MEANING, classify_claim, hearing_flags

    items = [{**item, "category": classify_claim(item, material)} for item in source_claims(material)]
    hearing = hearing_flags(material)
    if any(not item["retained"] and item["category"] == MEANING for item in items):
        return {"result": "要修正", "reason": "本人の理由・願い・留保に、意味や意志が変わる可能性のある差分が残っています。",
                "improvement": "本人の言葉と前後のつながりを確認し、本文に戻すか編集理由を記録してください。",
                "sourceClaims": items, "hearing": hearing}
    if any(item["required"] for item in hearing):
        return {"result": "判定保留", "reason": "中心となる本人の発言に、聞き取りや表記を原音で確かめたい語があります。",
                "improvement": "該当音声を確認し、残す語を確定してください。",
                "sourceClaims": items, "hearing": hearing}
    return None


def reading_material(material):
    return {**material, "段落別の資料": [
        {**block, "本人の元発言": [{k: v for k, v in row.items() if k != "終秒"}
                                  for row in block["本人の元発言"]]}
        for block in material["段落別の資料"]
    ]}


def review_inputs(work, stories, materials):
    return {story["id"]: fingerprint([story, reading_material(materials[story["id"]]),
                                      work.get("chiefDecisions", {}).get(story["id"])])
            for story in stories}


def carry_story_reviews(previous, inputs, retry=False):
    return {key: result for key, result in previous.get("stories", {}).items()
            if key in inputs and inputs[key] == previous.get("storyInputs", {}).get(key)
            and (not retry or result["result"] == "掲載候補")}


def queue_report(case, work, previous_work=None):
    previous = read(case / REPORT, {})
    rows = original_transcript_rows(case)
    stories = [story for story in work["draft"]["stories"] if story["include"]]
    inputs = review_inputs(work, stories, {s["id"]: story_material(work, s, rows) for s in stories})
    baseline = previous_work or work
    if not previous.get("storyInputs") and previous.get("draftHash") == editorial_fingerprint(baseline):
        # Reports from before per-story tracking are tied to the exact saved manuscript.
        before = [story for story in baseline["draft"]["stories"] if story["include"]]
        previous["storyInputs"] = review_inputs(baseline, before, {
            s["id"]: story_material(baseline, s, rows) for s in before})
    assessments = carry_story_reviews(previous, inputs, retry=previous_work is None)
    waiting = [key for key in inputs if key not in assessments]
    order = list(dict.fromkeys(previous.get("pendingOrder", []) + waiting))
    active = previous.get("activeStory")
    return {"pendingOrder": [key for key in order if key in waiting],
            "activeStory": active if active in waiting and previous.get("storyInputs", {}).get(active) == inputs[active] else None,
            "baseHash": work["baseHash"], "version": work["version"],
            "draftHash": editorial_fingerprint(work), "status": "queued",
            "number": previous.get("number", 0), "done": len(assessments), "total": len(stories),
            "storyInputs": inputs, "stories": assessments,
            "decisions": [item for item in previous.get("decisions", [])
                          if item["storyId"] in assessments
                          and work.get("chiefDecisions", {}).get(item["storyId"]) !=
                          fingerprint(next(s for s in stories if s["id"] == item["storyId"]))]}


def assess(case, models, expected=None, ask=None, task=None, output=None):
    from interview_test_editor import load_editor

    from interview_chief_review import SEED, accepted_reviews
    from interview_test_worker import current_book_theme

    work = task["work"] if task else load_workspace(case)
    editorial_seed = read(case / SEED, {})
    snapshot = {"baseHash": work["baseHash"], "version": work["version"]}
    if expected and any(snapshot[key] != expected[key] for key in snapshot):
        raise ValueError("原稿が更新されたため、最新版で再点検してください。")
    previous = task["report"] if task else read(case / REPORT, {})
    stories = [story for story in work["draft"]["stories"] if story.get("include")]
    original_rows = original_transcript_rows(case)
    materials = {s["id"]: story_material(work, s, original_rows) for s in stories}
    inputs = review_inputs(work, stories, materials)
    carried = carry_story_reviews(previous, inputs)
    run = {**snapshot, "storyHashes": {s["id"]: fingerprint(s) for s in stories},
           "storyInputs": inputs, "status": "running", "number": previous.get("number", 0) + 1,
           "done": len(carried), "total": len(stories), "stories": carried, "draftHash": editorial_fingerprint(work),
           "decisions": previous.get("decisions", []),
           "method": "原稿と対応する文字起こしを使った自動校閲"}
    destination = output or case / REPORT

    def save(status):
        run["status"] = status
        write(destination, run)

    save("running")

    try:
        # Load the model only when the exact source-backed assessment is missing.
        def model():
            nonlocal ask
            if ask is None:
                ask = load_editor(models)
            return ask

        cache = read(case / CACHE, {})
        targets = [story for story in stories if story["id"] == previous.get("activeStory")] if task else stories
        for start in range(0, len(targets), 3):
            pending = []
            for story in targets[start:start+3]:
                if story["id"] in run["stories"]:
                    continue
                data = materials[story["id"]]
                if source_check := source_review(data):
                    from interview_source_polish import polish_story

                    polished = polish_story(story, data)
                    if polished["edits"] and len(polished["paragraphs"]) == len(story.get("paragraphs", [])):
                        source_check["proposal"] = {"title": story["title"], "paragraphs": polished["paragraphs"]}
                    run["stories"][story["id"]] = source_check
                    continue
                curated = editorial_seed.get("stories", {}).get(story["id"], {})
                legacy = {**data, "段落別の資料": [
                    {**block, "本人の元発言": [{k: v for k, v in source.items() if k not in {"音源", "秒", "終秒", "音声"}}
                                          for source in block["本人の元発言"]]}
                    for block in data["段落別の資料"]]}
                if curated.get("material") in {fingerprint(reading_material(data)), fingerprint(legacy)}:
                    run["stories"][story["id"]] = curated["assessment"]
                    continue
                if not all(part["本人の元発言"] for part in data["段落別の資料"]):
                    run["stories"][story["id"]] = {"result": "判定保留", "reason": "本人の発言との対応を確認できない段落があります。"}
                    continue
                checking_change = bool(work.get("chiefLastChange"))
                instruction = RECHECK if checking_change else ASSESS
                payload = excerpts(reading_material(data)) if checking_change else reading_material(data)
                if len(json.dumps(payload, ensure_ascii=False)) > 7200:
                    run["stories"][story["id"]] = {"result": "判定保留", "reason": "原稿と元発言が長いため、段落単位での確認が必要です。"}
                    continue
                key = fingerprint([instruction, getattr(model(), "model_name", "test"), payload])
                if key in cache:
                    run["stories"][story["id"]] = cache[key]
                else:
                    pending.append((story["id"], key, (instruction, payload, 230 if checking_change else 540)))
            requests = [request for _, _, request in pending]
            if requests:
                answers = ask.batch(requests) if hasattr(ask, "batch") else [ask(*request) for request in requests]
                for (id_, key, _), answer in zip(pending, answers):
                    result = decision(answer, 100)
                    if answer is not None and result["reason"] != "校閲結果を取得できませんでした。再点検の対象です。":
                        cache[key] = result
                    run["stories"][id_] = result
                write(case / CACHE, cache)
            run["done"] = len(run["stories"])
            save("running")
        from interview_story_scores import score_stories

        score_stories(case, targets, materials, inputs, model)
        for story in stories:
            if story["id"] not in run["stories"]:
                continue
            recorded = editorial_seed.get("details", {}).get(story["id"], [])
            missing = [item["label"] for item in recorded
                       if item["sourceId"] in story["sourceIds"]
                       and original_rows.get(item["sourceId"], {}).get("text") == item["sourceText"]
                       and not all(any(form in story["body"] for form in forms) for forms in item["forms"])]
            if missing:
                previous_assessment = run["stories"][story["id"]]
                run["stories"][story["id"]] = {**previous_assessment, "result": "要修正",
                    "reason": "本文から抜けた具体的な語り　" + "、".join(missing),
                    "improvement": "元発言の確かさを保ちながら、抜けた場面や数字を本文に戻す。"}
        groups = {}
        for story in stories:
            groups.setdefault(current_book_theme(story["theme"]), []).append(story)
        run["decisions"] = [item for item in editorial_seed.get("decisions", [])
                            if any(story["id"] == item["storyId"] for story in stories)]
        for item in run["decisions"]:
            story = next(story for story in stories if story["id"] == item["storyId"])
            if (story["id"] in run["stories"]
                    and work.get("chiefDecisions", {}).get(story["id"]) == fingerprint(story)):
                current = run["stories"][story["id"]]
                if current["result"] == "判定保留":
                    run["stories"][story["id"]] = {**current, "result": "掲載候補",
                                                   "reason": "収録の可否を担当者が確認しました。"}
        run["structurePlans"] = editorial_seed.get("structurePlans", [])
        if stories and len(run["stories"]) == len(stories):
            run["themes"] = {}
            effective = accepted_reviews(work, run["stories"])
            outline = []
            for theme, members in groups.items():
                entries = [{"見出し": s["title"], "冒頭と結び": s["body"][:150] + "… " + s["body"][-100:],
                            "判定": run["stories"][s["id"]]["result"]} for s in members]
                seed = editorial_seed.get("themes", {}).get(theme, {})
                if seed.get("members") == fingerprint(members) and not any(
                    effective[s["id"]].get("acceptedByEditor") for s in members
                ):
                    assessment = seed["assessment"]
                elif work.get("chiefLastChange"):
                    assessment = summarize_scope(members, effective, "このテーマ")
                else:
                    assessment = decision(model()(BOOK_ASSESS,
                        {"点検対象": "一つのテーマ内の順番と主題", "テーマ": theme, "各話": entries}, 220), 200)
                run["themes"][theme] = assessment
                outline.append({"テーマ": theme, "テーマの判定": assessment,
                                "各話": [{"見出し": s["title"], "判定": run["stories"][s["id"]]["result"],
                                         "要点": s["body"][:105]} for s in members]})
            if editorial_seed.get("initial") == editorial_fingerprint(work):
                run["book"] = editorial_seed["book"]
            elif work.get("chiefLastChange"):
                run["book"] = summarize_scope(stories, effective, f"BOOK全体（{len(groups)}テーマ）")
            else:
                run["book"] = decision(model()(BOOK_ASSESS, {"章と各話": outline}, 270), 200)
            save("complete")
        else:
            save("queued" if task and targets else "failed")
    except Exception:
        save("failed")
        raise
    return run


if __name__ == "__main__":
    if len(sys.argv) == 6 and sys.argv[3] == "--task":
        assess(Path(sys.argv[1]), Path(sys.argv[2]), task=read(Path(sys.argv[4])), output=Path(sys.argv[5]))
    else:
        assess(Path(sys.argv[1]), Path(sys.argv[2]), json.loads(sys.argv[3]) if len(sys.argv)>3 else None)
