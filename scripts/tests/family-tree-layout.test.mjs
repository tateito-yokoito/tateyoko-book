import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutWholeFamily } from '../../src/lib/familyTreeLayout.js';

const people = ['grandfather','grandmother','father','mother','self','sister','partner','child','unlinked']
  .map(id => ({ id, display_name:id }));
const link = (id, type, a, b) => ({ id, relation_type:type, person_a_id:a, person_b_id:b });
const relations = [
  link('g1','spouse','grandfather','grandmother'),
  link('g2','parent_child','grandfather','father'),
  link('g3','parent_child','grandmother','father'),
  link('f1','parent_child','father','self'),
  link('f2','parent_child','mother','self'),
  link('f3','parent_child','father','sister'),
  link('f4','parent_child','mother','sister'),
  link('s1','spouse','self','partner'),
  link('c1','parent_child','self','child'),
  link('c2','parent_child','partner','child'),
];

test('whole family and print plan include every saved person and only saved spouse lines', () => {
  const plan = layoutWholeFamily(people, relations);
  assert.deepEqual(new Set(plan.nodes.map(node => node.person.id)), new Set(people.map(person => person.id)));
  assert.equal(plan.paths.filter(path => path.kind === 'spouse').length, 2);
  assert.ok(!plan.paths.some(path => path.id === 'father:mother'));
  const levels = new Map(plan.nodes.map(node => [node.person.id, node.generation]));
  assert.ok(levels.get('grandfather') < levels.get('father'));
  assert.ok(levels.get('father') < levels.get('self'));
  assert.ok(levels.get('self') < levels.get('child'));
  assert.equal(levels.get('self'), levels.get('partner'));
  assert.ok(plan.paths.some(path => path.id.startsWith('trunk:couple:partner:self')));
});

test('a shared child without a spouse link retains two separate parent trunks', () => {
  const withoutSpouse = relations.filter(row => row.id !== 's1');
  const plan = layoutWholeFamily(people, withoutSpouse);
  assert.ok(plan.paths.some(path => path.id.startsWith('trunk:parent:self')));
  assert.ok(plan.paths.some(path => path.id.startsWith('trunk:parent:partner')));
  assert.ok(!plan.paths.some(path => path.kind === 'spouse' && path.id === 's1'));
});

test('the shared partner sits between both partners and a child branches from its registered parents', () => {
  const family = ['former','partner','mother','child'].map(id=>({id}));
  const plan = layoutWholeFamily(family,[link('old','spouse','former','mother'),
    link('current','spouse','partner','mother'),link('p1','parent_child','former','child'),
    link('p2','parent_child','mother','child')]);
  const old = plan.paths.find(p=>p.id==='old');
  const middle = plan.nodes.find(n=>n.person.id==='partner');
  assert.equal(old.detour,false);
  const common=plan.nodes.find(n=>n.person.id==='mother');
  const former=plan.nodes.find(n=>n.person.id==='former');
  assert.ok(former.x < common.x && common.x < middle.x);
  assert.ok(!plan.paths.find(p=>p.id==='current').detour);
  assert.ok(plan.paths.find(p=>p.id.startsWith('trunk:couple:')).d.startsWith(`M ${old.x} ${old.y} V`));
});

test('three marriages prioritize child and current partner with clear overhead lanes', async()=>{
  const {scenarios}=await import('../previews/tree-review/scenarios.js');
  for(const key of ['multiple','four','past','network']){
    const {people,relations}=scenarios[key];
    const {nodes,paths}=layoutWholeFamily(people,relations);
    const positions=new Map(nodes.map(n=>[n.person.id,n]));
    const spouses=paths.filter(p=>p.kind==='spouse');
    assert.equal(spouses.length,relations.filter(r=>r.relation_type==='spouse').length);
    for(const route of spouses){
      const link=relations.find(r=>r.id===route.id);
      assert.equal(route.past,link.kind==='元配偶者');
      if(route.detour)assert.ok(route.y>0 && route.y<positions.get(link.person_a_id).y);
    }
    for(const node of nodes)for(const other of nodes){
      if(node!==other && node.generation===other.generation)assert.ok(Math.abs(node.x-other.x)>=146);
    }
    if(key==='multiple'){
      assert.equal(spouses.find(s=>s.id.startsWith('father-')).detour,false);
      assert.equal(spouses.find(s=>s.id.startsWith('mother-step')).detour,false);
      assert.equal(positions.get('self').x,(positions.get('mother').x+positions.get('father').x)/2);
      assert.equal(positions.get('sister').x,positions.get('mother').x);
    }
  }
});
