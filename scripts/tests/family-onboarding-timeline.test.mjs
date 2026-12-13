import assert from 'node:assert/strict';
import test from 'node:test';
import { timelinePhotosForEvent } from '../../src/lib/familyTimelinePhotos.js';
import { familyPlaceTimeline } from '../../src/lib/familyPlaceData.js';

test('a partial birth date stays partial and the birthplace appears in the same event', () => {
  const person = { birth_year: 1983, birth_month: null, birth_day: null };
  const facts = [{ id: 'birth-place', fact_type: 'birth', label: '生まれた場所',
    event_year: 1983, event_month: null, event_day: null, detail: '岩手県奥州市' }];
  const timeline = familyPlaceTimeline(person, facts);
  assert.equal(timeline.length, 1);
  const [event] = timeline;
  const { id, year, month, day, label, detail } = event;
  assert.deepEqual({ id, year, month, day, label, detail }, { id: 'birth-year', year: 1983,
    month: null, day: null, label: '岩手県奥州市で生まれる', detail: '' });
  assert.equal(event.profileEvent, event.id);
  const attachment = { fact_id: 'birth-place' };
  assert.deepEqual(timelinePhotosForEvent([attachment, { fact_id: 'unrelated' }], event), [attachment]);
});

test('without a birth year, a birthplace never invents January 1', () => {
  const facts = [{ id: 'birth-place', fact_type: 'birth', label: '生まれた場所',
    event_year: null, event_month: null, event_day: null, detail: '岩手県奥州市' }];
  assert.deepEqual(familyPlaceTimeline({}, facts), [{ id: 'birth-place', year: null,
    month: null, day: null, label: '生まれた場所', detail: '岩手県奥州市' }]);
});

test('a profile birth event keeps supplemental notes and related people from merged registrations', () => {
  const person = { id:'child',birth_year:2019,birth_month:4,birth_day:12 };
  const [event] = familyPlaceTimeline(person,[
    { id:'place',person_id:'child',fact_type:'birth',label:'生まれた場所',detail:'盛岡' },
    { id:'birth',person_id:'child',fact_type:'birth',label:'誕生',detail:'家族でお祝いした',
      related_person_ids:['child','parent','parent'] },
  ]);
  assert.equal(event.label,'盛岡で生まれる');
  assert.equal(event.detail,'家族でお祝いした');
  assert.deepEqual(event.mergedFactIds,['place','birth']);
  assert.deepEqual(event.relatedPersonIds,['parent']);
});
