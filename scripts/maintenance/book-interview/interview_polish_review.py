"""Classify differences from the source and keep uncertain words reviewable."""
import re

from interview_source_first import literal_key

MEANING = "本人の考えが変わる"
VOICE = "意味は残っているが語り口が変わる"
HEARING = "聞き取りを確認したい"

AGENCY = re.compile(r"いかに.{0,42}できるかということも(?:、)?(やっていきたいなと)")
PASSIVE_WISH = re.compile(r"^([^「」『』。！？]+?)が、?((?:一人でも)?(?:多く)?)育ってくれたら(?:と)?思います。$")
REPORTED_RECOMMENDATION = re.compile(r"(?:教えてもら|聞い).{0,15}(?:から|もんだから)")
RECOMMENDATION_IN_BODY = re.compile(r"(?:聞きました|教えてもらいました).{0,45}(?:紹介|伝え)")
WISH_WITH_SAME_SENSE = re.compile(r"(?:それぞれ|自分の).{0,15}人生を歩ん(?:でほしい|でもらえたら)")


def concession_parts(source):
    # A concession and the following perspective belong together. Keep
    # both when the draft turns the concession into a flat denial.
    match = re.search(r"(もちろん)?(?P<topic>[一-龯々]{2,6})(?P<accept>の問題はあるかもしれないけど)[、。]?／"
                      r"(?P<effect>(?:みんなみんな[、,])?それぞれの人にとって[^／。]{2,45}?と思う)", source)
    if not match:
        return None
    return match["topic"], (match[1] or "")+match["topic"]+match["accept"], match["effect"]


def source_phrase_key(item):
    return item["part"], item["cueStart"], item["kind"]


def source_context(material, item):
    key = (item["part"], item["cueStart"])
    return [p["本文"] for p in material["段落別の資料"] if any(
        (row["音源"], row["秒"]) == key for row in p["本人の元発言"]
    )]


def classify_claim(item, material):
    contexts = source_context(material, item)
    if item["kind"] == "留保":
        return MEANING
    if AGENCY.search(item["source"]):
        topics = ("会社", "経営者", "人材")
        if any(AGENCY.search(item["source"])[1] in text
               and sum(term in text and term in item["anchor"] for term in topics) >= 2
               for text in contexts):
            return VOICE
        return MEANING
    if item["kind"] == "理由":
        if (parts := concession_parts(item["source"])) and any(
                all(literal_key(clause) in literal_key(text) for clause in parts[1:]) for text in contexts):
            return VOICE
        if REPORTED_RECOMMENDATION.search(item["source"]) and any(
                RECOMMENDATION_IN_BODY.search(text) for text in contexts):
            return VOICE
        return MEANING
    if "なればいい" in item["anchor"] and "会社" in item["anchor"] and any(
            "会社になればいい" in text and "ついて" in text for text in contexts):
        return VOICE
    if "人生を歩ん" in item["anchor"] and any(WISH_WITH_SAME_SENSE.search(text) for text in contexts):
        return VOICE
    if "ほしい" in item["anchor"] and any(
            literal_key(text).count("ほしい") and any(k in text and k in item["anchor"]
            for k in ("幸せに", "貢献", "実践")) for text in contexts):
        return VOICE
    return MEANING


def hearing_flags(material):
    flags = {}
    for block in material["段落別の資料"]:
        for row in block["本人の元発言"]:
            source = row["発言"]
            reference = row.get("iPhone参考", "")
            note = None
            required = False
            if re.search(r"(?:経営者|人材).{0,12}排出", source):
                required = True
                note = "人を育てる文脈のため「排出」の聞き取りと表記を確認してください。仕上げ案にはこの語を入れていません。"
            elif (6 <= len(source) <= 22 and "可能" in source and "可能" in reference
                  and literal_key(source) != literal_key(reference)):
                note = "同じ時刻の参考文字起こしと表記が分かれています。この細部を入れる場合だけ原音を確認してください。"
            if note:
                flags[(row["音源"],row["秒"])] = {
                    "category":HEARING,"kind":"聞き取り","source":source,
                    "reference":reference,"part":row["音源"],"start":row["秒"],
                    "end":row.get("終秒"),"note":note,"required":required,
                }
    return list(flags.values())
