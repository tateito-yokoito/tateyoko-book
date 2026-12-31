"""Manuscript proposals for the private TEST editorial workspace."""
from collections import Counter
import copy

from interview_quality_review import paragraphs, read, write, WORKING, clear_human, invalidate
from interview_test_worker import current_book_theme

SEED = "chief-editorial-assessments.json"
ACTIONS = {"chief-apply", "chief-decide", "chief-undo", "chief-interview", "chief-accept", "chief-confirm-sources", "chief-omit-opening", "chief-book-chat", "chief-story-chat"}


def accepted_reviews(work, assessments):
    from interview_editorial_round import fingerprint

    accepted = work.get("chiefAccepted", {})
    return {story["id"]: ({"result": "掲載候補", "reason": "担当者が本文を確認し、今の原稿で進めると判断しました。",
                           "acceptedByEditor": True}
                          if accepted.get(story["id"]) == fingerprint(story) else assessments[story["id"]])
            for story in work["draft"]["stories"] if story["include"] and story["id"] in assessments}



def sections(work, report, questions):
    from interview_editorial_round import fingerprint

    draft = work["draft"]
    records = {s["id"]: s for s in draft["stories"] if s["include"]}
    raw = report.get("stories", {})
    assessments = accepted_reviews(work, raw)
    decisions = [item for item in report.get("decisions", [])
                 if item["storyId"] in records
                 and work.get("chiefDecisions", {}).get(item["storyId"]) != fingerprint(records[item["storyId"]])]
    stories, proposals = {}, {}
    for key, story in records.items():
        review = assessments.get(key, {})
        blocks = [p["body"] for p in paragraphs(story)]
        proposal = review.get("proposal") or {}
        proposed = proposal.get("paragraphs")
        if not isinstance(proposed, list) or len(proposed) != len(blocks) or not all(isinstance(p, str) for p in proposed):
            proposed = blocks
        title = proposal.get("title") or story["title"]
        guidance = review.get("improvement") or (
            "見出しと本文の主題を保ち、この語りを活かす。" if review.get("result") == "掲載候補"
            else "元発言と照らし合わせて、見出しと本文を整える。")
        candidates = []
        if review.get("result") == "要修正" and not any(d["storyId"] == key for d in decisions):
            candidates.append(key)
            proposals[key] = {"id": key, "storyId": key, "label": guidance, "title": title,
                              "paragraphs": proposed, "before": blocks, "beforeTitle": story["title"]}
        stories[key] = {"improvement": guidance, "proposals": candidates,
                        "manual": {"id": f"edit-{key}", "storyId": key, "label": guidance,
                                   "title": story["title"], "paragraphs": blocks, "before": blocks,
                                   "beforeTitle": story["title"]},
                        "applicable": review.get("result") == "掲載候補",
                        "acceptedByEditor": work.get("chiefAccepted", {}).get(key) == fingerprint(story),
                        "canAccept": raw.get(key, {}).get("result") in {"要修正", "判定保留"} and not review.get("acceptedByEditor")}
    for plan in report.get("structurePlans", []):
        key = plan["storyId"]
        if plan.get("beforeStory"):
            anchor = records.get(plan["beforeStory"])
            if (key in records and anchor
                    and current_book_theme(records[key]["theme"]) == current_book_theme(anchor["theme"])
                    and list(records).index(key) != list(records).index(anchor["id"]) - 1):
                proposals[plan["id"]] = plan
                stories[key]["proposals"].append(plan["id"])
            continue
        if key not in records or plan.get("into") not in records:
            continue
        destination = records[plan["into"]]
        if plan.get("sourceFingerprint") != fingerprint([records[key], destination]):
            continue
        if current_book_theme(destination["theme"]) != current_book_theme(records[key]["theme"]):
            continue
        blocks = [p["body"] for p in paragraphs(destination)]
        proposed = plan["paragraphs"]
        if len(proposed) != len(blocks) + len(paragraphs(records[key])):
            continue
        proposals[plan["id"]] = {**plan, "title": destination["title"], "beforeTitle": destination["title"],
                                 "before": blocks, "paragraphs": proposed}
        stories[key]["proposals"] = [plan["id"], *stories[key]["proposals"]]
    groups = {}
    for key, story in records.items():
        groups.setdefault(current_book_theme(story["theme"]), []).append(key)
    themes = []
    counts = Counter()
    for theme, keys in groups.items():
        needs_decision = sum(d["storyId"] in keys for d in decisions)
        ready = sum(stories[key]["applicable"] for key in keys)
        counts["ready"] += ready
        counts["decision"] += needs_decision
        ids = list(dict.fromkeys(pid for key in keys for pid in stories[key]["proposals"]))
        theme_review = report.get("themes", {}).get(theme, {})
        status = ("要改稿" if ids or theme_review.get("result") == "要修正" else "判断待ち" if needs_decision
                  else "入稿可" if ready == len(keys) and theme_review.get("result") == "掲載候補" else "再点検が必要")
        themes.append({"theme": theme, "status": status, "count": len(keys), "ready": ready,
                       "reason": theme_review.get("reason") or f"本文と見出しを照合し、{ready}／{len(keys)}話が入稿可。",
                       "improvement": theme_review.get("improvement") or (
                           "各話の改良案を反映し、テーマ内の重複と流れを再点検する。" if ids else "各話の順番と主題を維持する。"),
                       "proposals": ids})
    book = report.get("book") or {}
    status = ("要改稿" if proposals or book.get("result") == "要修正" else "判断待ち" if decisions or questions
              else "入稿可" if records and all(theme["status"] == "入稿可" for theme in themes)
                              and book.get("result") == "掲載候補" else "再点検が必要")
    return {"book": {"status": status, "reason": book.get("reason", ""),
                     "improvement": book.get("improvement") or "各テーマを通読し、同じ出来事の重複と各章の役割を確認する。",
                     "proposals": list(proposals)},
            "themes": themes, "stories": stories, "proposals": proposals, "decisions": decisions,
            "ready": counts["ready"], "lastChange": work.get("chiefLastChange"),
            "undo": bool(work.get("chiefUndo"))}


