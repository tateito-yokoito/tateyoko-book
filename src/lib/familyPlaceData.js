import {unionFields,supportsUnionDetails} from './treeUnion.js';
import { treeNeighbors } from './familyTreeModel.js';
import { familyMediaMime, uploadFamilyMedia } from './familyStorage.js';
// Free family-place records are person-centred. They never create or update a
// BOOK project, answer, purchase, or question-progress row.
export async function ensureFamilyPlace(client, user, label) {
  if (!user?.id) throw new Error('ログインしてください');
  const { data, error } = await client.rpc('ensure_family_group_home', {
    input_family_name: label || null,
  });
  if (error || !data) throw error || new Error('家族の場所を開けませんでした');
  return data;
}

export async function familyPlacePeople(client, familyId) {
  const { data, error } = await client.rpc('read_family_tree_people',{input_family:familyId});
  if (error) throw error;
  return data || [];
}

export async function familyPlacePublishedBooks(client, personId, contextual = false) {
  const rpcName=contextual ? 'list_contextual_family_place_person_books' : 'list_family_place_person_books';
  const { data, error } = await client.rpc(rpcName, {
    input_person_id: personId,
  });
  if (error) throw error;
  return (data || []).filter(row => row.public_id)
    .sort((a, b) => (Date.parse(b.published_at) || 0) - (Date.parse(a.published_at) || 0));
}

// This is deliberately limited to projects the current session can read under
// existing BOOK RLS. Checkout must use a separate server-side, complete status
// check; an empty result here must never authorize a second purchase.
export async function familyPlaceVisibleBookProjects(client, personId) {
  const { data, error } = await client.from('book_projects')
    .select('id,subject_person_id,owner_user_id,access_status,status,created_at')
    .eq('subject_person_id', personId).order('created_at', { ascending:false });
  if (error) throw error;
  return data || [];
}

export const UNNAMED_PERSON = '名前未登録';

export function personNameParts(person) {
  if (person?.family_name || person?.given_name) return {
    family_name: person.family_name || '', given_name: person.given_name || '',
  };
  // Legacy records have only display_name. Preserve the complete name even
  // when it has no separator; never guess a split within Japanese text.
  const legacyName = person?.display_name === UNNAMED_PERSON ? '' : person?.display_name;
  const parts = String(legacyName || '').trim().split(/[\s\u3000]+/);
  return parts.length > 1
    ? { family_name: parts.shift(), given_name: parts.join(' ') }
    : { family_name: parts[0] || '', given_name: '' };
}

function familyPlacePersonInput(familyId, fields) {
  return {
    input_family_id: familyId,
    input_family_name: fields.family_name.trim(),
    input_given_name: fields.given_name.trim(),
    input_birth_year: fields.birth_year ? Number(fields.birth_year) : null,
    input_birth_month: fields.birth_month ? Number(fields.birth_month) : null,
    input_birth_day: fields.birth_day ? Number(fields.birth_day) : null,
    input_gender: fields.gender || null,
    input_family_name_kana: fields.family_name_kana?.trim() || null,
    input_given_name_kana: fields.given_name_kana?.trim() || null,
  };
}

export async function registerFamilyPlaceSelf(client, familyId, fields) {
  const { data, error } = await client.rpc('register_family_place_self', familyPlacePersonInput(familyId, fields));
  if (error || !data) throw error || new Error('人物を登録できませんでした');
  return data;
}

export async function addFamilyPlacePerson(client, familyId, fields, isSelf, anchorId = null, relation = null, spouseEndReason = null) {
  const input = {
    ...familyPlacePersonInput(familyId, fields),
    input_is_self: Boolean(isSelf),
    input_anchor_id: anchorId,
    input_relation: relation,
    input_maiden_name: fields.maiden_name?.trim() || null,
    input_maiden_name_kana: fields.maiden_name_kana?.trim() || null,
  };
  const { data, error } = relation === 'spouse' && spouseEndReason
    ? typeof spouseEndReason==='object'
      ? await client.rpc('create_family_tree_person_with_union',{...input,input_spouse_end_reason:spouseEndReason.end,
        input_union_kind:spouseEndReason.kind,input_anchor_order:spouseEndReason.anchor,input_other_order:spouseEndReason.other})
      : await client.rpc('create_family_tree_person_with_spouse_end_reason', { ...input, input_spouse_end_reason: spouseEndReason })
    : await client.rpc('create_family_tree_person_with_name_details', input);
  if (error || !data) throw error || new Error('人物を登録できませんでした');
  return data;
}

function familyPlaceProfileFields(fields) {
  const familyName = fields.family_name.trim();
  const givenName = fields.given_name.trim();
  return {
    family_name: familyName || null,
    given_name: givenName || null,
    family_name_kana: fields.family_name_kana?.trim() || null,
    given_name_kana: fields.given_name_kana?.trim() || null,
    display_name: [familyName,givenName].filter(Boolean).join(' ') || UNNAMED_PERSON,
    birth_year: fields.birth_year ? Number(fields.birth_year) : null,
    birth_month: fields.birth_month ? Number(fields.birth_month) : null,
    birth_day: fields.birth_day ? Number(fields.birth_day) : null,
    birth_time: fields.birth_time || null,
    birth_historical_date: fields.birth_historical_date || null,
    is_deceased: fields.is_deceased === true,
    death_year: fields.death_year ? Number(fields.death_year) : null,
    death_month: fields.death_month ? Number(fields.death_month) : null,
    death_day: fields.death_day ? Number(fields.death_day) : null,
    death_historical_date: fields.death_historical_date || null,
    maiden_name: fields.maiden_name?.trim() || null,
    maiden_name_kana: fields.maiden_name_kana?.trim() || null,
    notes: fields.notes?.trim() || null,
    gender: fields.gender || null,
  };
}

