"""Time-align embedded Voice Memo transcription without replacing the local ASR."""
import hashlib
import json
import re
import unicodedata
from difflib import SequenceMatcher
from bisect import bisect_right
from math import isfinite


def tokens(path, source):
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != source['sha256']:
        raise ValueError('音源が登録時と異なります')
    pos = raw.find(b'tsrp{"')
    if pos < 4:
        return []
    size = int.from_bytes(raw[pos-4:pos], 'big')
    if not 8 < size <= min(32*1024*1024, len(raw)-pos+4):
        return []
    try:
        data = json.loads(raw[pos+4:pos+size-4])['attributedString']
        runs, table = data['runs'], data['attributeTable']
        result = []
        for word, index in zip(runs[::2], runs[1::2]):
            if type(index) is not int or index < 0 or 'timeRange' not in table[index]:
                continue
            start, end = table[index]['timeRange']
            if not (isinstance(word, str) and isfinite(start) and isfinite(end)
                    and 0 <= start <= end <= source['duration'] + .15):
                return []
            result.append((start, end, word))
        return sorted(result, key=lambda x:x[0])
    except (ValueError, KeyError, IndexError, TypeError, RecursionError):
        return []


def normalize(text):
    return re.sub(r'[\W_]+', '', unicodedata.normalize('NFKC', text))


def has_embedded_transcript(path, source):
    """Probe an imported recording without running speech recognition."""
    if path.suffix.lower() not in {".m4a", ".mp4"}:
        return False
    try:
        return any(normalize(word) for _, _, word in tokens(path, source))
    except (OSError, ValueError, MemoryError, OverflowError):
        # Importing audio remains possible if the optional transcript cannot be probed.
        return None


def align(rows, words):
    # Assign each token at most once. Never cross a recording boundary.
    starts = [r['start'] for r in rows]
    if starts != sorted(starts):
        raise ValueError('発言時刻を確認してください')
    buckets = [[] for _ in rows]
    gaps = []
    for a,b,word in words:
        i = bisect_right(starts, (a+b)/2)-1
        if i >= 0 and (a+b)/2 <= rows[i]['end']:
            buckets[i].append(word)
        elif word.strip():
            gaps.append([a,b,word])
    for r,parts in zip(rows,buckets):
        alt = ''.join(parts).strip()
        if not normalize(alt):
            continue
        score = SequenceMatcher(None,normalize(r['text']), normalize(alt),autojunk=False).ratio()
        r['iphone'] = alt
        r['agreement'] = round(score,3)
    return gaps


def compare(case, source, data):
    if data['source'] != source['sha256']:
        raise ValueError('録音と文字起こしの対応が異なります')
    words = tokens(case/source['file'],source)
    data["iphoneVersion"] = 0
    if words:
        data['iphoneGaps'] = align(data['segments'],words)
        data['iphoneVersion'] = 1
    return data


def alternatives(group):
    return {r['id']: r['iphone'] for r in group if r.get('speaker')=='narrator'
            and .52 <= r.get('agreement', 1) < 1 and not r.get('confirmedNames')
            and not r.get('editorNotes') and len(r['iphone']) <= len(r['text'])*1.6}


def stitch(rows):
    """Resolve overlap at chunk edges. Original ASR checkpoints remain intact."""
    out = []
    for source in rows:
        row = dict(source)
        if row['start'] >= row['end']:
            continue
        while out and out[-1]['end'] > row['start']:
            prev = out[-1]
            left, right = normalize(prev['text']), normalize(row['text'])
            n = next((k for k in range(min(len(left),len(right)),2,-1)
                      if left.endswith(right[:k])),0)
            if n and n == len(left):
                row['start'] = min(row['start'],prev['start'])
                row['end'] = max(row['end'],prev['end'])
                out.pop()
                continue
            if n and n == len(right):
                prev['end'] = max(row['end'],prev['end'])
                row = None
                break
            if n:
                cut = next(i for i in range(1,len(row['text'])+1) if len(normalize(row['text'][:i])) >= n)
                row['text'] = row['text'][cut:].lstrip(' 、。')
            else:
                row['boundaryReview'] = True
                prev['boundaryReview'] = True
            split = round((prev['end']+row['start'])/2,2)
            if prev['start'] < split < row['end']:
                prev['end'] = row['start'] = split
            else:
                row['start'] = min(prev['start'],row['start'])
                row['end'] = max(prev['end'],row['end'])
                row['text'] = prev['text'] + row['text']
                row['boundaryReview'] = True
                out.pop()
                continue
            break
        if row is not None and row['text'].strip():
            out.append(row)
    return out
