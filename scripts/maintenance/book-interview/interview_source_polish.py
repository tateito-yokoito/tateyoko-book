"""Propose source-backed edits to an already readable manuscript."""
from difflib import SequenceMatcher
import re

from interview_source_first import literal_key, source_claims
from interview_polish_review import (AGENCY, MEANING, PASSIVE_WISH, classify_claim, concession_parts, hearing_flags, source_phrase_key)

# Keep dialogue and sentence separators intact while editing narrative sentences.
SENTENCE = re.compile(r'(?:「[^」]*」|『[^』]*』|[^。！？「」『』])+[。！？]?')


def _sentences(text):
    return [match for match in SENTENCE.finditer(text) if match.group().strip()]


def _bigrams(value):
    key = literal_key(value)
    return set(zip(key, key[1:]))


def _find_sentence(words, paragraphs, candidates, minimum):
    keys = _bigrams(words)
    ranking = []
    for index in candidates:
        for sentence in _sentences(paragraphs[index]):
            current = sentence.group()
            if "「" in current or "『" in current:
                continue
            shared = len(keys & _bigrams(current))
            ratio = SequenceMatcher(None, words, literal_key(current), autojunk=False).ratio()
            ranking.append((ratio + min(shared, 12) * .018, shared, index, sentence))
    ranking.sort(key=lambda item: item[0], reverse=True)
    if not ranking:
        return None
    best = ranking[0]
    if (best[0] < minimum or best[1] < 3
            or len(ranking) > 1 and best[0] - ranking[1][0] < .035):
        return None
    return best[2], best[3]


def _slice_for_key(text, key):
    for i in range(len(text)):
        if literal_key(text[i:i+1]) != key[:1]:
            continue
        for j in range(i+1, len(text)+1):
            value = literal_key(text[i:j])
            if value == key:
                return text[i:j]
            if not key.startswith(value):
                break
    return None


def _match_span(current, needle):
    """Find a close, unambiguous phrase inside a sentence, keeping its context."""
    options = []
    for start in range(len(current)):
        for end in range(start+max(8,len(needle)-7), min(len(current),start+len(needle)+6)+1):
            value = current[start:end]
            if value[0] in "、。！？ " or value[-1] in "、。！？ ":
                continue
            letters = literal_key(value)
            match = SequenceMatcher(None, letters, needle, autojunk=False)
            if len(_bigrams(value) & _bigrams(needle)) < 8:
                continue
            # The matched tail anchors the clause. Preserve any surrounding
            # actor, condition, or statement of uncertainty.
            ratio = match.ratio()
            end_anchored = letters[-5:] == needle[-5:]
            if not end_anchored:
                runs = [m for m in match.get_matching_blocks() if m.size >= 5]
                if not runs or ratio < .9:
                    continue
                last = runs[-1]
                if max(len(letters)-last.a-last.size,len(needle)-last.b-last.size) > 2:
                    continue
            options.append((ratio, start, end))
    if not options:
        return None
    score, start, end = max(options)
    if score < .81:
        return None
    if any(other_score >= score-.025 and (other_end <= start or other_start >= end)
           for other_score,other_start,other_end in options):
        return None
    return start,end


def _rows(material):
    return sorted({(r["音源"],r["秒"]):r for block in material["段落別の資料"]
                   for r in block["本人の元発言"]}.values(), key=lambda r:(r["音源"],r["秒"]))


def _indices(material, item):
    return [i for i, block in enumerate(material["段落別の資料"]) if any(
        row["音源"]==item["part"] and row["秒"]==item["cueStart"] for row in block["本人の元発言"]
    )]


def _exact_fragment(rows, item):
    index = next((i for i,r in enumerate(rows) if (r["音源"],r["秒"])==(item["part"],item["cueStart"])),None)
    if index is None:
        return None
    return _slice_for_key("".join(row["発言"] for row in rows[max(0,index-1):index+1]),item["anchor"])


