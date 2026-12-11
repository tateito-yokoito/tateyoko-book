"""Source-linked review items and safe adoption of regenerated TEST manuscripts."""
import hashlib
import re

SHORT_DATE = re.compile(
    r"(?<![0-9０-９])(?<!明治)(?<!大正)(?<!昭和)(?<!平成)(?<!令和)"
    r"[0-9０-９]{1,2}年の?[0-9０-９]{1,2}月(?:の?[0-9０-９]{1,2}日)?"
)
RELATIVES = {"父", "母", "兄", "姉", "弟", "妹", "祖父", "祖母"}
AMBIGUOUS_NAME = re.compile(
    r"(?P<term>[一-龥ァ-ヶー]{2,12}(?:さん|氏|村|町|市|駅|高校|大学|銀行|産業|工業|商事|会社))"
    r"(?:だったか|だっけ|という名前だったか)"
)
EXPERIENCE = re.compile(
    r"入社|退職|転職|就職|異動|転勤|単身赴任|閉鎖|引き継|社長にな|創業|設立|開園|赤字|倒産|"
    r"運賃|賃金|給料|給与|結婚|離婚|子育て|生まれ|育った|引っ越|上京|入学|卒業|入院|"
    r"病気|亡くな|失業|引退|けがを|住んで|借りて|働いて|通って"
)
PERSONAL = re.compile(
    r"(?:俺|おれ|私|わたし|僕|ぼく|自分)(?:は|が|も|の|に)|うちの|子[供ども]の頃|"
    r"小さ(?:い|かった)頃|当時は|覚えて(?:る|いる|ない)|と思っていた|後悔|忘れられ"
)
FAMILY_MEMORY = re.compile(r"お(?:父|母|兄|姉|じい|ばあ)(?:さん|ちゃん)|(?:父|母|兄|姉|弟|妹|祖父|祖母|妻|夫|孫)(?:の|が|は|も|に)")
PROMPT_WORDS = re.compile(r"(?:どう|どんな|どこ|どれ|何|なに|いつ|誰|だれ).{0,25}(?:ですか|でしたか|だっけ|なんだっけ)[。？?]?$")
NO_SPEECH = re.compile(r"^(.{1,4})\1{3,}$")
FULL_YEAR = re.compile(r"(?:明治|大正|昭和|平成|令和)\s*([0-9０-９]{1,2})年|(?<![0-9０-９])(?:18|19|20)([0-9]{2})年")
GENERIC_NAME = re.compile(r"^(?:赤字|黒字|倒産|運送|勤務|勤め|普通|新しい).{0,3}会社$")


def normalize_check(term, kind):
    if not isinstance(term, str) or not isinstance(kind, str) or kind not in {"name", "relative", "word", "date"}:
        return None
    term = term.strip()
    if date := SHORT_DATE.search(term):
        return date.group(), "date"
    if kind == "date":
        return (term, kind) if re.fullmatch(r"[0-9０-９]{1,2}年", term) else None
    # A connective or a complete sentence describes the source, not a spelling decision.
    if (not 1 <= len(term) <= 24
            or term in {"で", "それで", "それから", "だから", "だけど", "ということで"}
            or re.match(r"^で[、，\s]*(?:それ|これ|その|そう|そこで|だから|まあ)", term)
            or re.search(r"[。！？!?]|(?:だから|ですから|になって|になった|していた|してた|になりまして|といって|といった|だった|でした)(?:[ねよさけどな]*)$", term)):
        return None
    return term, kind


def legacy_checks(check):
    # Older drafts stored descriptions as strings. Quoted context is often just an example.
    explicit = re.search(r"漢字|綴り|誤記|表記[がをはのに]|正式名|固有名詞|聞き取れ|判別|不明瞭|誰を指", check)
    wrong_kind = re.search(r"訳され|訳した|聞き手の言葉で|(?:まま|とおり|通り)[。．]?\s*$", check)
    for term in re.findall(r"[「『]([^」』]{1,48})[」』]", check):
        if SHORT_DATE.search(term):
            yield term, "date"
        elif explicit and not wrong_kind:
            yield term, "relative" if term in RELATIVES else "name"