export async function updateFamilyPlacePerson(client, personId, fields,
  portraitStoragePath = undefined, portraitSourceStoragePath = undefined,
  previousFields = null) {
  const payload = fields ? familyPlaceProfileFields(fields) : {};
  if (previousFields) {
    const previous = familyPlaceProfileFields(previousFields);
    const changed = new Set(Object.keys(payload).filter(key => payload[key] !== previous[key]));
    // Names and parts of a date must stay consistent in one update.
    for (const group of [
      ['family_name', 'given_name', 'display_name'],
      ['birth_year', 'birth_month', 'birth_day', 'birth_historical_date'],
      ['is_deceased', 'death_year', 'death_month', 'death_day', 'death_historical_date'],
    ]) {
      if (group.some(key => changed.has(key))) group.forEach(key => changed.add(key));
    }
    for (const key of Object.keys(payload)) {
      if (!changed.has(key)) delete payload[key];
    }
  }
  if (portraitStoragePath !== undefined) payload.portrait_storage_path = portraitStoragePath;
  if (portraitSourceStoragePath !== undefined) payload.portrait_source_storage_path = portraitSourceStoragePath;
  if (!Object.keys(payload).length) return payload;
  const { data, error } = await client.from('persons').update(payload)
    .eq('id', personId).select('id').single();
  if (error || !data) throw error || new Error('プロフィールを保存できませんでした');
  return payload;
}

export async function familyPlaceRelations(client, familyId) {
  const query = () => client.from('family_person_relations')
    .select('id,family_id,person_a_id,person_b_id,relation_type,spouse_end_reason,parentage_kind,created_at'
      +(supportsUnionDetails(client)?',union_kind,union_order_a,union_order_b':''))
    .eq('family_id', familyId).order('created_at');
  // Relations can exceed the API row cap even with fewer than 500 people.
  const rows = [];
  const size = 500;
  for (;;) {
    const request = query();
    const paged = !client.operator && !client.localFamilyDemo && typeof request.range === 'function';
    const {data,error} = await (paged ? request.order('id').range(rows.length,rows.length+size-1) : request);
    if (error) throw error;
    rows.push(...(data || []));
    if (!paged || data?.length !== size) return rows;
  }
}

