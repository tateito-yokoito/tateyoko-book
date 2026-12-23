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