def adjacent(row, sources, offset, max_gap=1.75):
    part, index = row["id"].split(":")
    other = sources.get(f"{part}:{int(index) + offset}")
    if other and max(other["start"], row["start"]) - min(other["end"], row["end"]) <= max_gap:
        return other
    return None


def resolved_year(row, token, sources):
    day_year = int(token.split("年", 1)[0])
    for other in (row, adjacent(row, sources, -1, max_gap=4), adjacent(row, sources, 1, max_gap=4)):
        if other and other["speaker"] == row["speaker"]:
            if any(int(match.group(1) or match.group(2)) == day_year for match in FULL_YEAR.finditer(other["text"])):
                return True
    return False


def source_checks(row):
    if row["speaker"] == "narrator":
        for match in SHORT_DATE.finditer(row["text"]):
            if not re.search(r"(?:昭和|平成|令和|大正|明治|西暦)[（(の\s]*$", row["text"][:match.start()]):
                yield match.group(), "date"
    if row["speaker"] in {"narrator", "review"}:
        for match in AMBIGUOUS_NAME.finditer(row["text"]):
            term = match.group("term")
            if not GENERIC_NAME.fullmatch(term):
                yield term, "name"


def speaker_question(row, sources):
    text = row["text"].strip()
    words = re.sub(r"[\s。、！？!?…ー]+", "", text)
    if (len(words) < 6 or row["end"] - row["start"] < .9 or NO_SPEECH.fullmatch(words)
            or re.fullmatch(r"[^。！？!?]*[？?]", text) or PROMPT_WORDS.search(text)
            or re.match(r"^(?:あ[あー]そっか|じゃあ).{0,20}$", words)
            or re.fullmatch(r".{1,8}(?:だから|ですから)(?:ね|さ)?", words)):
        return None
    family, event, personal = (pattern.search(text) for pattern in (FAMILY_MEMORY, EXPERIENCE, PERSONAL))
    near_story = any(other and other["speaker"] == "narrator"
                     for other in (adjacent(row, sources, -1), adjacent(row, sources, 1)))
    if family and (event or personal or (near_story and len(words) >= 16)):
        return "家族の記憶を誰が語っているかで、親族の指す相手が変わります。", family.group(), 0
    if event:
        return "人生の出来事が語られています。誰の経験として収録できるか確認します。", event.group(), 1
    if personal and near_story and len(words) >= 13:
        return "本人の語りに続く回想です。続きも本人の言葉か確認します。", personal.group(), 2
    return None


def review_questions(review):
    sources = {row["id"]: row for row in review.get("coverage", [])}
    questions = {}
    def add(term, kind, ids):
        candidate = normalize_check(term, kind)
        if candidate is None:
            return
        term, kind = candidate
        matches = [id_ for id_ in ids if id_ in sources and term in sources[id_]["text"]]
        if kind == "name":
            matches = [id_ for id_ in matches if term not in sources[id_].get("confirmedNames", {})]
        if kind == "date":
            matches = [id_ for id_ in matches if not resolved_year(sources[id_], term, sources)]
        if not matches:
            return
        key_text = f"{kind}:{term}" + (":" + matches[0] if kind in {"relative", "date"} else "")
        key = hashlib.sha256(key_text.encode()).hexdigest()[:24]
        reason = {"name": "人名・地名などの表記を確認します。", "relative": "この呼び方が指す人物を確認します。",
                  "word": "この語句の聞き取りを確認します。", "date": "元号や西暦の上の桁が語られていません。"}[kind]
        entry = questions.setdefault(key, {"key": key, "kind": kind, "term": term, "reason": reason, "sourceIds": []})
        entry["sourceIds"] = list(dict.fromkeys(entry["sourceIds"] + matches))

    for story in review["stories"]:
        for paragraph in story.get("paragraphs", []):
            ids = paragraph.get("sourceIds", [])
            for check in paragraph.get("check", []):
                if isinstance(check, dict):
                    terms = [(check.get("term", ""), check.get("kind", "name"))]
                elif isinstance(check, str):
                    terms = legacy_checks(check)
                else:
                    continue
                for term, kind in terms:
                    add(term, kind, ids)
    for row in sources.values():
        for term, kind in source_checks(row):
            add(term, kind, [row["id"]])
    speaker = []
    for row in sources.values():
        if row["status"] != "review" or row["speaker"] != "review":
            continue
        evidence = speaker_question(row, sources)
        if not evidence:
            continue
        reason, term, priority = evidence
        speaker.append((priority, {"key": row["id"], "kind": "speaker", "term": term,
                                  "reason": reason, "sourceIds": [row["id"]]}))
    return list(questions.values()) + [question for _, question in sorted(speaker, key=lambda item: item[0])]


