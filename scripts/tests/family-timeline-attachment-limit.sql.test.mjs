import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { timelinePhotosForEvent, validateTimelinePhotos } from '../../src/lib/familyTimelinePhotos.js';

test('the picker counts photos and videos together, including saved attachments', () => {
  const photo = { type:'image/jpeg', size:100 };
  const video = { type:'video/mp4', size:200 };
  assert.doesNotThrow(() => validateTimelinePhotos([photo, video], 8));
  assert.throws(() => validateTimelinePhotos([photo, video], 9), /合わせて10件/);
  assert.throws(() => validateTimelinePhotos([video], 10), /合わせて10件/);
  const ready = [
    { profile_event:'birth-year', asset_type:'video' },
    { fact_id:'birth-fact', asset_type:'photo' },
    { fact_id:'another-fact', asset_type:'photo' },
  ];
  assert.deepEqual(timelinePhotosForEvent(ready, { id:'birth-year', mergedFactIds:['birth-fact'] }), ready.slice(0, 2));
});

test('the DB rejects the eleventh completed attachment and allows replacement', async () => {
  const { PGlite } = await import(process.env.QA_PGLITE_PATH || '@electric-sql/pglite');
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema family_private;
      create table public.persons (id integer primary key, birth_year integer, birth_time time, death_year integer);
      create table public.family_person_profile_facts (id integer primary key, fact_type text not null);
      create table public.family_timeline_photos (
        id integer primary key, person_id integer not null, fact_id integer, profile_event text,
        ready boolean not null default false, asset_type text not null default 'photo', caption text
      );
      insert into public.persons values (1, 1954, null, null);
      insert into public.family_person_profile_facts values (1, 'birth'), (2, 'residence');
      insert into public.family_timeline_photos(id,person_id,fact_id,ready,asset_type)
        select n,1,1,true,case when n % 2 = 0 then 'photo' else 'video' end from generate_series(1,9) n;
      grant select, insert, delete, update(ready,caption) on public.family_timeline_photos to authenticated;
    `);
    const migration = new URL('../../supabase/migrations/20261205123040_family_timeline_attachment_limit.sql', import.meta.url);
    await db.exec(await readFile(migration, 'utf8'));
    await db.exec("set role authenticated; insert into public.family_timeline_photos(id,person_id,profile_event) values (10,1,'birth-year'),(11,1,'birth-year');");
    await db.exec('update public.family_timeline_photos set ready=true where id=10;');
    const finalize = id => db.exec(`update public.family_timeline_photos set ready=true where id=${id};`);
    await assert.rejects(finalize(11), { code:'PT409', message:'timeline_attachment_limit' });
    await assert.rejects(db.exec("insert into public.family_timeline_photos(id,person_id,fact_id,ready) values (12,1,1,true);"), { code:'PT409' });
    await db.exec("update public.family_timeline_photos set caption='caption edit',ready=true where id=10;");
    await db.exec('insert into public.family_timeline_photos(id,person_id,fact_id,ready) values (13,1,2,true);');
    await db.exec('delete from public.family_timeline_photos where id=1;');
    await finalize(11);
    const result = await db.query('select ready from public.family_timeline_photos where id=11');
    assert.equal(result.rows[0].ready, true);
  } finally { await db.close(); }
});
