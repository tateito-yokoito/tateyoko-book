import test from 'node:test';
import assert from 'node:assert/strict';
import { scenarios } from '../previews/tree-comparison/scenarios.js';
import { layoutTreeOverview, centerTreeOverview, TREE_NODE_WIDTH } from '../../src/lib/familyTreeLayout.js';
import { parentageKind } from '../../src/lib/familyTreeModel.js';
import { formalTree, paperLayout, sheets } from '../../src/lib/treePaper.js';

for (const [key,{people,relations}] of Object.entries(scenarios)) {
  test('print integrity and relationship coverage / '+key,()=>{
    const ids=people.map(p=>p.id).sort();
    const pair=(a,b)=>[a,b].sort().join('/');
    const expected=relations.map(r=>r.relation_type==='spouse'?pair(r.person_a_id,r.person_b_id)
      : [r.person_a_id,r.person_b_id,parentageKind(r)].join('/')).sort();
    for (const style of ['photo','classic']) {
      const plan=layoutTreeOverview(people,relations,{selfId:'self',style});
      assert.deepEqual(plan.nodes.map(n=>n.person.id).sort(),ids);
      const actual=plan.partnerPairs.map(([a,b])=>pair(a,b));
      for(const j of plan.childJunctions)for(const a of j.parentIds)for(const b of j.childIds)
        actual.push([a,b,j.kind].join('/'));
      assert.deepEqual(actual.sort(),expected);
      for(const [i,n] of plan.nodes.entries()) {
        assert.ok(n.x>=0 && n.x+TREE_NODE_WIDTH<=plan.width+.01 && n.y>=0);
        assert.ok(plan.nodes.slice(i+1).every(o=>n.y!==o.y || Math.abs(n.x-o.x)>=TREE_NODE_WIDTH-.01));
        const centered=centerTreeOverview(plan,n.person.id);
        assert.equal(centered.paths,plan.paths);
        assert.equal(centered.nodes[i].generation,0);
      }
      for(const mode of ['auto','given','full']){
        const tree=formalTree(plan,'self',mode,true);
        if (key==='blended') {
          assert.ok(tree.issues.length); // never silently omit a detoured spouse
          continue;
        }
        assert.ok(tree.nodes.every(n=>n.main.length>0));
        assert.ok(tree.lines.every(l=>l.x===undefined ? l.x1<l.x2 : l.y1<l.y2));
        for(const size of [...Object.values(sheets),[500,320]]) {
          const result=paperLayout(tree,size,true);
          assert.deepEqual(result.issues,[]);
          assert.ok(result.font>=8);
          assert.deepEqual(result.pages.flatMap(p=>p.nodes.map(n=>n.id)).sort(),ids);
          for(const p of result.pages)for(const n of p.nodes){
            assert.ok(n.x>=p.left && n.x<=p.left+p.width);
            assert.ok(n.y-n.h/2>=p.top && n.y+n.h/2<=p.top+p.height+.001);
          }
        }
      }
    }
  });
}

test('the print dialog opens with a complete vertical preview', async()=>{
  const { buildSync }=await import('esbuild');
  const { createRequire }=await import('node:module');
  const { createElement }=await import('react');
  const { renderToStaticMarkup }=await import('react-dom/server');
  const bundle=buildSync({entryPoints:['src/TreePaper.jsx'],bundle:true,write:false,format:'cjs',
    platform:'node',external:['react','react-dom'],loader:{'.css':'empty'}});
  const mod={exports:{}};
  new Function('module','require',bundle.outputFiles[0].text)(mod,createRequire(import.meta.url));
  const {people,relations}=scenarios.adoptive;
  const plan=layoutTreeOverview(people,relations,{selfId:'self'});
  const html=renderToStaticMarkup(createElement(mod.exports.default,{plan,centerId:'self',mode:'auto'}));
  assert.match(html,/縦書き家系図/);
  assert.equal(html.match(/data-paper-person=/g).length,people.length);
});

import { formalCandidates,choosePaper } from '../../src/lib/treePaper.js';
test('vertical dates stay outside couples, with space for former names and age',()=>{
  const {people,relations}=scenarios.adoptive;
  const dated=people.map(p=>({...p,maiden_name:'別姓',birth_year:1902,birth_month:12,birth_day:18,
    death_year:1985,death_month:11,death_day:21,is_deceased:true}));
  const plan=layoutTreeOverview(dated,relations,{selfId:'self',style:'formal'});
  const config={birth:'date',death:'date',era:'japanese',showAge:true};
  const pair=formalCandidates(plan,'self','auto',true,config);
  const [below,side]=pair;
  assert.ok(side.height<below.height);
  assert.ok(side.partners.length);
  for(const [left,right] of side.partners){
    assert.ok(left.infoX.every(x=>x<0));
    assert.ok(right.infoX.every(x=>x>0));
  }
  for(const n of side.nodes){
    assert.equal(n.infoX.length,3);
    assert.ok(n.infoX.every(x=>Math.abs(x)>1.5));
    assert.ok(n.x>=n.left && n.x+n.right<=side.width);
    for(const m of side.nodes.filter(m=>m.row===n.row&&m.x>n.x))
      assert.ok(m.x-m.left>n.x+n.right);
  }
  for(const size of [sheets.A4,sheets.A3]){
    const best=choosePaper(pair,size);
    assert.ok(best.font>=Math.max(...pair.map(t=>paperLayout(t,size).font))-.1);
    const split=choosePaper(pair,size,true);
    assert.deepEqual(split.issues,[]);
    assert.equal(split.pages.flatMap(page=>page.nodes).length,people.length);
  }
  assert.equal(formalCandidates(plan,'self','auto',true,{birth:'off',death:'off',showAge:false}).length,1);
});

