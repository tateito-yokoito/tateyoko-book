"""Generate SQL for an approved, unpublished BOOK interview import."""
import argparse
import json
import re
import uuid
from pathlib import Path

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--manifest',required=True,type=Path)
parser.add_argument('--config',required=True,type=Path)
parser.add_argument('--template',required=True,type=Path)
parser.add_argument('--output',required=True,type=Path)
parser.add_argument('--commit',action='store_true')
args=parser.parse_args()
config=json.loads(args.config.read_text())
manifest=json.loads(args.manifest.read_text())
for key in ('project_id','subject_id','owner_id','batch_id'):
    config[key]=str(uuid.UUID(config[key]))
order=config['themes']
story_order=config.get('story_order',[])
rank={title:i for i,title in enumerate(story_order)}
assert set(story_order)<={x['title'] for x in manifest}
manifest.sort(key=lambda x:(order[x['theme']][1],rank.get(x['title'],len(rank))))
hide=set(config.get('title_for_order',[]))
for item in manifest:
    item['theme_code'],item['theme_order']=order[item['theme']]
    item['ordering']='title_for_order' if item['title'] in hide else 'original'
    item.pop('raw',None)

def literal(value):
    value=json.dumps(value,ensure_ascii=False,separators=(',',':'))
    delimiter='$data_'+uuid.uuid4().hex+'$'
    assert delimiter not in value
    return delimiter+value+delimiter

begin = 'begin;\nset local lock_timeout=\'5s\';\n'
begin += 'select set_config(\'app.book_import_config\','+literal(config)+',true) is not null as configured;\n'
begin += 'select set_config(\'app.book_import_payload\','+literal(manifest)+',true) is not null as loaded;\n'
end=('commit;' if args.commit else 'rollback;')+'\n'
args.output.write_text(begin+args.template.read_text()+end, encoding='utf-8')
print(len(manifest), 'stories; approved audio required;', 'commit' if args.commit else 'rollback')