def reviewed_terms(rows, terms):
    by_source = {}
    for term in terms.values():
        for key in term["sourceIds"]:
            by_source.setdefault(key, []).append(term)
    for row in rows:
        for term in by_source.get(row["id"], []):
            if term["term"] in row["text"]:
                row.setdefault("editorNotes", []).append(
                    [term["kind"], term["term"],
                     "聞こえたとおり残す" if term["answer"] == "retain" else term["answer"]]
                )


def edited_stories(current):
    base = current.get("manualBase", [])
    previous = {row["id"]: row for row in base}
    fields = ("theme", "title", "body", "include")
    return {row["id"]: tuple(key for key in fields if row.get(key) != previous.get(row["id"], {}).get(key))
            for row in current["stories"]}


def linked(old, stories):
    ids = set(old.get("sourceIds", []))
    return [row for row in stories if ids.intersection(row.get("sourceIds", []))]


def make_proposal(current, generated):
    fields = edited_stories(current)
    conflicts = []
    for old in current["stories"]:
        if not fields[old["id"]]:
            continue
        matches = linked(old, generated["stories"])
        exact = len(matches) == 1 and set(old["sourceIds"]) == set(matches[0]["sourceIds"])
        if exact and all(old[key] == matches[0][key] for key in fields[old["id"]]):
            continue
        conflicts.append({"id": old["id"], "generatedIds": [row["id"] for row in matches],
                          "fields": fields[old["id"]], "exact": exact})
    return {"baseRevision": current["revision"], "draft": generated, "conflicts": conflicts}


def resolve_proposal(current, proposal, choices):
    draft = proposal["draft"]
    prefix = f"draft-{draft['revision']}-"
    rows = [{**row, "id": prefix + row["id"]} for row in draft["stories"]]
    previous = {row["id"]: row for row in current["stories"]}
    for conflict in proposal["conflicts"]:
        if choices.get(conflict["id"]) == "generated":
            continue
        old = previous[conflict["id"]]
        targets = {prefix + id_ for id_ in conflict["generatedIds"]}
        if conflict["exact"]:
            for row in rows:
                if row["id"] in targets:
                    for key in conflict["fields"]:
                        row[key] = old[key]
                    if "body" in conflict["fields"]:
                        row["paragraphs"] = old.get("paragraphs", [])
                    if row["theme"] == "テーマ確認":
                        row["include"] = False
        else:
            rows = [row for row in rows if row["id"] not in targets] + [old]
    base_order = [row["id"] for row in current.get("manualBase", [])]
    if base_order != list(previous):
        old_rows = current["stories"]
        source_positions = {source: i for i, row in enumerate(old_rows) for source in row.get("sourceIds", [])}
        rows.sort(key=lambda row: min((source_positions.get(key, len(old_rows))
                                       for key in row.get("sourceIds", [])), default=len(old_rows)))
    destinations = {}
    for row in rows:
        for key in row.get("sourceIds", []):
            destinations.setdefault(key, []).append(row["id"])
    coverage = []
    for row in draft["coverage"]:
        ids = destinations.get(row["id"], [])
        status = row["status"]
        if status in {"included", "merged"} and not ids:
            status = "review"
        coverage.append({**row, "storyIds": ids, "status": status,
                         "reason": ("手直しした原稿を保持したため収録先を確認"
                                    if status != row["status"] else row["reason"])})
    generated_base = [{"id": prefix + row["id"], **{key: row[key] for key in ("theme", "title", "body", "include")}}
                      for row in draft["stories"]]
    return {**draft, "stories": rows, "coverage": coverage, "manualBase": generated_base}
