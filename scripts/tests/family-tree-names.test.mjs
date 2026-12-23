import test from 'node:test';
import assert from 'node:assert/strict';
import { treeNameLabels } from '../../src/lib/treeNameLabels.js';

const nodes = ['東 春','東 夏','東 秋','西 冬','西 秋','西 雪'].map((display_name,id) => {
  const [family_name,given_name] = display_name.split(' ');
  return {person:{id,display_name,family_name,given_name,maiden_name:id===1?'北':null}};
});
const plan = { nodes, partnerPairs:[[0,1]], childJunctions:[
  {parentIds:[0,1],childIds:[2,3]}, {parentIds:[3],childIds:[4,5]},
]};
test('auto preserves center, surname changes and duplicate first names',()=>{
  assert.deepEqual([...treeNameLabels(plan,0,'auto',true).values()],['東 春','夏（北）','東 秋','西 冬','西 秋','雪']);
});
test('name and maiden settings are independent and never rewrite the profile',()=>{
  const original = structuredClone(nodes);
  assert.equal(treeNameLabels(plan,0,'full',false).get(1),'東 夏');
  assert.equal(treeNameLabels(plan,0,'given',true).get(1),'夏（北）');
  assert.equal(treeNameLabels(plan,0,'given',false).get(1),'夏');
  assert.deepEqual(nodes,original);
});
test('a collapsed branch and unsplit names stay identifiable',()=>{
  const sub = { nodes:[nodes[5],{person:{id:6,display_name:'非公開の人物'}}],childJunctions:[] };
  assert.deepEqual([...treeNameLabels(sub,6,'auto',true).values()],['西 雪','非公開の人物']);
});

test('auto evaluates each namesake pair by generation, branch and position',()=>{
  const near = structuredClone(plan);
  near.metrics={personGap:22};
  near.nodes.forEach((n,i)=>Object.assign(n,{generation:i===4?1:0,x:i*134}));
  const labels=()=>treeNameLabels(near,0,'auto',false);
  assert.equal(labels().get(2),'東 秋');
  near.nodes[4].generation=2;
  assert.equal(labels().get(2),'秋');
  assert.equal(labels().get(4),'秋');
  near.nodes[4].generation=0;
  near.nodes[4].x=7*134;
  assert.equal(labels().get(4),'秋');
  near.nodes[5].person.given_name='秋';
  near.nodes[5].person.display_name='西 秋';
  near.nodes[5].x=16*134;
  assert.equal(labels().get(4),'西 秋');
  assert.equal(labels().get(5),'西 秋');
  assert.equal(labels().get(2),'秋');
  assert.equal(treeNameLabels(near,2,'auto',false).get(2),'東 秋');
  assert.equal(treeNameLabels(near,0,'full',false).get(2),'東 秋');
  assert.equal(treeNameLabels(near,0,'given',false).get(5),'秋');
});

test('automatic labels retain surname origins above the center and respect a changed surname',()=>{
  const family = structuredClone(plan);
  const [father,mother] = family.nodes.map(n=>n.person);
  father.gender='male';
  mother.gender='female';
  const labels=()=>treeNameLabels(family,5,'auto',false);
  assert.equal(labels().get(0),'東 春');
  assert.equal(labels().get(1),'夏');
  assert.equal(labels().get(3),'西 冬');
  assert.equal(labels().get(5),'西 雪');
  father.maiden_name='北';
  mother.maiden_name=null;
  assert.equal(labels().get(0),'春');
  assert.equal(labels().get(1),'東 夏');
  father.maiden_name=null;
  family.partnerPairs=[[1,0]];
  assert.equal(labels().get(0),'東 春');
  assert.equal(labels().get(1),'夏');
});