def _paired_wish(material, rows, paragraphs, reason, wish):
    if reason["part"]!=wish["part"] or not 0 < wish["cueStart"]-reason["cueStart"] <= 12:
        return None
    shared = set(_indices(material, reason)) & set(_indices(material, wish))
    match = _find_sentence(wish["anchor"],paragraphs,sorted(shared),.345)
    why, want = _exact_fragment(rows,reason),_exact_fragment(rows,wish)
    if not match or not why or not want:
        return None
    index, sentence = match
    original = sentence.group()
    # Avoid replacing a sentence carrying details that the two source clauses
    # do not support. Both text and source must share distinct anchors.
    key = literal_key(original)
    if re.search(r"[0-9０-９]|[一二三四五六七八九十]+(?:年|人|回)|さん|氏", original):
        return None
    if len(_bigrams(key) & _bigrams(want)) < 3:
        return None
    at = next(i for i,r in enumerate(rows) if (r["音源"],r["秒"])==(wish["part"],wish["cueStart"]))
    tail = rows[at]["発言"]
    for end in range(len(tail), 5, -1):
        if literal_key(want).endswith(literal_key(tail[:end])):
            want += tail[end:]
            break
    if at+1<len(rows):
        following=rows[at+1]
        if (following["音源"]==wish["part"] and 0<=following["秒"]-wish["cueStart"]<=12
                and re.fullmatch(r"そう思って(?:る|いる)んですよね[。]?",following["発言"])):
            want += "、"+following["発言"].rstrip("。")
    why = why.replace("その中でやっぱり","その中で、やっぱり")
    want = re.sub(r"(?<=に)(あるいは|または)",r"、\1",want)
    return index,sentence,why.rstrip("、。")+"、"+want.rstrip("、。")+"。"


def _restore_concession(material, paragraphs, item):
    parts = concession_parts(item["source"])
    if parts is None:
        return None
    topic, premise, outcome = parts
    choices = []
    for index in _indices(material,item):
        for sentence in _sentences(paragraphs[index]):
            before = sentence.group()
            if "「" in before or "にとって" not in before or "もちろん" not in before:
                continue
            if not re.search(re.escape(topic)+r"(?:ということ|の問題)はない",before):
                continue
            if len(_bigrams(outcome) & _bigrams(before)) < 6:
                continue
            choices.append((index,sentence))
    if len(choices)!=1:
        return None
    index,sentence=choices[0]
    before=sentence.group()
    after=before[:before.index("もちろん")]+premise+"、"+outcome+"。"
    paragraphs[index]=paragraphs[index][:sentence.start()]+after+paragraphs[index][sentence.end():]
    return {"items":[item],"before":before,"after":after,"method":"concession"}


def _causal_link(material, rows, paragraphs, item):
    matched = _find_sentence(item["anchor"],paragraphs,_indices(material,item),.83)
    source = _exact_fragment(rows,item)
    if not matched or not source or not source.endswith("ので"):
        return None
    index, sentence = matched
    original = sentence.group()
    next_rows = [r["発言"] for r in material["段落別の資料"][index]["本人の元発言"]
                 if r["音源"]==item["part"] and 0 < r["秒"]-item["cueStart"] <= 32]
    nearby = _bigrams("".join(next_rows))
    candidates=[]
    later = [s for s in _sentences(paragraphs[index]) if s.start()>=sentence.end()][:2]
    if index+1<len(paragraphs):
        later.extend(_sentences(paragraphs[index+1])[:1])
    for target in later:
        text=target.group()
        if "たい" in text and "「" not in text and len(_bigrams(text)&nearby)>=5:
            candidates.append(target)
    if len(candidates)!=1:
        return None
    target=candidates[0]
    if target.string==paragraphs[index]:
        paragraphs[index]=(paragraphs[index][:sentence.start()]+paragraphs[index][sentence.end():target.start()]
                           +source+"、"+paragraphs[index][target.start():])
    else:
        if target.start()!=0 or not paragraphs[index+1][target.end():].strip():
            return None
        preceding=paragraphs[index][:sentence.start()]+paragraphs[index][sentence.end():]
        replacement=source+"、"+target.group()
        paragraphs[index]=preceding+replacement
        paragraphs[index+1]=paragraphs[index+1][target.end():].lstrip()
    return {"items":[item],"before":original+" "+target.group(),"after":source+"、"+target.group()}


