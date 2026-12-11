const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
// Run against the recovered static deployment and its Vercel file manifest.
const path=require('node:path');
assert.equal(process.argv.length,3,'Pass the directory containing flat.json and stage/');
const base=path.resolve(process.argv[2]),stage=base+'/stage';
const old=JSON.parse(fs.readFileSync(base+'/flat.json'));
const sha=data=>crypto.createHash('sha1').update(data).digest('hex');
const family='assets/FamilyPlaceApp-DuDivMue.js';
const shelf='assets/FamilyRecordShelf-pxZdUxYp.js';
function patch(file, edits){
 const expected=old.find(row=>row.path==='src/'+file);
 const original=fs.readFileSync(base+'/'+file.split('/').at(-1));
 assert.equal(sha(original),expected.uid);
 let code=original.toString('utf8');
 for(const [from,to,count=1] of edits){
  assert.equal(code.split(from).length-1,count,from);
  code=code.replaceAll(from,to);
 }
 fs.writeFileSync(stage+'/'+file,code);
}
patch(family,[
 ['[Ds,Pr]=n.useState(null),[Gs,Er]','[Ds,Pr]=n.useState(null),[recordTimelineVersion,setRecordTimelineVersion]=n.useState(0),refreshRecordTimeline=()=>setRecordTimelineVersion(version=>version+1),[Gs,Er]'],
 ['Pr(null),Hs!=="timeline"||O!=="person"||!ce||!Oe','Pr(null),!["timeline","memories"].includes(Hs)||O!=="person"||!ce||!Oe'],
 ['[Hs,O,ce,Oe]);const ns=Hs==="timeline"&&(Ds==null?void 0:Ds.source)===Oe?Ds:null,Cn=', '[Hs,O,ce,Oe,recordTimelineVersion]);const ns=Ds?.source===Oe?Ds:null,recordPickerEvents=Hs==="memories"&&ns?.records?.length?Ul(ys.map(event=>({...event,photos:[]})),ns.records):ys,Cn='],
 ['timelineEvents:ys,openRecordId:Cr','timelineEvents:recordPickerEvents,onTimelineChanged:refreshRecordTimeline,openRecordId:Cr',3],
 ['timelineRecords:ns==null?void 0:ns.records,timelineRecordsError:ns==null?void 0:ns.error','timelineRecords:Hs==="timeline"?ns?.records:void 0,timelineRecordsError:Hs==="timeline"&&ns?.error'],
]);
patch(shelf,[
 ['timelineEvents:p=[],openRecordId:w=null','timelineEvents:p=[],onTimelineChanged:refreshRecordTimeline,openRecordId:w=null'],
 ['await n.remove(s.record.id),S','await n.remove(s.record.id),refreshRecordTimeline?.(),S'],
 ['timelinePersonId:a?r.id:null}})));if(n.contextual)','timelinePersonId:a?r.id:null}})));refreshRecordTimeline?.();if(n.contextual)'],
]);
const changed=old.filter(row=>row.uid!==sha(fs.readFileSync(stage+'/'+row.path.slice(4)))).map(x=>x.path.slice(4)).sort();
assert.deepEqual(changed,[family,shelf].sort());
console.log('399 deployment files checked; changes confined to',changed.join(', '));