def apply(console, work, phases, data):
    from interview_editorial_round import REPORT, editorial_fingerprint, fingerprint
    from interview_test_editor import contains_editing_instructions, source_spans

    if not console.transcript_confirmation or read(console.case / "test-book.json", {}).get("confirmed"):
        raise ValueError("編集長レビューで改稿できるTEST原稿を開いてください。")
    if (console.case / "proposed-review.json").exists():
        raise ValueError("原稿の再生成案を先に確認してください。")
    action = data["action"]
    previous_work = copy.deepcopy(work)
    if action == "chief-undo":
        undo = work.pop("chiefUndo", None)
        if not undo or undo["appliedTo"] != editorial_fingerprint(work):
            raise ValueError("直前の改稿に戻せる状態を確認してください。")
        work["draft"] = undo["draft"]
        work["chiefDecisions"] = undo["decisions"]
        for key in ("episodeLedger", "voiceComparison", "chiefAccepted", "narrativeAudit", "episodeConfirmations", "bookChatApplied", "storyChatApplied"):
            if key in undo:
                if undo[key] is None:
                    work.pop(key, None)
                else:
                    work[key] = undo[key]
        label = "直前の改稿を元に戻しました"
    else:
        report = read(console.case / REPORT, {})
        if report.get("draftHash") != editorial_fingerprint(work):
            raise ValueError("最新版で再点検してから操作してください。")
        review = sections(work, report, [])
        stories = {s["id"]: s for s in work["draft"]["stories"] if s["include"]}
        # Snapshot before touching any paragraph or source linkage.
        undo = {"draft": copy.deepcopy(work["draft"]), "decisions": dict(work.get("chiefDecisions", {})),
                "voiceComparison": copy.deepcopy(work.get("voiceComparison")),
                "episodeLedger": copy.deepcopy(work.get("episodeLedger")),
                "chiefAccepted": dict(work.get("chiefAccepted", {})),
                "episodeConfirmations": copy.deepcopy(work.get("episodeConfirmations", {})),
                "bookChatApplied": copy.deepcopy(work.get("bookChatApplied", {})),
                "storyChatApplied": copy.deepcopy(work.get("storyChatApplied", {}))}
        if action == "chief-book-chat":
            from interview_book_chat import apply_checked_proposal

            label = apply_checked_proposal(console, work, data)
        elif action == "chief-story-chat":
            from interview_story_chat import apply_chat_proposal

            label = apply_chat_proposal(console, work, data)
        elif action == "chief-omit-opening":
            from interview_episode_ledger import audited_items, story_items

            story = stories.get(data.get("storyId"))
            reason = data.get("reason")
            if not story or not isinstance(reason, str) or not 1 <= len(reason.strip()) <= 240:
                raise ValueError("見送る理由を240文字以内で入力してください。")
            item = next((item for item in audited_items(work).get(story["id"], [])
                         if item.get("openingContext") and item["status"] == "pending"
                         and item["confirmationId"] == data.get("confirmation")), None)
            if not item:
                raise ValueError("原稿が更新されました。最新版で冒頭の答えを確認してください。")
            omission = {key: item[key] for key in ("kind", "label", "sourceIds", "question", "openingContext")}
            omission.update(status="omitted", reason=reason.strip())
            work.setdefault("episodeLedger", {})[story["id"]] = story_items(work, story) + [omission]
            label = f'「{story["title"]}」の冒頭の答えを見送る理由を記録しました'
        elif action == "chief-confirm-sources":
            from interview_episode_ledger import audited_items

            story_id = data.get("storyId")
            submitted = data.get("confirmations")
            story = stories.get(story_id) if isinstance(story_id, str) else None
            pending = [item["confirmationId"] for item in audited_items(work).get(story_id, [])
                       if item["status"] == "pending" and not item.get("openingContext")] if story else []
            if not pending or submitted != pending:
                raise ValueError("最新版で出典の確認箇所を選び直してください。")
            confirmed = work.setdefault("episodeConfirmations", {})
            confirmed[story_id] = list(dict.fromkeys(confirmed.get(story_id, []) + pending))
            assessment = report.get("stories", {}).get(story_id, {})
            if assessment.get("result") in {"判定保留", "掲載候補"}:
                work.setdefault("chiefAccepted", {})[story_id] = fingerprint(story)
            label = f'「{story["title"]}」の出典確認を記録しました'
        elif action == "chief-accept":
            story = stories.get(data.get("storyId"))
            if not story:
                raise ValueError("確認する話を選び直してください。")
            if submitted := data.get("confirmations"):
                from interview_episode_ledger import audited_items

                pending = [item["confirmationId"] for item in audited_items(work).get(story["id"], [])
                           if item["status"] == "pending" and not item.get("openingContext")]
                if submitted != pending:
                    raise ValueError("最新版で出典の確認箇所を選び直してください。")
                recorded = work.setdefault("episodeConfirmations", {})
                recorded[story["id"]] = list(dict.fromkeys(recorded.get(story["id"], []) + pending))
            work.setdefault("chiefAccepted", {})[story["id"]] = fingerprint(story)
            label = f'「{story["title"]}」は今の原稿で進めると記録しました'
        elif action == "chief-interview":
            from interview_story_context import edit_context

            story = stories.get(data.get("storyId"))
            if not story:
                raise ValueError("話を選び直してください。")
            previous_fingerprint = fingerprint(story)
            edit_context(story, data, work["draft"].get("coverage", []), console.sources)
            # An existing manuscript decision still applies to the unchanged body.
            if work.get("chiefDecisions", {}).get(story["id"]) == previous_fingerprint:
                work["chiefDecisions"][story["id"]] = fingerprint(story)
            label = f'「{story["title"]}」の質問と収録音声を保存しました'
        elif action == "chief-decide":
            item = next((d for d in review["decisions"] if d["storyId"] == data.get("storyId")), None)
            if not item or data.get("decision") not in {"include", "hold"}:
                raise ValueError("収録の判断を選び直してください。")
            story = stories[item["storyId"]]
            if data["decision"] == "hold":
                exclude_story(work["draft"], story, "担当者が今回の収録を見送った")
            else:
                work.setdefault("chiefDecisions", {})[story["id"]] = fingerprint(story)
            label = f'「{story["title"]}」の収録判断を記録しました'
        else:
            proposal_id = data.get("proposal")
            if not isinstance(proposal_id, str):
                raise ValueError("改良案を選び直してください。")
            plan = review["proposals"].get(proposal_id)
            if not plan and proposal_id.startswith("edit-"):
                plan = review["stories"].get(proposal_id[5:], {}).get("manual")
            if not plan:
                raise ValueError("改良案を選び直してください。")
            story = stories[plan.get("into") or plan["storyId"]]
            if plan.get("beforeStory"):
                ordered = work["draft"]["stories"]
                ordered.remove(story)
                anchor = stories[plan["beforeStory"]]
                ordered.insert(ordered.index(anchor), story)
                label = f'「{story["title"]}」の掲載順を変更しました'
            else:
                old_body = story["body"]
                label = rewrite(work["draft"], story, stories, plan, data,
                                contains_editing_instructions, source_spans)
                if old_body != story["body"]:
                    work.setdefault("voiceComparison", {})[story["id"]] = {
                        "before": old_body, "after": story["body"]
                    }
    clear_human(work, phases, "extract")
    invalidate(work, "extract")
    work["editorialInputRevision"] = work.get("editorialInputRevision", 0) + 1
    if action != "chief-undo":
        work["chiefUndo"] = {**undo, "appliedTo": editorial_fingerprint(work)}
    work["chiefLastChange"] = label
    work["version"] += 1
    write(console.case / WORKING, work)
    console.run_editorial_round(work, previous_work)