def _restore_qualification(material, rows, paragraphs, item):
    index = next((i for i,r in enumerate(rows) if (r["音源"],r["秒"])==(item["part"],item["cueStart"])),0)
    if index == 0:
        return None
    adjacent, source = rows[index-1], rows[index]
    if adjacent["音源"]!=source["音源"] or not 0<=source["秒"]-adjacent["秒"]<=12:
        return None
    match = _find_sentence(literal_key(adjacent["発言"]),paragraphs,_indices(material,item),.39)
    if not match:
        return None
    paragraph, sentence = match
    wording = source["発言"].strip().rstrip("。")
    if len(wording)>45 or "「" in wording:
        return None
    wording = re.sub(r"^もちろん(?=[^、])", "もちろん、", wording)
    original = sentence.group()
    if not original.endswith("。"):
        return None
    changed = original+wording+"。"
    paragraphs[paragraph]=paragraphs[paragraph][:sentence.start()]+changed+paragraphs[paragraph][sentence.end():]
    return {"items":[item],"before":original,"after":changed}


def _restore_agency(material, paragraphs, item):
    agency = AGENCY.search(item["source"])
    if not agency:
        return None
    found = _find_sentence(item["anchor"],paragraphs,_indices(material,item),.54)
    if not found:
        return None
    index, sentence = found
    before = sentence.group()
    passive = PASSIVE_WISH.fullmatch(before)
    if not passive or len(_bigrams(passive[1]) & _bigrams(item["anchor"])) < 5:
        return None
    # Reuse the existing manuscript's established verb for the action;
    # only the speaker's intent comes from the source. A dubious kanji
    # in the transcript does not become an automatic spelling choice.
    amount = passive[2]
    verb = "輩出する" if "輩出できるか" in agency.group() else "育てる"
    replacement = passive[1]+"を、"+amount+verb+"ことも、"+agency[1]+"。"
    paragraphs[index]=paragraphs[index][:sentence.start()]+replacement+paragraphs[index][sentence.end():]
    return {"items":[item],"before":before,"after":replacement,"method":"initiative"}


def _category(item, material):
    result = dict(item)
    result["category"] = classify_claim(item, material)
    return result


def polish_story(story, material, first_draft=None):
    """Propose localized edits; ambiguous anchors stay in the review."""
    paragraphs = [p["本文"] for p in material["段落別の資料"]]
    rows = _rows(material)
    draft_words = literal_key(first_draft) if first_draft is not None else None
    missing = [_category(item, material) for item in source_claims(material) if not item["retained"]
               and (draft_words is None or item["anchor"] in draft_words)]
    edits, handled = [], set()
    for reason, wish in zip(missing,missing[1:]):
        if reason["kind"] != "理由" or wish["kind"] != "願い" or reason["category"] != MEANING:
            continue
        if pair := _paired_wish(material,rows,paragraphs,reason,wish):
            index,sentence,new = pair
            paragraphs[index]=paragraphs[index][:sentence.start()]+new+paragraphs[index][sentence.end():]
            edits.append({"items":[reason,wish],"before":sentence.group(),"after":new})
            handled.update((entry["part"],entry["cueStart"]) for entry in (reason,wish))
    for item in sorted(missing, key=lambda row: row["category"] != MEANING):
        if (item["part"],item["cueStart"]) in handled:
            continue
        if item["category"] == MEANING and (initiative := _restore_agency(material,paragraphs,item)):
            edits.append(initiative)
            continue
        if item["kind"]=="理由":
            if causal := (_restore_concession(material,paragraphs,item)
                          or _causal_link(material,rows,paragraphs,item)):
                edits.append(causal)
            continue
        if item["kind"]=="留保":
            if qualification := _restore_qualification(material,rows,paragraphs,item):
                edits.append(qualification)
            continue
        if item["kind"]!="願い":
            continue
        needle = item["anchor"]
        if len(needle)>30:
            continue
        source = _exact_fragment(rows,item)
        matched = _find_sentence(needle,paragraphs,_indices(material,item),.46)
        if not source or not matched:
            continue
        index,sentence = matched
        value=sentence.group()
        if span := _match_span(value,needle):
            start,end=span
            old=value[start:end]
            if literal_key(old)==needle:
                continue
            edited=value[:start]+source+value[end:]
            paragraphs[index]=paragraphs[index][:sentence.start()]+edited+paragraphs[index][sentence.end():]
            edits.append({"items":[item],"before":value,"after":edited})
    restored = {source_phrase_key(item) for edit in edits for item in edit["items"]}
    differences = [{**item,"addressed":source_phrase_key(item) in restored} for item in missing]
    return {"before":story["body"],"paragraphs":paragraphs,"body":"\n\n".join(paragraphs),
            "edits":edits,"differences":differences+hearing_flags(material)}
