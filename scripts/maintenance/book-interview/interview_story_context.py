"""Keep interview questions and listening edits separate from manuscript sources."""
import math
import re
import unicodedata


def question_runs(rows):
    runs = []
    current = []
    for row in rows:
        if row["speaker"] != "interviewer":
            current = []
            continue
        if not current or row["part"] != current[-1]["part"] or row["start"] - current[-1]["end"] > 3:
            current = []
            runs.append(current)
        current.append(row)
    return [{"id": run[0]["id"], "sourceIds": [row["id"] for row in run],
             "part": run[0]["part"], "start": run[0]["start"], "end": run[-1]["end"],
             "text": " ".join(row["text"].strip() for row in run)}
            for run in runs if any(row["text"].strip() for row in run)]


def nearby_questions(story, questions):
    spans = story.get("spans", [])
    selected = set(story.get("questionIds", []))
    return [q for q in questions if q["id"] in selected or (
        len(re.sub(r"\s+", "", q["text"])) >= 12 and any(
            q["part"] == span["part"] and q["end"] >= span["start"] - 35
            and q["start"] <= span["end"] for span in spans))]


def listening_spans(story):
    return story.get("listeningSpans") or story.get("spans", [])

def opening_text(text):
    compact = re.sub(r"[\W_]", "", unicodedata.normalize("NFKC", text))
    digits = str.maketrans("一二三四五六七八九", "123456789")
    return re.sub(r"(?<![一二三四五六七八九十百千万])[一二三四五六七八九](?=回|年|人|件|円|度)",
                  lambda match: match[0].translate(digits), compact)


def opening_answer(work, story, rows, questions, resolved):
    """Find a substantive answer between the opening question and the first paragraph source."""
    playback = listening_spans(story)
    if not playback:
        return []
    first = playback[0]
    source_ids = {key for block in story.get("paragraphs", []) for key in block.get("sourceIds", [])}
    selected = set(story.get("questionIds", []))
    opening = [row for row in rows if row["part"] == first["part"]
               and first["start"] <= row["start"] < first["end"]]
    if not opening:
        return []
    early_questions = [q for q in questions if q["part"] == first["part"]
                       and first["start"] - 1 <= q["start"] < first["start"] + 20
                       and q["end"] <= first["end"]]
    question = next((q for q in early_questions if q["id"] in selected), None)
    if not selected:
        question = next((q for q in early_questions if len(q["text"]) >= 12 and
                         re.search(r"ですか|ますか|でしょうか|聞いてみたい|教えてください|[？?]", q["text"])), None)
    if not question:
        return []
    replies = [row for row in opening if question["end"] <= row["start"] < question["end"] + 35
               and row["speaker"] == "narrator"]
    example = re.compile(r"^(?:例えば|たとえば|一つは|ひとつは|まず)")
    first_source = next((row for row in replies if row["id"] in source_ids), None)
    boundary = next((row for row in replies if example.match(row["text"].strip())), first_source)
    if not boundary:
        return []
    answer = [row for row in replies if row["start"] < boundary["start"] and row["text"].strip()]
    if not answer:
        return []
    answer_text = "".join(row["text"].strip() for row in answer)
    starts_example = example.match(boundary["text"].strip())
    has_quantity = re.search(r"[0-9０-９一二三四五六七八九十百千万]+\s*(?:回|年|人|件|円|度)", answer_text)
    if not (starts_example or has_quantity) or len(answer_text) < 12:
        return []
    # Respect explicit editorial decisions. A generic “context” classification is not a disposition.
    recorded = work.get("sourceDecisions", {})
    pending = [row for row in answer if row["id"] not in resolved
               and not str(recorded.get(row["id"], "")).strip()]
    if not pending:
        return []
    body = opening_text(story["body"])
    phrases = [opening_text(row["text"]) for row in pending]
    if all(phrase in body for phrase in phrases if len(phrase) >= 5) and any(len(p) >= 5 for p in phrases):
        return []
    return [{"label": "冒頭の質問に対する答え", "kind": "conversation",
             "status": "pending", "openingContext": True, "sourceIds": [row["id"] for row in pending],
             "question": {key: question[key] for key in ("text", "part", "start", "end")},
             "reason": "本文に対応する箇所を確認できません。後に続く話の前提として残すか、見送る理由を記録してください。"}]


def validate_ranges(value, sources):
    if not isinstance(value, list) or len(value) > 24:
        raise ValueError("収録範囲は24区間まで指定できます。")
    result = []
    for span in value:
        if not isinstance(span, dict):
            raise ValueError("録音と開始・終了時刻を確認してください。")
        part, start, end = span.get("part"), span.get("start"), span.get("end")
        if (type(part) is not int or not 1 <= part <= len(sources)
                or any(type(number) not in (int, float) or not math.isfinite(number) for number in (start, end))
                or not 0 <= start < end <= sources[part - 1]["duration"]
                or end-start < .1):
            raise ValueError("録音と開始・終了時刻を確認してください。")
        if any(other["part"] == part and start < other["end"] and end > other["start"] for other in result):
            raise ValueError("同じ録音の区間が重なっています。")
        result.append({"part": part, "start": start, "end": end})
    return result


def edit_context(story, data, coverage, sources):
    from interview_test_editor import contains_editing_instructions

    title = data.get("title")
    if (not isinstance(title, str) or not 4 <= len(title.strip()) <= 30
            or re.search(r"[\r\n\t]", title) or contains_editing_instructions(title)):
        raise ValueError("見出しを4〜30文字の一行で入力してください。")
    choices = {q["id"] for q in nearby_questions(story, question_runs(coverage))}
    ids = data.get("questionIds")
    if (not isinstance(ids, list) or any(not isinstance(key, str) or key not in choices for key in ids)):
        raise ValueError("元の質問を選び直してください。")
    spans = validate_ranges(data.get("listeningSpans"), sources)
    story["title"] = title.strip()
    story["questionIds"] = list(dict.fromkeys(ids))
    story["listeningSpans"] = spans
