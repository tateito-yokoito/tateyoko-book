import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attachedPaperPhoto, studioPaperLayout } from '../../src/lib/paperPhotoIdentity.js';
import { createBookEdition, buildBookPages } from '../../src/lib/bookEdition.js';
import { renderBookPrintHtml } from '../../src/lib/bookPrintHtml.js';

const photos = [{path:'a.jpg',width:1800,height:1600},{path:'b.jpg',width:1800,height:2400}];
const stories = [{id:'s',photos}];
test('studio upload uses the same per-image key before and after reload',()=>{
  const result=photos.map((p,i)=>attachedPaperPhoto({id:'book',doc:{stories:[{id:'s',photos:photos.slice(0,i+1)}]}},'s'));
  assert.deepEqual(result,photos.map(({path})=>({path,id:path})));
  assert.deepEqual(attachedPaperPhoto({path:'a.jpg',id:'asset'},'s'),{path:'a.jpg',id:'asset'});
  assert.equal(attachedPaperPhoto({id:'book',doc:{stories}},'missing').id,undefined);
});
test('a unique legacy mapping is recoverable without modifying the draft or guessing ambiguous captions',()=>{
  const doc={stories,choices:{s:{order:['book','b.jpg'],photoIds:['book','b.jpg'],captions:{book:'誕生日'},adjustments:{'b.jpg':{zoom:1.3}}}},
    coverSettings:{paper_layout:{photoSizes:{'a.jpg':{width:1800,height:2400}}}}};
  const before=structuredClone(doc);
  const layout=studioPaperLayout(doc,'book');
  assert.deepEqual(layout.choices.s.order,['a.jpg','b.jpg']);
  assert.deepEqual(layout.choices.s.captions,{'a.jpg':'誕生日'});
  assert.equal(layout.choices.s.adjustments['b.jpg'].zoom,1.3);
  assert.equal(layout.photoSizes['a.jpg'].height,1600);
  assert.deepEqual(doc,before);
  doc.choices.s.order=['book','book'];
  assert.equal(studioPaperLayout(doc,'book').choices.s.captions['a.jpg'],undefined);
});
test('mixed orientations keep aspect, page and caption when adjustment opens',()=>{
  const edition={title:'写真',includeWebBookQr:false,paperLayout:'photo-first-v1',photoBalance:'balanced-v4',typography:'editorial-b5-v1',
    stories:[{id:'s',body:'本文。'.repeat(80),question:'家族',photos:photos.map(p=>({...p,id:p.path,url:'https://example.test/'+p.path})),
    photoLayout:{printSizes:{'a.jpg':'auto','b.jpg':'auto'},captions:{'a.jpg':'誕生日'}}}]};
  const initial=buildBookPages(createBookEdition(edition));
  edition.stories[0].photoLayout.adjustments={'a.jpg':{zoom:1,angle:0}};
  const edited=createBookEdition(edition);
  const pages=buildBookPages(edited);
  assert.equal(pages.length,initial.length);
  const frames=pages.flatMap(p=>p.photoPage?.figures||[]);
  assert.equal(frames.length,2);
  frames.forEach((f,i)=>assert.ok(Math.abs(f.width/f.height-photos[i].width/photos[i].height)<.0001));
  assert.deepEqual(frames[0].lines,['誕生日']);
  assert.match(renderBookPrintHtml(edited),/balanced figcaption[^}]+margin: 3mm/);
});
