"""Export an approved-candidate BOOK and source coverage as local Markdown."""

import argparse
import json
import os
from pathlib import Path


def markdown_cell(text):
    return " ".join(str(text).split()).replace("|", "&#124;")


def source_location(span):
    def timestamp(seconds):
        minutes, seconds = divmod(float(seconds), 60)
        return f"{int(minutes):02}:{seconds:06.3f}"

    return f"録音{span['part']} {timestamp(span['from'])}–{timestamp(span['to'])}"


def review_markdown(stories, coverage):
    lines = ["# BOOK編集レビュー", ""]
    titles = {row["id"]: row["title"] for row in stories}
    if len(titles) != len(stories):
        raise ValueError("Story IDs must be unique")
    current = None
    for row in stories:
        if row["theme"] != current:
            current = row["theme"]
            lines.extend([f"## {current}", ""])
        lines.extend([f"### {row['title']}", "", row["body"], ""])
        for span in row["spans"]:
            lines.append(f"- {source_location(span)}")
        lines.append("")
    lines.extend([
        "## 元の語りと収録先", "",
        "| 元録音と時刻 | 話者・発言 | 判断と理由 | 収録先 |",
        "| --- | --- | --- | --- |",
    ])
    for row in sorted(coverage, key=lambda r: (r["part"], r["from"])):
        status = row["status"]
        reason = row.get("reason", "")
        destination = "、".join(titles[key] for key in row.get("story_ids", []))
        if status in {"除外", "確認候補", "文脈のみ"} and not reason.strip():
            raise ValueError(f"A reason is required for {source_location(row)}")
        if status in {"収録済み", "統合済み"} and not destination:
            raise ValueError(f"A destination is required for {source_location(row)}")
        cells = [source_location(row), f"{row['speaker']} ／ {row['text']}",
                 f"{status}。{reason}", destination]
        lines.append("| " + " | ".join(map(markdown_cell, cells)) + " |")
    return "\n".join(lines) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--stories", type=Path, required=True)
    parser.add_argument("--coverage", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    stories = json.loads(args.stories.read_text(encoding="utf-8"))
    coverage = json.loads(args.coverage.read_text(encoding="utf-8"))
    result = review_markdown(stories, coverage)
    with args.output.open("x", encoding="utf-8") as output:
        output.write(result)


if __name__ == "__main__":
    os.umask(0o077)
    main()
