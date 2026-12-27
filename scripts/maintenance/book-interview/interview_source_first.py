"""Keep the confirmed wording and check narrative claims in source order."""
import re
import unicodedata

from interview_reference_terms import editor_text

FILLER = re.compile(r"(?:え[っー]*と|えー+|あの[ー]*|うーん|まあ)[…。、\s]*")
PUNCTUATION = re.compile(r"[\s。、．，,！？!?…「」『』（）()]")
CUES = (
    ("理由", re.compile(r"わけだから|(?:思い|理由)があっ[たて]ので|(?:なん|だ)から(?:[、。\s]|$)")),
    ("願い", re.compile(r"なってほしい|導いてほしい|実践してほしい|歩んでもらえたら|やっていきたい|なればいいかな")),
    ("留保", re.compile(r"いつまでというのはわからない|誰が.*直接は聞いてない|はっきりして(?:ない|いない)")),
)


def literal_key(value):
    """Ignore layout and Japanese punctuation. Keep the words and their order."""
    return PUNCTUATION.sub("", unicodedata.normalize("NFKC", value))


def source_draft(rows):
    fragments = []
    for row in rows:
        if row["speaker"] != "narrator":
            continue
        text = editor_text(row).strip()
        if text and not FILLER.fullmatch(text) and (not fragments or fragments[-1] != text):
            fragments.append(text)
    return "\n".join(fragments)


def cue_windows(rows):
    for index, row in enumerate(rows):
        for label, pattern in CUES:
            match = pattern.search(row["発言"])
            if not match:
                continue
            indices = [index]
            for prior in range(index - 1, max(-1, index - 3), -1):
                first, second = rows[prior], rows[prior + 1]
                if first["音源"] != second["音源"] or not 0 <= second["秒"] - first["秒"] <= 12:
                    break
                indices.insert(0, prior)
            for next_ in range(index + 1, min(len(rows), index + 3)):
                first, second = rows[next_ - 1], rows[next_]
                if first["音源"] != second["音源"] or not 0 <= second["秒"] - first["秒"] <= 12:
                    break
                indices.append(next_)
            yield label, match, index, indices


def source_claims(material):
    manuscript = literal_key("\n".join(block["本文"] for block in material["段落別の資料"]))
    findings = {}
    for block in material["段落別の資料"]:
        rows = block["本人の元発言"]
        for label, match, index, indices in cue_windows(rows):
            hit = rows[index]
            key = (hit["音源"], hit["秒"], label)
            if key in findings:
                continue
            anchor = literal_key(hit["発言"][:match.end()])
            previous = rows[index - 1] if indices[0] < index else None
            if previous:
                prior = literal_key(previous["発言"])
                if ((label == "理由" and len(anchor) < 16)
                        or (label == "願い" and prior.endswith(("に", "を", "へ", "の")))):
                    anchor = prior + anchor
            findings[key] = {"kind": label, "part": hit["音源"], "start": rows[indices[0]]["秒"],
                             "cueStart": hit["秒"], "end": rows[indices[-1]].get("終秒"),
                             "source": "／".join(rows[i]["発言"] for i in indices),
                             "anchor": anchor, "retained": anchor in manuscript}
    return list(findings.values())