import { fitSheet,recommendSheet,lifeScale } from '../../src/lib/treePaper.js';
test('one sheet optimizes orientation and dates, respects overrides and minimum sizes',()=>{
  const {people,relations}=scenarios.adoptive;
  const dated=people.map(p=>({...p,birth_year:1912,death_year:1996,is_deceased:true}));
  const plan=layoutTreeOverview(dated,relations,{selfId:'self',style:'formal'});
  const trees=formalCandidates(plan,'self','auto',true,{birth:'year',death:'year',era:'japanese'});
  const choices=[];
  for(const orientation of ['landscape','portrait'])for(const placement of ['below','side']){
    const result=fitSheet(trees,sheets.A4,{orientation,placement});
    assert.equal(result.tree.placement,placement);
    assert.equal(result.w<result.h,orientation==='portrait');
    assert.equal(result.pages.length,1);
    choices.push(result.font);
  }
  assert.ok(fitSheet(trees,sheets.A4).font>=Math.max(...choices)-.101);
  const {layout,size}=recommendSheet(trees);
  assert.ok(layout.font>=9 && layout.font*lifeScale>=6);
  assert.equal(layout.pages.length,1);
  for(const smaller of Object.keys(sheets).slice(0,Object.keys(sheets).indexOf(size)))
    assert.ok(fitSheet(trees,sheets[smaller]).font*lifeScale<6);
});

import {formalBridges,formalStem} from '../../src/lib/treePaper.js';

test('horizontal jumps leave vertical lines straight and avoid junctions',()=>{
  const rail={y:2,x1:1,x2:5};
  const stems=[1,2,3,5].map(x=>({x,y1:1,y2:5}));
  const lines=[rail,...stems,{x:4,y1:2,y2:5},{x1:1,x2:5,y:1.75}];
  const jumps=formalBridges(rail,lines);
  assert.deepEqual(jumps.map(j=>j.x),[2,3]);
  assert.ok(jumps.every(j=>j.rise<.25));
  assert.equal(formalStem(rail,jumps).match(/ A /g).length,2);
  assert.equal(formalStem(stems[1],[]),'M 2 1 V 5');
});

test('both strokes of an adoption pass under one arc',()=>{
  const l={kind:'adoptive',x:1,y1:0,y2:3,cross:[0,1,3]};
  const rail={x1:0,x2:2,y:1};
  const arcs=formalBridges(rail,[l,rail]);
  assert.equal(arcs.length,1);
  assert.ok(arcs[0].radius>.36);
  const paths=[-.075,.075].map(offset=>formalStem(l,[],offset));
  assert.ok(paths.every(d=>!d.includes(' A ')));
  assert.notEqual(paths[0],paths[1]);
  assert.deepEqual(formalBridges(l,[rail]),[]);
});

import { photoPrintGap, treeLegend } from '../../src/lib/treePaper.js';

test('legend samples wrap above the border and leave room for the brand',()=>{
  const lines=[{kind:'spouse',mark:{kind:'marriage',slash:true,sequence:'1｜2'}},
    {kind:'spouse',mark:{kind:'partnership'}},{kind:'adoptive',cross:[6],y1:4,y2:8}];
  for(const mm of [148,210,297,420]){
    const width=(mm-22)*72/25.4-96;
    const {entries,extra}=treeLegend(lines,width);
    assert.equal(entries.length,7);
    for (const e of entries) {
      assert.ok(e.x+e.width<=width);
      assert.ok(e.row*14<=extra);
    }
    assert.equal(entries.filter(e=>e.symbol==='bridge').length,1);
  }
  assert.equal(treeLegend([{kind:'standard',cross:[0,10],y1:0,y2:10}],360).entries.length,1);
});

test('wide portraits use vertical slack without stretching portraits or shrinking a tall page',()=>{
  const plan={width:5200,height:1400,nodes:[{generation:-4},{generation:2}]};
  assert.equal(photoPrintGap(plan,{paperSize:'A3'}),118);
  assert.equal(photoPrintGap({...plan,width:1000,height:3000},{paperSize:'A4'}),0);
});

test('a maiden name on the outermost ancestor stays inside a single sheet',()=>{
  const plan=layoutTreeOverview([{id:'root',display_name:'鈴木 花',family_name:'鈴木',maiden_name:'佐藤'}],[],{selfId:'root',style:'photo'});
  const tree=formalTree(plan,'root','auto',true);
  assert.ok(tree.nodes[0].old.length);
  assert.ok(tree.nodes[0].x>=1.27);
  assert.deepEqual(paperLayout(tree,'A4',false).issues,[]);
});

test('a right-hand maiden name clears the marriage and child stem without side dates',()=>{
  const people=['a','b','c'].map(id=>({id,display_name:'山田 '+id,family_name:'山田',maiden_name:'田中'}));
  const relations=[['a','b','spouse'],['a','c','parent_child'],['b','c','parent_child']]
    .map(([person_a_id,person_b_id,relation_type],i)=>({id:String(i),person_a_id,person_b_id,relation_type}));
  const plan=layoutTreeOverview(people,relations,{selfId:'c',style:'photo'});
  for(const placement of ['below','side']){
    const tree=formalTree(plan,'c','auto',true,{},placement);
    const [[left,right]]=tree.partners;
    const marriage=tree.lines.find(l=>l.kind==='spouse');
    const stem=tree.lines.find(l=>l.fromPair);
    assert.equal(right.infoX,undefined);
    assert.ok(left.oldX<0 && right.oldX>0 && right.old.length);
    assert.ok(marriage.x1<stem.x && stem.x<marriage.x2);
    assert.ok(right.x+right.oldX+.35<tree.width);
    assert.deepEqual(paperLayout(tree,'A4',false).issues,[]);
  }
});
