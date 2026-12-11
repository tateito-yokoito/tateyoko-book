"""Assemble one ordered audio file per BOOK story and a local import manifest."""
import argparse
import concurrent.futures
import hashlib
import json
import re
import subprocess
import tempfile
import uuid
from collections import Counter
from pathlib import Path

import imageio_ffmpeg

def read_spans(value):
    def seconds(time):
        m, s = map(int, time.split(':'))
        if s not in range(60):
            raise ValueError(time)
        return m*60+s
    spans=[]
    for interval in value.split(','):
        part, segment = interval.split(':', 1)
        a,b=map(seconds,segment.split('-'))
        spans.append({'part':int(part),'from':a,'to':b})
    return spans

def read_stories(path, extra=False):
    entries=[]
    for story in path.read_text().strip().split('\n===\n'):
        header, body = story.split('\n', 1)
        if extra:
            theme,title,spans=header.split('|')
            route, refs='title', []
        else:
            theme,title,qs,spans,_=header.split('|')
            route='title' if qs.startswith('+') else 'existing'
            refs=[int(s) for s in qs.removeprefix('+').split(',')]
        entries.append(dict(theme=theme,title=title,route=route,refs=refs,spans=read_spans(spans),body=body.strip()))
    return entries

def assemble_audio(item, output, source_for_part):
    ffmpeg=imageio_ffmpeg.get_ffmpeg_exe()
    dest=output/item['file']
    if not dest.exists():
        with tempfile.TemporaryDirectory(dir=output) as stage:
            stage=Path(stage)
            files=[]
            for index, span in enumerate(item['spans']):
                if index:
                    files.append('pause.wav')
                part=span['part']
                f=f'clip-{index}.wav'
                files.append(f)
                subprocess.run([ffmpeg,'-v','error','-nostdin','-y','-ss',str(span['from']),'-i',str(source_for_part(part)),
                    '-t',str(span['to']-span['from']),'-ac','1','-ar','16000','-vn',f],cwd=stage,check=True)
            if len(files)>1:
                subprocess.run([ffmpeg,'-v','error','-nostdin','-y','-f','lavfi','-i','anullsrc=r=16000:cl=mono','-t','0.3','pause.wav'],cwd=stage,check=True)
            (stage/'order.txt').write_text(''.join(f'file {filename}\n' for filename in files))
            intermediate=stage/'result.m4a'
            subprocess.run([ffmpeg,'-v','error','-nostdin','-y','-f','concat','-safe','1','-i','order.txt','-c:a','aac','-b:a','64k','-movflags','+faststart',str(intermediate)],cwd=stage,check=True)
            intermediate.replace(dest)
    proc=subprocess.run([ffmpeg,'-hide_banner','-nostdin','-i',str(dest),'-f','null','-'],capture_output=True,text=True,check=True)
    h,m,s=map(float,re.search(r'Duration: (\d+):(\d+):(\d+\.\d+)',proc.stderr).groups())
    assert abs(h*3600+m*60+s-item['seconds'])<.2,item['title']
    item['bytes']=dest.stat().st_size
    item['sha256']=hashlib.sha256(dest.read_bytes()).hexdigest()


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--work', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--batch', type=uuid.UUID, required=True)
    args=parser.parse_args()
    root=args.work
    output=args.output
    output.mkdir(mode=0o700,parents=True,exist_ok=True)
    questions={q['seq']:q for q in json.loads((root/'questions.json').read_text())}
    duration={c['part']:c['duration'] for c in json.loads((root/'chunks.json').read_text())}
    timeline=json.loads((root/'timeline.json').read_text())
    previous=read_stories(root/'revision-stories.txt')
    supplemental=read_stories(root/'production-extra-stories.txt',extra=True)
    themes=list(dict.fromkeys(q['chapter'] for q in questions.values()))
    entries=previous+supplemental
    entries.sort(key=lambda item:themes.index(item['theme']))
    for index,item in enumerate(entries,1):
        item['answer_id']=str(uuid.uuid5(args.batch, 'answer:'+item['title']))
        item['file']=f'{index:02d}-{item["answer_id"]}.m4a'
        item['preferred_question_id']=questions[item['refs'][0]]['id'] if item['route']=='existing' else None
        item['seconds']=sum(x['to']-x['from'] for x in item['spans']) + .3*(len(item['spans'])-1)
        assert item['body'] and all(0<=x['from']< x['to']<=duration[x['part']] for x in item['spans']),item['title']
        source=[]
        for span in item['spans']:
            source.extend(row['text'] for row in timeline
                          if row['part']==span['part'] and row['start']<span['to'] and row['end']>span['from'])
        item['raw']='\n'.join(source)

    def assemble(item):
        assemble_audio(item, output, lambda part: root/'pcm'/f'part-{part}.wav')
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(assemble,entries))
    (output.parent/'import-manifest-private.json').write_text(json.dumps(entries,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(f'{len(entries)} records, {sum(x["bytes"] for x in entries)} bytes, {Counter(x["route"] for x in entries)}')
if __name__=='__main__':
    main()
