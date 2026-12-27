"""Review episode-level manuscript coverage independently of audio spans."""
from collections import defaultdict

KINDS = {"episode", "conversation", "number"}
STATUSES = {"retained", "moved", "omitted", "pending"}


def inventory_points(value, rows):
    from interview_reference_terms import editor_text

    source = {row["id"]: editor_text(row) for row in rows if row["speaker"] == "narrator"}
    if not isinstance(value, list):
        return []
    result = []
    for item in value[:36]:
        if not isinstance(item, dict):
            continue
        label, kind, keys = item.get("label"), item.get("kind"), item.get("sourceIds")
        if (isinstance(label, str) and label.strip() and isinstance(kind, str) and kind in KINDS
                and isinstance(keys, list) and keys
                and all(isinstance(key, str) and key in source for key in keys)):
            point = {"unit": len(result)+1, "label": label.strip()[:120], "kind": kind,
                     "sourceIds": list(dict.fromkeys(keys))}
            quote = item.get("voiceQuote")
            if isinstance(quote, str) and 2 <= len(quote.strip()) <= 80 and any(
                quote.strip() in source[key] for key in keys
            ):
                point["voiceQuote"] = quote.strip()
            result.append(point)
    return result


def generated_points(result, rows, body, inventory=None):
    """Validate the model's source IDs and literal evidence before keeping its ledger."""
    values = result.get("episodeLedger") if isinstance(result, dict) else None
    ids = {row["id"] for row in rows if row["speaker"] == "narrator"}
    if not isinstance(values, list):
        values = []
    if inventory is not None:
        decisions = {v["unit"]: v for v in values if isinstance(v, dict) and type(v.get("unit")) is int}
        values = [{**decisions.get(point["unit"], {}), **point, "voiceQuote": point.get("voiceQuote")} for point in inventory]
    points = []
    for item in values[:36]:
        if not isinstance(item, dict):
            continue
        label, kind, keys = item.get("label"), item.get("kind"), item.get("sourceIds")
        if (not isinstance(label, str) or not label.strip() or not isinstance(kind, str) or kind not in KINDS
                or not isinstance(keys, list) or not keys
                or any(not isinstance(key, str) or key not in ids for key in keys)):
            continue
        excerpt, reason = item.get("evidence"), item.get("reason")
        valid_evidence = isinstance(excerpt, str) and bool(excerpt.strip()) and excerpt in body
        status = item.get("status")
        if status == "retained" and valid_evidence:
            evidence, reason = excerpt, "本文の該当箇所を照合"
        elif (status == "omitted" and item.get("reasonCode") == "duplicate"
              and valid_evidence and isinstance(reason, str) and reason.strip()):
            # Only a duplicate with a traceable surviving passage is resolved by AI.
            evidence = excerpt
        else:
            status, evidence, reason = "pending", "", "元発言を残す形を再点検。掲載範囲の判断は担当者が行う。"
        point = {"label": label.strip()[:120], "kind": kind, "sourceIds": list(dict.fromkeys(keys)),
                 "status": status, "evidence": evidence, "reason": reason.strip()[:240]}
        quote = item.get("voiceQuote") if inventory is not None else None
        if quote:
            point["voiceQuote"] = quote
            if quote not in body:
                point.update(status="pending", evidence="", reason=f"本人の表現「{quote}」を本文に戻せるか再点検。")
        points.append(point)
    if not points and ids:
        points.append({"label": "場面・会話・数字の抽出結果を再点検", "kind": "episode",
                       "sourceIds": [row["id"] for row in rows if row["id"] in ids],
                       "status": "pending", "evidence": "", "reason": "エピソードごとの照合結果を取得できませんでした。"})
    return points


def story_items(work, story):
    items = work.get("episodeLedger", {}).get(story["id"])
    if items is not None:
        return items
    return [item for block in story.get("paragraphs", []) for item in block.get("episodeLedger", [])]


def audited_items(work):
    """Block stale or invalid dispositions instead of inferring that a source link implies inclusion."""
    from interview_editorial_round import fingerprint
    from interview_story_context import opening_answer, question_runs

    stories = {story["id"]: story for story in work["draft"]["stories"] if story.get("include")}
    confirmations = work.get("episodeConfirmations", {})
    coverage = work["draft"].get("coverage", [])
    source_rows = {row["id"]: row for row in coverage if row["speaker"] == "narrator"}
    questions = question_runs(coverage)
    sections = {}
    for story_id, story in stories.items():
        checked = []
        for item in story_items(work, story):
            status = item["status"]
            target = item.get("destination", story_id) if status in {"retained", "moved"} else None
            destination = stories.get(target)
            keys = item["sourceIds"]
            binding = bool(keys) and all(key in source_rows for key in keys)
            reason = item["reason"]
            duplicate = status == "omitted" and bool(item.get("evidence"))
            if duplicate:
                destination = story
            if status not in STATUSES or not reason.strip() or not binding or (
                (status in {"retained", "moved"} or duplicate) and (not destination or not item.get("evidence")
                     or not any(item["evidence"] in p["body"] and set(keys).intersection(p["sourceIds"])
                                for p in destination["paragraphs"]))
            ):
                status = "pending"
                reason = "出典または対応する本文が変わりました。照合し直してください。"
            quote = item.get("voiceQuote")
            if quote and destination and not any(quote in p["body"] and set(keys).intersection(p["sourceIds"])
                                                  for p in destination["paragraphs"]):
                status = "pending"
                reason = f"本人の表現「{quote}」を本文に戻せるか再点検。"
            clips = [{key: source_rows[id_][key] for key in ("id", "text", "part", "start", "end")}
                     for id_ in keys if id_ in source_rows]
            audited = {**item, "status": status, "reason": reason, "clips": clips,
                       "destinationTitle": destination["title"] if destination else None}
            if status == "pending":
                confirmation = fingerprint([story, destination, item, clips])
                audited["confirmationId"] = confirmation
                if confirmation in confirmations.get(story_id, []):
                    audited.update(status="confirmed", reason="担当者が出典とこの版の原稿を確認しました。")
            checked.append(audited)
        resolved = {key for item in checked if item["status"] in {"retained", "moved", "omitted"}
                    for key in item["sourceIds"]}
        for item in opening_answer(work, story, coverage, questions, resolved):
            clips = [{key: source_rows[row_id][key] for key in ("id", "text", "part", "start", "end")}
                     for row_id in item["sourceIds"]]
            checked.append({**item, "clips": clips, "confirmationId": fingerprint([story, item, clips])})
        if checked:
            sections[story_id] = checked
    return sections


def ledger_summary(sections):
    totals = defaultdict(int)
    for entries in sections.values():
        for item in entries:
            totals[item["status"]] += 1
    return {"stories": len(sections), "total": sum(totals.values()),
            **{status: totals[status] for status in sorted(STATUSES)},
            **({"confirmed": totals["confirmed"]} if totals["confirmed"] else {})}
