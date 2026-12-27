"""Find small, verifiable wording changes in already-linked narrator turns."""
import re
import unicodedata

VOICE_REQUEST = re.compile(
    r"(?:もう少し|もっと|なるべく|できるだけ)?(?:文字起こしに残っている|元の|録音の)?"
    r"本人の(?:言葉|言い回し|口調|語り)(?:を|が)(?:できるだけ|なるべく)?"
    r"(?:そのまま)?(?:残す方針で|残して|残るように|活かして|保って|に近づけて)"
    r"(?:整えて|整えてください|ください)?[。．]?"
)
ENDINGS = (
    ("なと思います", ("なとそれは思うよね", "なと思うんですよね", "なと思うんだけどね")),
    ("と思います", ("と思うんですよね", "と思うんですけどね", "と思うんだけども")),
    ("しました", ("したんですよ", "したんだけども", "したんだよね")),
    ("でした", ("だったんですよ", "だったんですよね", "だったんだけども")),
)
PUNCTUATION = re.compile(r"[、。！？!?「」『』\s]")


def normalized(text):
    return PUNCTUATION.sub("", unicodedata.normalize("NFKC", text))


def spoken_ending(clause, source):
    for written, variations in ENDINGS:
        if not clause.endswith(written):
            continue
        stem = normalized(clause[:-len(written)])
        for length in range(min(len(stem), 20), 2, -1):
            anchor = stem[-length:]
            if len(re.findall(r"[一-龯]", anchor)) < (2 if length == 3 else 1):
                continue
            occurrences = [m.end() for m in re.finditer(re.escape(anchor), source)]
            if len(occurrences) != 1:
                continue
            tail = source[occurrences[0]:]
            matches = [ending for ending in variations if tail.startswith(ending)]
            if matches:
                return max(matches, key=len), written
    return None


def voice_preserving_edits(material, message):
    if not VOICE_REQUEST.fullmatch(re.sub(r"\s", "", message)):
        return []
    edits = []
    for index, block in enumerate(material["段落別の資料"], 1):
        source = []
        previous = None
        for row in block["本人の元発言"]:
            if previous and (row["音源"] != previous["音源"] or row["秒"] - previous["秒"] > 12):
                source.append("|")
            source.append(normalized(row["発言"]))
            previous = row
        source = "".join(source)
        # Keep the surrounding clause and punctuation intact. Do not edit
        # inside direct quotations or add content from unrelated excerpts.
        body = block["本文"]
        quoted = [m.span() for m in re.finditer(r"「[^」]*」|『[^』]*』", body)]
        for part in re.finditer(r"(?:^|[。！？」])([^。！？「」]+)(?=。)", body):
            if any(start <= part.start(1) < end for start, end in quoted):
                continue
            clause = part[1]
            ending = spoken_ending(clause, source)
            if ending and body.count(clause) == 1:
                spoken, written = ending
                spoken = spoken.replace("なとそれは", "なと、それは")
                edits.append({"paragraph": index, "before": clause,
                              "after": clause[:-len(written)] + spoken})
    return edits
