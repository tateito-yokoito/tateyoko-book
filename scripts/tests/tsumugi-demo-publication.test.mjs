import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { addMediaSize } from '../../supabase/functions/tsumugi-demo/media.js';
import { createPublishedFamilyDemo } from '../../src/lib/familyPlacePublicDemo.js';
import { applyTsumugiPublication } from '../../src/lib/applyTsumugiPublication.js';
import { extendedPublicFamilyDemoTree } from '../../src/lib/familyTreeDemoData.js';

const tree = extendedPublicFamilyDemoTree();
const published = {
  records:[{id:'photo',personIds:['self'],sourceUrl:'data:image/jpeg;base64,YQ=='}],
  stories:[{id:'story',personId:'self',slot:1,key:'childhood',question:'幼い頃は？',body:'家族のお話',clips:['data:audio/mp4;base64,Yg==']}],
};

test('the editorial tree IDs match the published demo IDs', () => {
  const fixture = JSON.parse(readFileSync(new URL('../../supabase/functions/tsumugi-demo/people.json', import.meta.url)));
  assert.equal(Object.keys(fixture.people).length, tree.people.length);
  for (const {id} of tree.people) {
    const hash = createHash('md5').update(fixture.familyId + ':' + id).digest('hex');
    const uuid = hash.replace(/^(........)(....)(....)(....)(............)$/, '$1-$2-$3-$4-$5');
    assert.equal(fixture.people[uuid], id);
  }
});

test('published records coexist with the visitor’s own records and are replaceable', () => {
  const original = {...tree, records:[{id:'local-photo'}], stories:[{id:'local-story'}],
    mediaRows:[{id:'local-media'}], media:{'local-media':'local'}};
  const first = applyTsumugiPublication(original, published);
  const second = applyTsumugiPublication(first, published);
  assert.deepEqual(second, first);
  assert.equal(first.records.at(-1).id, 'tsumugi-public-photo');
  assert.equal(first.stories.at(-1).person_id, 'self');
  assert.equal(first.media['tsumugi-public-story-0'], published.stories[0].clips[0]);
  assert.deepEqual(applyTsumugiPublication(first, {}), original);
});

test('the demo publication allows exactly 1 GB of media', () => {
  assert.equal(addMediaSize(999_999_999, 1), 1_000_000_000);
  assert.throws(() => addMediaSize(1_000_000_000, 1), /1GB/);
  assert.throws(() => addMediaSize(0, 0), /ファイル形式/);
});

test('published photos and recordings can load separately from signed storage URLs', async (t) => {
  const base = 'https://test.supabase.co/storage/v1/object/sign/tsumugi-demo-media/published/release/';
  const imageUrl = base + '0?token=photo';
  const audioUrl = base + '1?token=audio';
  t.mock.method(globalThis, 'fetch', async url => {
    assert.ok([imageUrl, audioUrl].includes(url.href));
    const isPhoto = url.href === imageUrl;
    return new Response(isPhoto ? 'photo' : 'voice', {
      headers: { 'Content-Type': isPhoto ? 'image/jpeg' : 'audio/mp4' },
    });
  });

  const demo = createPublishedFamilyDemo({
    records: [{ ...published.records[0], sourceUrl: imageUrl }],
    stories: [{ ...published.stories[0], clips: [audioUrl] }],
  });
  const shelf = demo.recordShelf('self');
  const record = (await shelf.load()).find(row => row.id === 'tsumugi-public-photo');
  const photo = await shelf.loadMedia(record);
  assert.equal(photo.type, 'image/jpeg');
  assert.equal(await photo.text(), 'photo');
  const { data, error } = await demo.client.functions.invoke('read-family-story-attachment', {
    body: { id: 'tsumugi-public-story-0' },
  });
  assert.equal(error, null);
  assert.equal(data.type, 'audio/mp4');
  assert.equal(await data.text(), 'voice');
});