export async function readOwnFamilyRelationInputs(client, familyId) {
  const {data,error} = await client.rpc('read_own_family_relation_inputs',{input_family:familyId});
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function familyRelationDecisions(client, familyId) {
  const { data,error } = await client.from('family_relation_suggestions')
    .select('kind,person_a_id,person_b_id,status').eq('family_id',familyId);
  if (error) throw error;
  return data || [];
}

export async function saveFamilyRelationDecision(client, familyId, suggestion, status) {
  const { data,error } = await client.from('family_relation_suggestions').upsert({
    family_id:familyId,kind:suggestion.kind,person_a_id:suggestion.person_a_id,
    person_b_id:suggestion.person_b_id,status,
  }, { onConflict:'family_id,kind,person_a_id,person_b_id' }).select('id').single();
  if (error || !data) throw error || new Error('関係の確認を保存できませんでした');
}

export async function saveFamilyPlaceRelation(client, familyId, anchorId, otherId, role, existingId = null, spouseEndReason = null, parentage = null) {
  if (!anchorId || !otherId || anchorId === otherId) throw new Error('異なる人物を選んでください');
  let personA = anchorId; let personB = otherId;
  let relationType = 'parent_child';
  if (role === 'father' || role === 'mother' || role === 'parent') {
    personA = otherId; personB = anchorId;
  } else if (role === 'spouse') {
    relationType = 'spouse';
    [personA, personB] = [anchorId, otherId].sort();
  } else if (role !== 'child') throw new Error('関係を選んでください');
  const payload = { family_id: familyId, person_a_id: personA,
    person_b_id: personB, relation_type: relationType,
    ...(relationType==='spouse'?unionFields(spouseEndReason,personA===anchorId)
      : {spouse_end_reason:null,...(supportsUnionDetails(client)?{union_kind:null,union_order_a:null,union_order_b:null}:{})}),
    ...(relationType === 'spouse' || parentage != null ? { parentage_kind:relationType === 'spouse' ? null : parentage } : {}) };
  const query = existingId
    ? client.from('family_person_relations').update(payload).eq('id', existingId)
    : client.from('family_person_relations').insert(payload);
  const { data, error } = await query.select('id').single();
  if (error || !data) throw error || new Error('関係を保存できませんでした');
  return data.id;
}

export async function confirmFamilyPlaceParentage(client, familyId, relationId, kind) {
  const { data, error } = await client.from('family_person_relations').update({ parentage_kind:kind })
    .eq('id',relationId).eq('family_id',familyId).eq('relation_type','parent_child')
    .eq('parentage_kind','unconfirmed').select('id').single();
  if (error || !data) throw error || new Error('親子関係を確認できませんでした');
}

export async function updateFamilyPlaceSpouseEndReason(client, familyId, anchorId, otherId, reason) {
  const [first, second] = [anchorId, otherId].sort();
  const { data, error } = await client.from('family_person_relations').update(unionFields(reason,first===anchorId))
    .eq('family_id',familyId).eq('relation_type','spouse').eq('person_a_id',first).eq('person_b_id',second)
    .select('id').single();
  if (error || !data) throw error || new Error('配偶者との関係を保存できませんでした');
  return data.id;
}

export async function removeFamilyPlaceRelation(client, relationId) {
  const { data, error } = await client.rpc('request_family_relation_archive',{input_relation:relationId});
  if (error || !data) throw error || new Error('関係を解除できませんでした');
}

export async function saveFamilyPlaceSharedParents(client, familyId, childId, parentIds) {
  if (!parentIds.length) return;
  const links = [...new Set(parentIds)].map(parentId => ({
    family_id: familyId, person_a_id: parentId, person_b_id: childId, relation_type: 'parent_child',
  }));
  const { error } = await client.from('family_person_relations').upsert(links, {
    onConflict: 'family_id,relation_type,person_a_id,person_b_id', ignoreDuplicates: true,
  });
  if (error) throw error;
}

export async function uploadFamilyPlacePortrait(client, userId, personId, file) {
  const extension = { 'image/jpeg':'jpg', 'image/png':'png', 'image/webp':'webp' }[file?.type];
  if (!extension || !file.size || file.size > 20_000_000) {
    throw new Error('20MB以下のJPEG・PNG・WebP画像を選んでください');
  }
  const path = `${userId}/${personId}/${crypto.randomUUID()}.${extension}`;
  await uploadFamilyMedia(client, 'family-person-portraits', path, file);
  return path;
}

export async function familyPlacePortraitUrl(client, path) {
  if (!path) return null;
  const { data, error } = await client.storage.from('family-person-portraits').download(path);
  if (error || !data) return null;
  return URL.createObjectURL(data);
}

export async function downloadFamilyPlacePortrait(client, path) {
  const { data, error } = await client.storage.from('family-person-portraits').download(path);
  if (error || !data) throw error || new Error('写真を読み込めませんでした');
  return new File([data], 'profile-portrait-source.jpg', { type: data.type || 'image/jpeg' });
}

export async function familyPlaceFacts(client, personId, includeRelated = false) {
  const original = client.from('family_person_profile_facts')
    .select('*').eq('person_id', personId)
    .order('event_year', { ascending: true, nullsFirst: false })
    .order('event_month', { ascending: true, nullsFirst: false })
    .order('event_day', { ascending: true, nullsFirst: false });
  const [own, linked] = await Promise.all([original, includeRelated
    ? client.rpc('list_family_timeline_with_people', {input_person:personId})
    : {data:[]}]);
  if (own.error || linked.error) throw own.error || linked.error;
  return [...new Map([...(own.data || []),...(linked.data || [])].map(fact => [fact.id,fact])).values()];
}

export async function saveFamilyPlaceFact(client, userId, person, fact) {
  const payload = {
    person_id: person.id, family_id: person.family_id,
    fact_type: fact.fact_type, label: fact.label.trim(),
    event_year: fact.event_year ? Number(fact.event_year) : null,
    event_month: fact.event_month ? Number(fact.event_month) : null,
    event_day: fact.event_day ? Number(fact.event_day) : null,
    detail: fact.detail?.trim() || '', created_by: userId,
  };
  const query = fact.id
    ? client.from('family_person_profile_facts').update(payload).eq('id', fact.id)
    : fact.draft_id ? client.from('family_person_profile_facts').upsert({ ...payload, id: fact.draft_id })
      : client.from('family_person_profile_facts').insert(payload);
  const { data, error } = await query.select('id').single();
  if (error || !data) throw error || new Error('出来事を保存できませんでした');
  return data.id;
}

export function familyPlaceTimeline(person, facts, photos = [], { people = [], relations = [] } = {}) {
  const events = [];
  const entries = facts || [];
  const isOwn = fact => !fact.person_id || fact.person_id === person.id;
  const ownEntries = entries.filter(fact => isOwn(fact) && fact.show_in_timeline !== false && !fact.confirmed_publication);
  const birthPlace = ownEntries.find(fact =>
    fact.fact_type === 'birth' && fact.label === '生まれた場所')?.detail || '';
  const family = treeNeighbors(person?.id, people, relations);
  const confirmedParentage = ({relation}) => !relation.archived_at && relation.parentage_kind !== 'unconfirmed';
  const parentIds = family.parents.filter(confirmedParentage).map(({person:parent}) => parent.id);
  const hasProfileBirth = Boolean(person?.birth_year || person?.birth_time
    || photos.some(photo => photo.profile_event === 'birth-year'));
  const hasProfileDeath = Boolean(person?.death_year || photos.some(photo => photo.profile_event === 'death-year'));
  const birthFact = ownEntries.find(fact => fact.fact_type === 'birth' && fact.event_year);
  const deathFact = ownEntries.find(fact => fact.fact_type === 'death' && fact.event_year);
  const mergedFields = type => {
    const saved = ownEntries.filter(fact => fact.fact_type === type);
    const notes = [...new Set(saved.filter(fact => !(type === 'birth' && birthPlace
      && fact.label === '生まれた場所' && fact.detail === birthPlace))
      .map(fact => fact.detail).filter(Boolean))];
    const relatedPersonIds = [...new Set([...saved.flatMap(fact => fact.related_person_ids || []),
      ...(type === 'birth' ? parentIds : [])])]
      .filter(id => id && id !== person.id);
    return { mergedFactIds:saved.map(fact => fact.id), detail:notes.join('\n\n'),
      ...(relatedPersonIds.length > 0 && { relatedPersonIds }) };
  };
  if (hasProfileBirth) events.push({
    id: 'birth-year', year: person.birth_year,
    month: person.birth_month, day: person.birth_day, historicalDate:person.birth_historical_date,
    time: person.birth_time?.slice(0,5), profileEvent: 'birth-year',
    ...(!person.birth_year && birthFact ? { year: birthFact.event_year, month: birthFact.event_month, day: birthFact.event_day } : {}),
    ...mergedFields('birth'),
    label: birthPlace ? `${birthPlace}で生まれる` : '誕生',
  });
  if (hasProfileDeath) events.push({
    id: 'death-year', year: person.death_year, month: person.death_month, day: person.death_day, historicalDate:person.death_historical_date,
    profileEvent: 'death-year',
    ...(!person.death_year && deathFact ? { year: deathFact.event_year, month: deathFact.event_month, day: deathFact.event_day } : {}),
    ...mergedFields('death'),
    label: '逝去',
  });
  for (const fact of entries) {
    // Birth/death years on Person are the canonical profile fields.
    if (!fact.confirmed_publication && isOwn(fact) && fact.show_in_timeline !== false) {
      if (fact.fact_type === 'birth' && hasProfileBirth) continue;
      if (fact.fact_type === 'death' && hasProfileDeath) continue;
    }
    events.push({ id: fact.id, ...(fact.show_in_timeline === false && {showInTimeline:false}), year: fact.event_year,
      month: fact.event_month, day: fact.event_day,
      ...(fact.confirmed_publication && {confirmed_publication:true}),
      label: fact.label, detail: fact.detail || '',
      ...((fact.related_person_ids?.length || !isOwn(fact)) && {
        relatedPersonIds: [fact.person_id, ...(fact.related_person_ids || [])].filter(id => id && id !== person.id),
      }) });
  }
  // Derive this entry from the visible profile and the current relation. A
  // linked birth fact already appears on this timeline with its own audience.
  const shownBirths = new Set(entries.filter(fact => fact.fact_type === 'birth' && fact.show_in_timeline !== false)
    .map(fact => fact.person_id));
  for (const link of family.children.filter(confirmedParentage)) {
    const {person:child, relation} = link;
    if (!child.birth_year || !child.display_name) continue;
    if (shownBirths.has(child.id)) {
      const linkedFact = entries.find(fact => fact.person_id===child.id && fact.fact_type==='birth' && fact.show_in_timeline!==false);
      const linkedEvent = linkedFact && events.find(event => event.id===linkedFact.id);
      if (linkedEvent) linkedEvent.sourcePersonId=child.id;
      continue;
    }
    shownBirths.add(child.id);
    const role = relation.parentage_kind === 'adoptive'
      ? (child.gender === 'female' ? '養女' : child.gender === 'male' ? '養子' : '子ども')
      : (child.gender === 'female' ? '娘' : child.gender === 'male' ? '息子' : '子ども');
    events.push({
      id:'child-birth:' + child.id, year:child.birth_year,
      month:child.birth_month, day:child.birth_day,
      ...(child.birth_historical_date && {historicalDate:child.birth_historical_date}),
      label:person.gender==='female' && relation.parentage_kind !== 'adoptive'
        ? `${child.display_name}さんを出産` : `${role}・${child.display_name}の誕生`, detail:'',
      relatedPersonIds:[child.id], sourcePersonId:child.id,
    });
  }
  return events.sort((a, b) =>
    (a.year ?? 9999) - (b.year ?? 9999)
    || (a.month ?? 0) - (b.month ?? 0)
    || (a.day ?? 0) - (b.day ?? 0));
}

export async function familyPlaceStories(client, personId, { trialLabels = false } = {}) {
  const { data, error } = await client.from('family_free_stories')
    .select('id,family_id,person_id,question_slot,question_key,question_text,body,transcript_raw,transcript_readable,transcript_essay,visibility,revision,created_at,updated_at')
    .eq('person_id', personId).order('question_slot');
  if (error) throw error;
  if (!data?.length) return [];
  const storyIds = data.map(item => item.id);
  const [{ data: media, error: mediaError }, { data: trial }] = await Promise.all([
    client.from('family_free_story_media').select('story_id,asset_type').in('story_id', storyIds),
    trialLabels ? client.rpc('family_ring_trial_unlinked', {input_story_ids: storyIds}) : { data: [] },
  ]);
  if (mediaError) throw mediaError;
  const unlinkedTrial = new Set((trial || []).map(item => item.story_id));
  const counts = new Map();
  const audioIds = new Set();
  const photoCounts = new Map();
  for (const item of media || []) {
    counts.set(item.story_id, (counts.get(item.story_id) || 0) + 1);
    if (item.asset_type === 'audio') audioIds.add(item.story_id);
    if (item.asset_type === 'photo')
      photoCounts.set(item.story_id, (photoCounts.get(item.story_id) || 0) + 1);
  }
  return data.map(item => ({ ...item, unlinked_trial: unlinkedTrial.has(item.id), media_count: counts.get(item.id) || 0,
    has_audio: audioIds.has(item.id), photo_count: photoCounts.get(item.id) || 0 }));
}

// Read only formally saved BOOK answers. The caller's BOOK RLS decides which
// answers are visible; local recording and writing drafts are never queried.
export async function familyPlaceBookStories(client, personId, projects, freeStories = [], publishedBooks = []) {
  const { data: delegated, error: roleError } = await client.rpc('family_ring_delegated_book_answers', {
    input_person_id: personId,
  });
  if (roleError) throw roleError;
  const ids = [...new Set([
    ...(projects || []).filter(project => project.status === 'active'
      && ['paid', 'gifted', 'legacy'].includes(project.access_status)).map(project => project.id),
    ...publishedBooks.map(book => book.book_project_id).filter(Boolean),
    ...(delegated || []).map(answer => answer.book_project_id),
  ])];
  if (!ids.length) return [];
  const { data: answers, error } = await client.from('answers')
    .select('id,book_project_id,user_question_id,question_id,sequence_order,transcript_edited,transcript_readable,transcript_clean,access_override,answer_personal_only,selected_style,text_revision')
    .eq('subject_person_id', personId).in('book_project_id', ids)
    .order('sequence_order');
  if (error) throw error;
  const { data: editions, error: editionError } = await client.rpc('family_ring_edited_stories', {
    input_person_id: personId,
  });
  if (editionError) throw editionError;
  const byAnswerId = new Map((answers || []).map(answer => [answer.id, answer]));
  for (const answer of delegated || []) byAnswerId.set(answer.id, { ...answer, ring_can_edit:answer.ring_can_edit !== false });
  for (const edition of editions || []) {
    if (!ids.includes(edition.book_project_id)) continue;
    byAnswerId.set(edition.answer_id, {
      ...byAnswerId.get(edition.answer_id), id:edition.answer_id,
      book_project_id:edition.book_project_id, user_question_id:edition.question_id,
      transcript_edited:edition.body,
      access_override:edition.visibility === 'private' ? 'private_forever' : 'inherit',
      text_revision:edition.revision, ring_edition:edition,
    });
  }
  const mediaOnlyIds = [...byAnswerId.values()].filter(answer =>
    !String(answer.transcript_edited || answer.transcript_readable || answer.transcript_clean || '').trim())
    .map(answer => answer.id);
  const mediaAnswerIds = new Set();
  if (mediaOnlyIds.length) {
    const [assetResult, videoResult, ringResult] = await Promise.all([
      client.from('media_assets').select('answer_id').in('answer_id', mediaOnlyIds),
      client.from('video_stories').select('source_answer_id').in('source_answer_id', mediaOnlyIds),
      client.from('family_ring_story_media').select('answer_id').in('answer_id', mediaOnlyIds),
    ]);
    for (const result of [assetResult, videoResult, ringResult]) {
      if (result.error) throw result.error;
      for (const row of result.data || []) mediaAnswerIds.add(row.answer_id || row.source_answer_id);
    }
  }
  const saved = [...byAnswerId.values()].filter(answer =>
    String(answer.transcript_edited || answer.transcript_readable || answer.transcript_clean || '').trim()
      || mediaAnswerIds.has(answer.id) || answer.ring_has_media);
  if (!saved.length) return [];
  const [mediaResult, ringMediaResult] = await Promise.all([
    client.from('media_assets').select('answer_id,asset_type')
      .in('answer_id', saved.map(answer => answer.id)),
    client.from('family_ring_story_media').select('answer_id,storage_path')
      .in('answer_id', saved.map(answer => answer.id)),
  ]);
  if (mediaResult.error) throw mediaResult.error;
  if (ringMediaResult.error) throw ringMediaResult.error;
  const audioAnswerIds = new Set();
  const photoCounts = new Map();
  for (const asset of mediaResult.data || []) {
    if (asset.asset_type === 'audio') audioAnswerIds.add(asset.answer_id);
    if (asset.asset_type === 'photo')
      photoCounts.set(asset.answer_id, (photoCounts.get(asset.answer_id) || 0) + 1);
  }
  for (const asset of ringMediaResult.data || []) {
    if (/\.(?:m4a|webm|aac|mp3|wav|ogg)$/i.test(asset.storage_path || ''))
      audioAnswerIds.add(asset.answer_id);
    else photoCounts.set(asset.answer_id, (photoCounts.get(asset.answer_id) || 0) + 1);
  }
  const questionIds = [...new Set(saved.map(answer => answer.user_question_id).filter(Boolean))];
  const { data: questions, error: questionError } = questionIds.length
    ? await client.from('user_questions')
      .select('id,question_id,question_text_snapshot,custom_question_text,chapter,status,answered_at')
      .in('id', questionIds)
    : { data: [], error: null };
  if (questionError) throw questionError;
  const byId = new Map((questions || []).map(question => [question.id, question]));
  for (const answer of delegated || []) {
    if (answer.ring_question) byId.set(answer.ring_question.id, answer.ring_question);
  }
  const publishedIds = new Set(publishedBooks.map(book => book.book_project_id));
  const isFrozen = answer => answer.ring_frozen ?? publishedIds.has(answer.book_project_id);
  const legacyQuestionIds = [...new Set(saved.filter(answer =>
    !answer.user_question_id && isFrozen(answer))
    .map(answer => answer.question_id).filter(Boolean))];
  const { data: legacyQuestions, error: legacyError } = legacyQuestionIds.length
    ? await client.from('questions').select('id,chapter,content').in('id',legacyQuestionIds)
    : { data:[], error:null };
  if (legacyError) throw legacyError;
  const legacyById = new Map((legacyQuestions || []).map(question => [question.id,question]));
  const freeIds = freeStories.filter(story => story.body || story.transcript_raw || story.media_count)
    .map(story => story.id);
  const { data: mirrors, error: mirrorError } = freeIds.length
    ? await client.rpc('family_ring_mirrored_answers', { input_story_ids:freeIds })
    : { data:[], error:null };
  if (mirrorError) throw mirrorError;
  const mirroredAnswers = new Set((mirrors || []).map(row => row.answer_id));
  return saved.flatMap(answer => {
    const visibility = answer.answer_personal_only || answer.access_override === 'private_forever'
      ? 'private' : 'family';
    if (mirroredAnswers.has(answer.id) && !answer.ring_edition) return [];
    if (answer.ring_edition) return [{
      id:answer.id, book_project_id:answer.book_project_id,
      question_text:answer.ring_edition.question_text,
      body:answer.ring_edition.body,
      visibility:answer.ring_edition.visibility,
      chapter:answer.ring_edition.chapter,
      text_revision:answer.ring_edition.revision,
      selected_style:answer.selected_style || 'readable', sequence_order:answer.sequence_order,
    }];
    if (!answer.user_question_id && isFrozen(answer)) {
      const question = legacyById.get(answer.question_id);
      if (!question) return [];
      return [{ id:answer.id, book_project_id:answer.book_project_id,
        question_text:question.content, chapter:question.chapter || 'その他の語り',
        body:answer.transcript_edited || answer.transcript_readable || answer.transcript_clean,
        visibility,
        text_revision:answer.text_revision, selected_style:answer.selected_style,
        sequence_order:answer.sequence_order }];
    }
    const question = byId.get(answer.user_question_id);
    // BOOK body inclusion does not control the visibility of saved stories in the family ring.
    if (!question || (question.status !== 'answered' && !question.answered_at)) return [];
    return [{ id: answer.id, book_project_id: answer.book_project_id,
      question_text: question?.question_text_snapshot || question?.custom_question_text || '人生の語り',
      body: answer.transcript_edited || answer.transcript_readable || answer.transcript_clean,
      visibility,
      chapter: question.chapter || 'その他の語り',
      text_revision: answer.text_revision, selected_style: answer.selected_style,
      sequence_order: answer.sequence_order }];
  }).map(row => ({ ...row, can_edit:byAnswerId.get(row.id).ring_can_edit === true,
    can_lock:byAnswerId.get(row.id).ring_can_lock === true && isFrozen(byAnswerId.get(row.id)),
    question_id:byAnswerId.get(row.id).user_question_id,
    can_delete:projects.some(project => project.id === row.book_project_id && project.canDeleteStory)
      && Boolean(byAnswerId.get(row.id).user_question_id) && !isFrozen(byAnswerId.get(row.id)),
    confirmed:isFrozen(byAnswerId.get(row.id)),
    has_audio: audioAnswerIds.has(row.id) || Boolean(byAnswerId.get(row.id).ring_has_audio),
    photo_count: Math.max(photoCounts.get(row.id) || 0, byAnswerId.get(row.id).ring_photo_count || 0) }));
}

// A signed URL outlives a privacy change. Keep media behind the current JWT
// and release each browser object URL when the reading surface closes.
export async function familyPlaceBookMedia(client, answerId, options = {}) {
  const { data: assets, error } = await client.from('media_assets')
    .select('id,answer_id,asset_type,storage_path').eq('answer_id', answerId);
  if (error) throw error;
  const byId = new Map((assets || []).map(asset => [asset.id,asset]));
  if (options.delegated) {
    for (const asset of await familyPlaceDelegatedAnswerMedia(client,answerId)) byId.set(asset.id,asset);
  }
  const { data: videos, error: videoError } = await client.from('video_stories')
    .select('id,source_answer_id,video_storage_path,status')
    .eq('source_answer_id', answerId);
  if (videoError) throw videoError;
  const { data: ringPhotos, error: ringPhotoError } = await client.from('family_ring_story_media')
    .select('id,answer_id,storage_path' + (options.recordReuse ? ',record_asset_id' : '')).eq('answer_id', answerId);
  if (ringPhotoError) throw ringPhotoError;
  const sources = [
    ...[...byId.values()].filter(item => ['photo','audio'].includes(item.asset_type))
      .map(item => ({ id:item.id, kind:item.asset_type, bucket:item.asset_type === 'photo' ? 'photos' : 'audio', path:item.storage_path })),
    ...(videos || []).filter(item => item.status === 'ready' && item.video_storage_path)
      .map(item => ({ id:item.id, kind:'video', bucket:'videos', path:item.video_storage_path })),
    ...(ringPhotos || []).map(item => ({ id:item.id,
      kind:/\.(?:m4a|webm|aac|mp3|wav|ogg)$/i.test(item.storage_path || '') ? 'audio' : 'photo',
      bucket:'family-ring-media', path:item.storage_path, recordAssetId:item.record_asset_id })),
  ];
  const selected = sources.filter(source => !options.kind || source.kind === options.kind)
    .slice(0, options.limit || undefined);
  const opened = [];
  try {
    for (const source of selected) {
      const result = source.bucket==='family-ring-media' && source.path.startsWith('record-ref/')
        ? await client.functions.invoke('read-family-story-attachment',{body:{id:source.id,kind:'ring-record-book'}})
        : await client.storage.from(source.bucket).download(source.path);
      if (result.error || !result.data) throw result.error || new Error('メディアを開けませんでした');
      const mime = result.response?.headers.get('X-Media-Type');
      const blob = mime ? result.data.slice(0,result.data.size,mime) : result.data;
      opened.push({ ...source, url:URL.createObjectURL(blob) });
    }
    return opened;
  } catch (cause) {
    revokeFamilyPlaceMediaUrls(opened);
    throw cause;
  }
}

export async function familyPlaceDelegatedAnswerMedia(client,answerId) {
  const {data,error} = await client.rpc('family_ring_delegated_answer_media',{input_answer_id:answerId});
  if (error) throw error;
  return data || [];
}

export async function addFamilyRingPhoto(client, userId, story, personId, file) {
  const mime = file.type.split(';')[0];
  const ext = ({ 'image/jpeg':'jpg', 'image/png':'png', 'image/webp':'webp' })[mime];
  if (!ext || !file.size || file.size > 30_000_000)
    throw new Error('JPEG・PNG・WebPの写真を30MB以内で選んでください。');
  const path = `${userId}/${story.id}/${crypto.randomUUID()}.${ext}`;
  const bucket = client.storage.from('family-ring-media');
  await uploadFamilyMedia(client, 'family-ring-media', path, file);
  const { error } = await client.from('family_ring_story_media').insert({
    answer_id:story.id, person_id:personId, storage_path:path, uploaded_by:userId,
  });
  if (error) {
    await bucket.remove([path]).catch(() => {});
    throw error;
  }
}

// A self-purchased BOOK has no family_subject_bindings row. Its answer photos
// use the same media_assets/photos path as the BOOK editor, not family_uploads.
export async function addPersonalBookStoryPhoto(client, user, story, person, file) {
  const mime = file.type.split(';')[0];
  const ext = ({ 'image/jpeg':'jpg', 'image/png':'png', 'image/webp':'webp' })[mime];
  if (!ext || !file.size || file.size > 25 * 1024 * 1024)
    throw new Error('JPEG・PNG・WebPの写真を25MB以内で選んでください。');
  const { data:answer, error:answerError } = await client.from('answers')
    .select('id,user_id,book_project_id,subject_person_id')
    .eq('id', story.id).maybeSingle();
  if (answerError || !answer || answer.user_id !== user.id
    || answer.book_project_id !== story.projectId
    || answer.subject_person_id !== person.id)
    throw new Error('本人の制作中BOOKの語りだけ写真を追加できます。');
  const path = `${user.id}/${story.projectId}/${story.id}/photo-${crypto.randomUUID()}.${ext}`;
  const bucket = client.storage.from('photos');
  const uploaded = await bucket.upload(path,file,{ contentType:mime,upsert: false, cacheControl: '0' });
  if (uploaded.error) throw uploaded.error;
  const { error } = await client.from('media_assets').insert({
    answer_id:story.id, user_id:user.id, family_id:person.family_id,
    book_project_id:story.projectId, person_id:person.id,
    asset_type:'photo', storage_path:path,
    meta_json:{ source:'year_ring', content_type:mime },
  });
  if (error) {
    await bucket.remove([path]).catch(() => {});
    throw error;
  }
}

export async function updateFamilyPlaceBookStory(client, story, body, locked) {
  const { data, error } = await client.rpc('family_ring_update_book_story', {
    input_answer_id: story.id,
    input_expected_revision: story.text_revision,
    input_body: body,
    input_private: locked,
  });
  if (error || !data) throw error || new Error('語りを更新できませんでした。');
  return { ...story, body:data.body, visibility:data.private ? 'private' : 'family',
    text_revision:data.text_revision };
}

export async function setCompletedBookStoryVisibility(client, story, locked) {
  const { data, error } = await client.rpc('family_ring_set_completed_visibility', {
    input_answer_id:story.id, input_expected_revision:story.text_revision, input_private:locked,
  });
  if (error?.code === '40001') throw new Error('語りが更新されました。開き直してからお試しください。');
  if (error || !data) throw error || new Error('公開範囲を変更できませんでした。');
  return { ...story, visibility:data.private ? 'private' : 'family', text_revision:data.text_revision };
}

export async function getOrCreateFamilyPlaceStory(client, userId, person, question, visibility) {
  const existing = await client.from('family_free_stories').select('*')
    .eq('person_id', person.id).eq('question_slot', question.slot).maybeSingle();
  if (existing.error) throw existing.error;
  if (existing.data) return existing.data;
  // A story SELECT policy checks the stored row. Read it in the next request;
  // INSERT ... RETURNING cannot see it through that policy in the same command.
  const { error } = await client.from('family_free_stories').insert({
    family_id: person.family_id, person_id: person.id,
    question_slot: question.slot, question_key: question.id,
    question_text: question.text, visibility, created_by: userId,
  });
  if (error && error.code !== '23505') throw error;
  const saved = await client.from('family_free_stories').select('*')
    .eq('person_id', person.id).eq('question_slot', question.slot).single();
  if (saved.error || !saved.data) throw saved.error || new Error('記録を開けませんでした');
  return saved.data;
}

export async function saveFamilyPlaceStory(client, story, values) {
  const { data, error } = await client.from('family_free_stories')
    .update({
      body: values.body, transcript_raw: values.transcript_raw,
      transcript_readable: values.transcript_readable,
      transcript_essay: values.transcript_essay,
      revision: story.revision + 1, updated_at: new Date().toISOString(),
    }).eq('id', story.id).eq('revision', story.revision)
    .select('*').maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('別の端末で変更されました。再読み込みして確認してください');
  return data;
}

export async function setFamilyPlaceStoryVisibility(client, story, visibility) {
  if (!['private', 'family'].includes(visibility)) throw new Error('公開範囲を選んでください');
  const { data, error } = await client.from('family_free_stories')
    .update({ visibility, revision: story.revision + 1, updated_at: new Date().toISOString() })
    .eq('id', story.id).eq('revision', story.revision).select('*').maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('別の端末で変更されました。再読み込みして確認してください');
  return data;
}

export async function familyPlaceMedia(client, storyId, options = {}) {
  const { data, error } = await client.from('family_free_story_media')
    .select('id,story_id,asset_type,storage_bucket,storage_path,duration_seconds,created_at' + (options.recordReuse ? ',record_asset_id' : ''))
    .eq('story_id', storyId).order('created_at');
  if (error) throw error;
  const selected = (data || []).filter(item => !options.kind || item.asset_type === options.kind)
    .slice(0, options.limit || undefined);
  const opened = [];
  try {
    for (const item of selected) {
      // Download through the caller's JWT each time. A signed URL would remain
      // usable after a key or collaborator permission changes.
      const downloaded = await client.functions.invoke('read-family-story-attachment', {
        body: { id:item.id, ...(item.storage_path.startsWith('record-ref/') ? { kind:'ring-record-free' } : {}) },
      });
      if (downloaded.error || !downloaded.data) throw downloaded.error || new Error('メディアを開けません');
      const mime = downloaded.response?.headers.get('X-Media-Type');
      const blob = mime ? downloaded.data.slice(0, downloaded.data.size, mime) : downloaded.data;
      opened.push({ ...item, recordAssetId:item.record_asset_id, url: URL.createObjectURL(blob) });
    }
    return opened;
  } catch (cause) {
    revokeFamilyPlaceMediaUrls(opened);
    throw cause;
  }
}

export function revokeFamilyPlaceMediaUrls(items) {
  for (const item of items || []) {
    if (item.url?.startsWith('blob:')) URL.revokeObjectURL(item.url);
  }
}

export async function addFamilyPlaceMedia(client, userId, storyId, file, kind, durationSeconds = null) {
  if (!['photo', 'audio'].includes(kind) || !file?.size) throw new Error('ファイルを選んでください');
  const mime = familyMediaMime(file);
  const ext = kind === 'photo' ? ({ 'image/png':'png', 'image/webp':'webp', 'image/jpeg':'jpg' })[mime]
    : ({ 'audio/mp4':'mp4', 'audio/webm':'webm', 'audio/mpeg':'mp3', 'audio/aac':'aac',
      'audio/ogg':'ogg', 'audio/wav':'wav', 'audio/x-wav':'wav' })[mime];
  if (!ext) throw new Error('対応する形式のファイルを選んでください。');
  const path = `${userId}/${storyId}/${crypto.randomUUID()}.${ext}`;
  // Large family recordings use the existing story bucket. The shared BOOK
  // audio bucket retains its pre-quota limits and the legacy projection.
  const bucket = kind === 'photo' ? 'photos' : file.size > 50 * 1024 * 1024 ? 'family-free-media' : 'audio';
  await uploadFamilyMedia(client, bucket, path, file);
  const { data, error } = await client.from('family_free_story_media').insert({
    story_id: storyId, asset_type: kind, storage_bucket: bucket, storage_path: path,
    uploaded_by: userId, duration_seconds: durationSeconds,
  }).select('id').single();
  if (error || !data) {
    await client.storage.from(bucket).remove([path]).catch(() => {});
    throw error || new Error('ファイルの登録に失敗しました');
  }
  return { id: data.id, path };
}

// Existing personal answers only. Use the same owner restrictions as BOOK photos.
export async function attachPersonalAudio(client,userId,answerId,file,seconds){
  if(client.attachMedia)return client.attachMedia(answerId,file,'book',{seconds})
  const {data:a,error}=await client.from('answers').select('user_id,subject_person_id,book_project_id').eq('id',answerId).single()
  if(error||!a||a.user_id!==userId)throw Error('この語りには追加できません。')
  const p=a.book_project_id
  const {data:book}=await client.from('book_projects').select('family_id').eq('id',p).eq('owner_user_id',userId).eq('status','active').single()
  const {data:work}=await client.rpc('get_book_work',{input_project_id:p})
  const {data:existing}=await client.from('media_assets').select('id').eq('answer_id',answerId).eq('asset_type','audio')
  if(!book||!work||work.confirmed_at||!existing||existing.length>=5)throw Error('制作中の語りに音声を5本まで追加できます。')
  const path=userId+'/'+p+'/'+answerId+'/audio-'+crypto.randomUUID()+'.mp4'
  await uploadFamilyMedia(client,'audio',path,file.slice(0,file.size,'audio/mp4'))
  const res=await client.from('media_assets').insert({answer_id:answerId,user_id:userId,book_project_id:p,
    family_id:book.family_id,person_id:a.subject_person_id,asset_type:'audio',storage_path:path,meta_json:{seconds,content_type:'audio/mp4'}})
  if(res.error){await client.storage.from('audio').remove([path]);throw Error('音声を登録できませんでした。')}
}
