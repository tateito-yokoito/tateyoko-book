"""Finish the layout without rewriting the confirmed narrator's words."""
from difflib import SequenceMatcher
import re
import unicodedata

from interview_reference_terms import editor_text

KANJI = re.compile(r"[一-龯々]")
IGNORE = re.compile(r"[\s。、．，,！？!?…「」『』（）()]")
FILLER = re.compile(r"(?:え[っー]*と|えー+|あの[ー]*|うーん|まあ)[…。、\s]*")
CONJUNCTION = re.compile(r"(?:ので|わけだから|から|けれども|だけども|んだけども|けど)$")
CONTINUATION = re.compile(r"(?:[をがにとはものでてや]|という|ため|から|けど|けれども|なんだけども)$")
SENTENCE_END = re.compile(
    r"(?:です|ました|ですよ|ですよね|だよ|だよね|ですか|ます|ますよ|だった|でした|だね|よね|ない|のか)$"
)
HESITATION_END = re.compile(r"(?:かなと|かな|なんていうのかな|と思って|と思ってて|なと|でさ|ってさ)$")
LINKED_NEXT = re.compile(r"^(?:いう|言う|思い|思っ|思う|考え|感じ|聞|語っ|返し|答え)")
PAUSE_AFTER = re.compile(r"^(?:それで|その中で|そのあと|もちろん|だから|ところが|個人的には|今一つ|この間)")
STOP = "。！？…"


def _letters(text):
    chars, positions = [], []
    for index, char in enumerate(text):
        normalized = unicodedata.normalize("NFKC", char)
        if len(normalized) != 1:
            return "", []
        if not IGNORE.fullmatch(normalized):
            chars.append(normalized)
            positions.append(index)
    return "".join(chars), positions


def _echo_correction(row, neighbors):
    original = row["text"]
    left, offsets = _letters(original)
    right, _ = _letters(row.get("iphone", ""))
    if (not left or not right or row.get("agreement", 0) < .70 or row.get("boundaryReview")
            or row.get("confirmedNames") or editor_text(row) != original):
        return []
    proposals = []
    for tag, a, b, c, d in SequenceMatcher(None, left, right, autojunk=False).get_opcodes():
        if (tag != "replace" or b-a != 1 or d-c != 1 or min(a,c) == 0
                or b == len(left) or d == len(right)
                or left[a-1] != right[c-1] or left[b] != right[d]
                or not all(KANJI.fullmatch(ch) for ch in left[a-1:b+1]+right[c-1:d+1])):
            continue
        previous = left[a-1:b+1]
        reading = right[c-1:d+1]
        if left.count(previous) != 1:
            continue
        evidence = next((other for other in neighbors if reading in editor_text(other)
                         and reading in other.get("iphone", "") and previous not in editor_text(other)
                         and other.get("agreement", 0) >= .70 and not other.get("boundaryReview")), None)
        if evidence:
            proposals.append({"offset": offsets[a], "replacement": right[c:d], "before": previous,
                              "after": reading, "sourceId": row["id"], "evidenceId": evidence["id"],
                              "part": row["part"], "start": row["start"], "end": row["end"],
                              "basis": "同じ時刻の参考文字起こしと、前後の本人発言の両方で一致"})
    return proposals


def prepared_rows(rows):
    """Use confirmed spellings and a narrowly corroborated kanji correction."""
    result = []
    for index, row in enumerate(rows):
        if row["speaker"] != "narrator":
            result.append(row)
            continue
        neighbors = [other for i, other in enumerate(rows[max(0,index-4):index+5], max(0,index-4))
                     if i != index and other["speaker"] == "narrator" and other["part"] == row["part"]
                     and abs(other["start"] - row["start"]) <= 20]
        patches = _echo_correction(row, neighbors)
        if not patches:
            result.append(row)
            continue
        text = editor_text(row)
        for patch in reversed(patches):
            offset = patch["offset"]
            text = text[:offset] + patch["replacement"] + text[offset+1:]
        result.append({**row, "cleanedText": text, "finishCorrections": patches})
    return result


def continues(text):
    text = text.rstrip("。、！？… ")
    return bool(CONTINUATION.search(text)) and not SENTENCE_END.search(text)


def finish_paragraphs(rows, limit=320, pause=15):
    """Find automatic reading blocks. Avoid splitting a connective tail."""
    group, length = [], 0
    for row in rows:
        if group:
            previous = group[-1]
            gap = row["start"] - previous["end"]
            if (row["part"] != previous["part"] or gap > pause or
                    (length >= limit and not continues(editor_text(previous)))):
                yield group
                group, length = [], 0
        group.append(row)
        length += len(editor_text(row))
    if group:
        yield group


def finished_text(rows):
    fragments = []
    for row in rows:
        if row["speaker"] != "narrator":
            continue
        text = re.sub(r"[ \t　]+", " ", editor_text(row)).strip()
        text = re.sub(r"(?<=に)(あるいは|または)", r"、\1", text)
        if text and not FILLER.fullmatch(text) and (not fragments or fragments[-1][1] != text):
            fragments.append((row, text))
    parts = []
    for index, (row, text) in enumerate(fragments):
        following, next_text = fragments[index+1] if index+1 < len(fragments) else (None, "")
        if not text.endswith(tuple(STOP) + ("、","」","』","）")):
            if CONJUNCTION.search(text):
                text += "、"
            elif following is None or SENTENCE_END.search(text):
                text += "。"
            elif not LINKED_NEXT.match(next_text) and (
                    HESITATION_END.search(text) or PAUSE_AFTER.match(next_text)
                    or (not continues(text) and following["start"] - row["end"] > 3)):
                text += "、"
        parts.append(text)
    return "".join(parts)
