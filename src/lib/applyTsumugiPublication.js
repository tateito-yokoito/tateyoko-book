// Published samples use their own IDs so visitor-created demo records survive
// publication updates. They are reconstructed from the current release on entry.
const prefix = 'tsumugi-public-';

export function applyTsumugiPublication(state, publication) {
  const local = items => (items || []).filter(item => !item.id.startsWith(prefix));
  const personIds = new Set(state.people.map(person => person.id));
  const records = local(state.records);
  const stories = local(state.stories);
  const mediaRows = local(state.mediaRows);
  const media = Object.fromEntries(Object.entries(state.media || {}).filter(([id]) => !id.startsWith(prefix)));

  for (const row of publication.records || []) {
    const people = row.personIds.filter(id => personIds.has(id));
    if (people.length) records.push({...row, id:prefix + row.id, personIds:people, kind:'photo'});
  }
  for (const row of publication.stories || []) {
    if (!personIds.has(row.personId)) continue;
    const storyId = prefix + row.id;
    stories.push({
      id:storyId, family_id:'demo-family', person_id:row.personId,
      question_slot:100 + row.slot, question_key:row.key, question_text:row.question,
      body:row.body, visibility:'family', revision:1, created_at:row.updatedAt, updated_at:row.updatedAt,
    });
    row.clips.forEach((clip, index) => {
      const id = storyId + '-' + index;
      media[id] = clip;
      mediaRows.push({id, story_id:storyId, storage_path:id, storage_bucket:'family-free-media',
        asset_type:'audio', created_at:row.updatedAt});
    });
  }
  return {...state, records, stories, mediaRows, media};
}

export function tsumugiHomeGrowth(publication = {}, people, now = Date.now()) {
  const visible = new Set(people.map(person => person.id));
  const records = (publication.records || []).filter(record => record.personIds.some(id => visible.has(id)));
  const stories = (publication.stories || []).filter(story => visible.has(story.personId));
  const entry = (kind, row, personId, at, title) => ({
    id:prefix + row.id, key:kind + ':' + row.id, kind, person_id:personId, at, title, count:1,
  });
  const cutoff = now - 30 * 24 * 60 * 60 * 1000;
  const updates = [
    ...records.map(row => entry('memory',row,row.personIds.find(id => visible.has(id)),row.createdAt,row.title)),
    ...stories.map(row => entry('story',row,row.personId,row.updatedAt,row.question)),
  ].filter(({at}) => {
    const timestamp = Date.parse(at);
    return timestamp > cutoff && timestamp <= now;
  }).sort((a,b) => Date.parse(b.at) - Date.parse(a.at));

  return {
    status:'ready',
    stats:{ people:{total:people.length}, memories:{total:records.length} },
    summary:{ count:updates.length },
    news:updates.slice(0,5),
  };
}
