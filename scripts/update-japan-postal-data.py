"""Update the address lookup from the Japan Post UTF-8 nationwide ZIP."""
import csv
import io
import json
import re
import sys
import zipfile
from collections import defaultdict
from pathlib import Path

source = Path(sys.argv[1])
destination = Path(__file__).resolve().parents[1] / "src/data/japan-postal"
addresses = [defaultdict(list) for _ in range(10)]
with zipfile.ZipFile(source) as archive:
    with archive.open("utf_ken_all.csv") as entry:
        for row in csv.reader(io.TextIOWrapper(entry, encoding="utf-8-sig")):
            code, prefecture, city, town = row[2], row[6], row[7], row[8]
            if not re.fullmatch(r"[0-9]{7}", code):
                raise ValueError(f"Invalid postal code: {code}")
            if town == "以下に掲載がない場合" or town.endswith("の次に番地がくる場合"):
                town = ""
            address = [prefecture, city, town]
            candidates = addresses[int(code[0])][code]
            if address not in candidates:
                candidates.append(address)

if sum(map(len, addresses)) < 100_000:
    raise ValueError("Expected the nationwide postal dataset")
for digit, shard in enumerate(addresses):
    lines = (json.dumps(code) + ":" + json.dumps(rows, ensure_ascii=False, separators=(",", ":"))
             for code, rows in sorted(shard.items()))
    (destination / f"{digit}.json").write_text("{\n" + ",\n".join(lines) + "\n}\n", encoding="utf-8")