def rewrite(draft, story, stories, plan, data, contains_editing_instructions, source_spans):
    merged = stories[plan["storyId"]] if plan.get("into") else None
    old = paragraphs(story) + (paragraphs(merged) if merged else [])
    title, blocks = data.get("title"), data.get("paragraphs")
    if (not isinstance(title, str) or not 4 <= len(title.strip()) <= 30 or "\n" in title
            or not isinstance(blocks, list) or len(blocks) != len(old)
            or not all(isinstance(b, str) and len(b) <= 3200
                       and not contains_editing_instructions(b) for b in blocks)
            or not any(b.strip() for b in blocks)):
        raise ValueError("見出し（4〜30文字）と改稿本文を確認してください。")
    if not merged and title.strip() == story["title"] and [b.strip() for b in blocks] == [p["body"] for p in old]:
        raise ValueError("変更後の見出しか本文を入力してください。")
    story["title"] = title.strip()
    story["paragraphs"] = [{**p, "body": b.strip(), "check": [] if b.strip() != p["body"] else p.get("check", [])}
                           for p, b in zip(old, blocks) if b.strip()]
    story["body"] = "\n\n".join(p["body"] for p in story["paragraphs"])
    story["sourceIds"] = list(dict.fromkeys(i for p in story["paragraphs"] for i in p["sourceIds"]))
    source_ids = set(story["sourceIds"])
    coverage = draft["coverage"]
    story["spans"] = source_spans([row for row in coverage if row["id"] in source_ids])
    if merged:
        story["questionIds"] = list(dict.fromkeys(story.get("questionIds", []) + merged.get("questionIds", [])))
        story.pop("listeningSpans", None)
        exclude_story(draft, merged, "重複する語りを別の話へ統合")
    for row in coverage:
        links = row["storyIds"]
        if row["id"] in source_ids and story["id"] not in links:
            links.append(story["id"])
            row.update(status="included", reason="改稿の本文と対応")
        elif row["id"] not in source_ids and story["id"] in links:
            links.remove(story["id"])
            if not links:
                row.update(status="context", reason="改稿で本文から外した発言")
    return f'「{story["title"]}」を改稿しました'


def exclude_story(draft, story, reason):
    story["include"] = False
    for row in draft["coverage"]:
        if story["id"] in row["storyIds"]:
            row["storyIds"].remove(story["id"])
            if not row["storyIds"]:
                row.update(status="context", reason=reason)
