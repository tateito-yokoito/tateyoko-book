import assert from 'node:assert/strict';
import test from 'node:test';
import { familyPlaceTimeline } from '../../src/lib/familyPlaceData.js';

test('a related birth event stays distinct from the viewer’s birth', () => {
  const viewer = {id:'viewer', birth_year:1980};
  const related = {id:'birth-of-child', person_id:'child', fact_type:'birth',
    label:'子どもの誕生',event_year:2012,related_person_ids:['viewer','partner']};
  const events = familyPlaceTimeline(viewer,[related]);
  assert.deepEqual(events.map(event=>event.id),['birth-year','birth-of-child']);
  assert.deepEqual(events[0].mergedFactIds,[]);
  assert.deepEqual(events[1].relatedPersonIds,['child','partner']);
});

test('legacy profile dates still merge with their own facts', () => {
  const events = familyPlaceTimeline({id:'viewer',birth_year:1980},[
    {id:'place',person_id:'viewer',fact_type:'birth',label:'生まれた場所',detail:'東京'},
  ]);
  assert.equal(events.length,1);
  assert.deepEqual(events[0].mergedFactIds,['place']);
  assert.equal(events[0].label,'東京で生まれる');
});

test('a visible child’s birth is derived on both parents’ timelines and points to the original', () => {
  const father = {id:'father',birth_year:1980};
  const mother = {id:'mother',birth_year:1982};
  const daughter = {id:'daughter',display_name:'花',gender:'female',birth_year:2019,birth_month:4};
  const people = [father,mother,daughter];
  const relations = [father,mother].map(parent => ({
    relation_type:'parent_child',person_a_id:parent.id,person_b_id:daughter.id,
  }));
  for (const parent of [father,mother]) {
    const [own, child] = familyPlaceTimeline(parent,[],[],{people,relations});
    assert.equal(own.label,'誕生');
    assert.deepEqual(child,{
      id:'child-birth:daughter',year:2019,month:4,day:undefined,label:'娘・花の誕生',detail:'',
      relatedPersonIds:['daughter'],sourcePersonId:'daughter',
    });
  }
  const [birth] = familyPlaceTimeline(daughter,[],[],{people,relations});
  assert.equal(birth.label,'誕生');
  assert.deepEqual(birth.relatedPersonIds,['father','mother']);
});

test('automatic births omit hidden dates, archived or unconfirmed relations and existing links', () => {
  const parent = {id:'parent'};
  const child = {id:'child',display_name:'花',birth_year:2019};
  const relation = {relation_type:'parent_child',person_a_id:parent.id,person_b_id:child.id};
  const timeline = (people,relation,facts=[]) => familyPlaceTimeline(parent,facts,[],{people,relations:[relation]});
  assert.deepEqual(timeline([parent],relation),[]);
  assert.deepEqual(timeline([parent,{...child,birth_year:null}],relation),[]);
  assert.deepEqual(timeline([parent,child],{...relation,archived_at:'2026-12-17'}),[]);
  assert.deepEqual(timeline([parent,child],{...relation,parentage_kind:'unconfirmed'}),[]);
  const fact = {id:'record',person_id:child.id,fact_type:'birth',event_year:2019,label:'家族が増えた日'};
  assert.deepEqual(timeline([parent,child],relation,[fact]).map(event=>event.label),['家族が増えた日']);
  assert.equal(timeline([parent,child],relation)[0].label,'子ども・花の誕生');
});
