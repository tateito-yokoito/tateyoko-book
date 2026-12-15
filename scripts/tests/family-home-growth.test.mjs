import assert from 'node:assert/strict';
import test from 'node:test';
import {familyHomeGrowth} from '../../src/lib/familyHomeGrowth.js';

const asOf = '2026-12-13T00:00:00Z';
const old = '2026-10-01T00:00:00Z';
const recent = '2026-12-12T00:00:00Z';
const person = (id, at=old) => ({id,at});
const link = (parent,child,at=old) => ({parent,child,at});
const build = (people,links,news=[]) => familyHomeGrowth({asOf,stats:{},graph:{people,links},news});

test('generations use the longest current line and the same graph at the 30-day cutoff', () => {
  const stats = build(['a','b','c','d','e','f'].map(id => person(id)),[
    link('a','b'),link('a','b'),link('b','c',recent),link('d','e'),link('e','c',recent),
  ]).stats;
  assert.deepEqual(stats.generations,{total:3,increase:1});
  assert.deepEqual(stats.memories,{total:0,increase:0});
});

test('cycles cannot produce an invented depth and empty graphs return zero', () => {
  assert.deepEqual(build([person('a'),person('b')],[link('a','b'),link('b','a')]).stats.generations,
    {total:null,increase:0});
  assert.deepEqual(build([],[]).stats.generations,{total:0,increase:0});
});

test('nearby additions by one actor group after visibility filtering and keep individual targets', () => {
  const row = (key,at,kind='memory',actor_person_id='p',unread=false) => ({key,at,kind,actor_person_id,unread});
  const one = row('a','2026-12-12T00:05:00Z');
  const two = row('b','2026-12-12T00:04:00Z','memory','p',true);
  const {news} = build([],[],[one,row('c','2026-12-12T00:04:30Z','person'),two,
    row('d','2026-12-12T00:03:00Z','memory','q'),row('e','2026-12-12T00:00:00Z','memory',null)]);
  assert.deepEqual(news.map(item => [item.key,item.count,item.unread]),[
    ['a',2,true],['c',1,false],['d',1,false],['e',1,false],
  ]);
  assert.deepEqual(news[0].entries,[one,two]);
});

test('home counts all visible updates and lists distinct contributors in recency order', () => {
  const updates = ['memory','story','event','memory','book','story','participant'].map((kind,index) => ({
    key:String(index),kind,at:'2026-12-12T00:0' + (9-index) + ':00Z',
    actor_person_id:['a','b','a',null,'c','c','d'][index],
    actor_name:['A','B','A',null,'C','C','D'][index],
  }));
  const {summary,news} = build([],[],updates);
  assert.deepEqual(summary,{
    count:7,actors:[{id:'a',name:'A'},{id:'b',name:'B'},{id:'c',name:'C'},{id:'d',name:'D'}],
  });
  assert.deepEqual(news.flatMap(item => item.entries.map(entry => entry.key)),['0','1','2','3','4']);
});
