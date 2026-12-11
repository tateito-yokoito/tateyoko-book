"""Compare review revisions to the approved edition by original recording time."""
import argparse
import json
from collections import defaultdict
from pathlib import Path


def load(path):
    value = json.loads(path.read_text(encoding="utf-8"))
    return value["stories"] if isinstance(value, dict) else value


def intervals(stories):
    parts = defaultdict(list)
    for story in stories:
        for span in story["spans"]:
            parts[span["part"]].append((span.get("start", span.get("from")), span.get("end", span.get("to"))))
    for part, values in parts.items():
        merged = []
        for a, b in sorted(values):
            if not merged or a > merged[-1][1]:
                merged.append((a, b))
            else:
                merged[-1] = (merged[-1][0], max(merged[-1][1], b))
        parts[part] = merged
    return parts


def coverage(stories, approved):
    generated = intervals(stories)
    total = overlap = 0
    for part, times in intervals(approved).items():
        for a, b in times:
            total += b - a
            for c, d in generated.get(part, []):
                overlap += max(0, min(b, d) - max(a, c))
    return f"{overlap:.0f}秒／{total:.0f}秒（{100*overlap/total:.1f}%）" if total else "計測不可"


def nearest(draft, approved):
    def score(story):
        seconds = 0
        for part, times in intervals([story]).items():
            for a, b in times:
                for c, d in intervals([approved]).get(part, []):
                    seconds += max(0, min(b, d) - max(a, c))
        return seconds
    return [story for story in sorted(draft, key=score, reverse=True) if score(story) > 0]


def comparison_markdown(first, edited, approved):
    edited = [story for story in edited if story.get("include")]
    lines = ["# インタビュー制作比較（非公開）", "",
             "承認済み原稿は生成工程の後に比較用として参照。時間の重なりは、内容の一致や話者識別の正しさを保証しない。", "",
             f"- 承認版 {len(approved)}話",
             f"- 初回生成 {len(first)}候補。承認版の音声区間との重なり {coverage(first, approved)}",
             f"- 現在の収録候補 {len(edited)}話。承認版の音声区間との重なり {coverage(edited, approved)}", ""]
    for original in approved:
        lines.extend([f"## {original['theme']} — {original['title']}", "", original["body"], ""])
        for label, rows in (("初回生成", first), ("現在の収録候補", edited)):
            matches = nearest(rows, original)
            lines.extend([f"### {label}", ""])
            if not matches:
                lines.extend(["元録音の区間が重なる語りなし。", ""])
            for match in matches:
                lines.extend([f"**{match['title']}**", "", match["body"], ""])
    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("first", "edited", "approved", "output"):
        parser.add_argument("--" + name, required=True, type=Path)
    args = parser.parse_args()
    first, edited, approved = [load(path) for path in (args.first, args.edited, args.approved)]
    args.output.write_text(comparison_markdown(first, edited, approved), encoding="utf-8")


if __name__ == "__main__":
    main()
