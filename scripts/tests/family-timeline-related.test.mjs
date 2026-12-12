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
