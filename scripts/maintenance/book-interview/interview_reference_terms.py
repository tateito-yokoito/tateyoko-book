"""Propose and apply source-linked spellings before interview draft generation."""
import hashlib
import re

from interview_review_questions import AMBIGUOUS_NAME, GENERIC_NAME, normalize_check

BRANCH_SPELLING = re.compile(r"[一-龥々]{1,5}[ノヶケ][一-龥々]{1,5}支店")
SPLIT_LOCATION = re.compile(r"(?P<term>[一-龥]{2,3}[ \u3000]+[一-龥]{1,6}[市町村])(?:と(?:いう|言う)|に(?:行|赴任|単身赴任))")
HESITANT_PERSON = re.compile(r"(?P<term>[一-龥々ァ-ヶー]{2,8}(?:さん|先生|君))(?:だったか|だっけ)")


def name_cues(text):
    for match in AMBIGUOUS_NAME.finditer(text):
        term = match["term"]
        if GENERIC_NAME.fullmatch(term):
            continue
        if term.endswith(("さん", "氏")):
            kind = "person"
        elif term.endswith(("村", "町", "市", "駅")):
            kind = "place"
        else:
            kind = "company" if not term.endswith(("高校", "大学")) else None
        if kind:
            yield term, kind, "発言の中で名前が曖昧に語られています。"
    for match in HESITANT_PERSON.finditer(text):
        yield match["term"], "person", "発言の中で人物の名前を言い直しています。"
    for match in SPLIT_LOCATION.finditer(text):
        yield match["term"], "place", "文字起こしで地名の途中が分かれているため、表記を確認できます。"
    for match in BRANCH_SPELLING.finditer(text):
        term = re.sub(r"^(?:一時|当時|当初|最初|一旦)(?=[一-龥々]+[ノヶケ])", "", match.group())
        yield term, "company", "地名の表記と、会社の正式な支店名が異なる場合があります。"


def spelling_cues(row):
    yield from name_cues(row["text"])
    if not row.get("iphone") or not .52 <= row["agreement"] < 1:
        return
    for match in re.finditer(r"[一-龥々髙ァ-ヶー]{2,9}(?:さん|先生|氏|駅|市|村|町|高校|大学|銀行|工業|商事|株式会社)",row["text"]):
        term = match.group()
        if term not in row["iphone"] and not GENERIC_NAME.fullmatch(term):
            kind = "person" if term.endswith(("さん","先生","氏")) else "place" if term.endswith(("駅","市","村","町")) else "company"
            yield term,kind,"iPhone版と表記が異なります。原音でご確認ください。参考　" + row["iphone"][:100]


def reference_term_candidates(transcripts):
    candidates = {}
    for item in transcripts:
        for row in item["segments"]:
            for term, kind, reason in spelling_cues(row):
                if not normalize_check(term, "name"):
                    continue
                # Stable institutional names can share a decision; tentative personal names cannot.
                scope = (term, kind) if term.endswith("支店") else (item["source"], term, kind, row["id"])
                key = hashlib.sha256(repr(scope).encode()).hexdigest()[:24]
                candidate = candidates.setdefault(key, {"key": key, "term": term, "kind": kind,
                                                          "reason": reason, "clips": []})
                if not any(clip["id"] == row["id"] for clip in candidate["clips"]):
                    candidate["clips"].append({field: row[field] for field in ("id", "part", "start", "end", "text")})
    return list(candidates.values())


# A known name is evidence only when it matches the aligned alternate at the same
# explicit reference to the interview subject. Never infer a reading from kanji.
SUBJECT_NAME_QUESTION = re.compile(r"([ァ-ヶー]{2,12})さん(?=というお名前)")
PARENTS_QUESTION = re.compile(r"^ご親子(?=のことをお聞きしたので)")


def contextual_corrections(row, subject):
    original = row["text"]
    alternate = row.get("iphone", "")
    if not alternate or row.get("agreement", 0) < .88 or row.get("boundaryReview"):
        return {}
    corrections = {}
    if PARENTS_QUESTION.search(original) and alternate.startswith("ご両親のことをお聞きしたので"):
        corrections["ご親子"] = "ご両親"
    names = (subject or "").split()
    if len(names) == 2 and re.fullmatch(r"[一-龥々髙﨑]{1,8}", names[-1]):
        known = names[-1] + "さん"
        matches = list(SUBJECT_NAME_QUESTION.finditer(original))
        if len(matches) == 1 and alternate.count(known + "というお名前") == 1:
            corrections[matches[0][1] + "さん"] = known
    return corrections


def contextual_spelling_decisions(transcripts, subject):
    corrections = {
        row["id"]: contextual_corrections(row, subject)
        for track in transcripts for row in track["segments"]
    }
    return {
        item["key"]: {"status": "confirmed", "spelling": next(iter(spellings)), "automatic": True}
        for item in reference_term_candidates(transcripts)
        if None not in (spellings := {corrections[clip["id"]].get(item["term"]) for clip in item["clips"]})
        and len(spellings) == 1
    }


def attach_confirmed_names(rows, confirmations):
    by_row = {row["id"]: row for row in rows}
    for entry in confirmations.values():
        if entry["status"] != "confirmed":
            continue
        for clip in entry["clips"]:
            row = by_row.get(clip["id"])
            if row and row["text"] == clip["text"] and entry["term"] in row["text"]:
                row.setdefault("confirmedNames", {})[entry["term"]] = entry["spelling"]


def replace_names(text, replacements):
    if not replacements:
        return text
    words = {**{spelling: spelling for spelling in replacements.values()}, **replacements}
    matcher = "|".join(re.escape(term) for term in sorted(words, key=len, reverse=True))
    return re.sub(matcher, lambda match: words[match.group()], text)


def editor_text(row):
    return row["cleanedText"] if "cleanedText" in row else replace_names(row["text"], row.get("confirmedNames", {}))


def paragraph_names(rows):
    terms = {term for row in rows for term in row.get("confirmedNames", {})}
    replacements = {}
    for term in terms:
        spellings = {row.get("confirmedNames", {}).get(term) for row in rows if term in row["text"]}
        if len(spellings) == 1 and None not in spellings:
            replacements[term] = spellings.pop()
    return replacements
