import {unionFields} from './treeUnion.js';
import { applyTsumugiPublication, tsumugiHomeGrowth } from './applyTsumugiPublication.js';
import { extendedPublicFamilyDemoTree, publicFamilyDemoTree } from './familyTreeDemoData.js';
import { needsParentageConfirmation } from './familyTreeModel.js';
import { UNNAMED_PERSON } from './familyPlaceData.js';

// Local data source for the public, unauthenticated family-tree experience.
// It implements only the Supabase operations used by the shared family UI.
// Nothing in this module sends demo input to a server.
const KEY = 'tateyoko.public-family-demo.v2';
const FAMILY_ID = 'demo-family';
const USER_ID = 'demo-user';
const uid = () => crypto.randomUUID();
const clone = value => structuredClone(value);
const demoTreeVersion = 1;
const publicDemoPortraits = new Map([
  ['self','/site/tsumugi-demo-makoto.jpg'],
  ['spouse','/site/tsumugi-demo-yumi.jpg'],
  ['child','/site/tsumugi-demo-haru.jpg'],
  ['daughter','/site/tsumugi-demo-aoi.jpg'],
  ['father','/site/tsumugi-demo-kenichi.jpg'],
  ['fathers-father','/site/tsumugi-demo-giichi.jpg'],
  ['fathers-mother','/site/tsumugi-demo-shizue.jpg'],
  ['great-grandfather','/site/tsumugi-demo-konosuke.jpg'],
  ['great-grandmother','/site/tsumugi-demo-toki.jpg'],
]);

export { publicFamilyDemoTree };

function expandDemoTree(state) {
  if (state.demoTreeVersion === demoTreeVersion) return state;
  const originalIds = new Set(publicFamilyDemoTree().people.map(person => person.id));
  const { people,relations } = extendedPublicFamilyDemoTree();
  const existing = new Set(state.people.map(person => person.id));
  const added = people.filter(person => !originalIds.has(person.id) && !existing.has(person.id));
  const addedIds = new Set(added.map(person => person.id));
  const present = id => existing.has(id) || addedIds.has(id);
  const newRelations = relations.filter(({ person_a_id:a,person_b_id:b }) =>
    present(a) && present(b) && (addedIds.has(a) || addedIds.has(b)));
  return { ...state, demoTreeVersion, people:[...state.people,...added], relations:[...state.relations,...newRelations] };
}

function createDemoStore(tree,storageKey,upgrade,publication) {
  const seed = () => ({ ...tree(), decisions:[], facts:[], stories:[], mediaRows:[], records:[],
    timelinePhotos:[], media:{}, sessionId:uid() });
  let memory = null;
  const read = () => {
    if (memory) return memory;
    try {
      const raw = sessionStorage.getItem(storageKey);
      const previous = raw ? JSON.parse(raw) : seed();
      memory = upgrade ? upgrade(previous) : previous;
      if (publication) memory = applyTsumugiPublication(memory, publication);
      memory.stories ||= [];
      memory.mediaRows ||= [];
      if (Array.isArray(memory.memories)) {
        memory.records ||= [];
        const imported = new Set(memory.records.map(record => record.id));
        for (const item of memory.memories) {
          if (imported.has(item.id)) continue;
          const [year,month,day] = (item.event_date || '').split('-').map(Number);
          memory.records.push({
            id:item.id, kind:'photo', title:item.title, memo:item.comment, year, month, day,
            createdAt:item.created_at, personIds:[item.person_id], sourceUrl:item.photo_url,
          });
          imported.add(item.id);
        }
        delete memory.memories;
      }
      memory.records ||= [];
      memory.timelinePhotos ||= [];
      if (raw && memory !== previous) {
        try { write(); } catch { /* Keep the upgraded data in memory if storage is full. */ }
      }
    } catch { memory = publication ? applyTsumugiPublication(seed(), publication) : seed(); }
    return memory;
  };
  const write = () => {
    try { sessionStorage.setItem(storageKey, JSON.stringify(publication ? applyTsumugiPublication(memory, {}) : memory)); }
    catch { throw new Error('ブラウザの一時保存領域がいっぱいです。写真を小さくしてお試しください。'); }
  };
  const restore = state => { memory = state; };
  return { read,write,restore,reset:() => { memory = publication ? applyTsumugiPublication(seed(), publication) : seed(); write(); } };
}

function rows(table,state) {
  const name = { persons:'people', family_person_relations:'relations',
    family_relation_suggestions:'decisions', family_person_profile_facts:'facts',
    family_free_stories:'stories', family_free_story_media:'mediaRows', family_timeline_photos:'timelinePhotos' }[table];
  if (name) return state[name];
  if (['user_person_links','book_projects','profiles'].includes(table))
    return table === 'user_person_links' ? [{ user_id:USER_ID, person_id:'self', role:'self' }] : [];
  throw new Error(`公開デモでは ${table} を利用できません`);
}
function validateRelation(state,candidate,oldId = null) {
  const { person_a_id:a, person_b_id:b, relation_type:type } = candidate;
  if (candidate.spouse_end_reason != null && (type !== 'spouse'
    || !['widowed',candidate.union_kind==='partnership'?'separated':'divorced'].includes(candidate.spouse_end_reason))) throw new Error('配偶者との関係を確認してください');
  if (!state.people.some(p => p.id === a) || !state.people.some(p => p.id === b) || a === b)
    throw new Error('異なる登録済み人物を選んでください');
  const others = state.relations.filter(r => r.id !== oldId);
  if (others.some(r => r.relation_type === type
    && r.person_a_id === a && r.person_b_id === b)) throw new Error('同じ関係は登録済みです');
  if (type === 'parent_child') {
    const visited = new Set(); const queue = [b];
    for (const id of queue) {
      if (id === a) throw new Error('親子関係が循環します');
      for (const row of others.filter(r => r.relation_type === type && r.person_a_id === id)) {
        if (!visited.has(row.person_b_id)) { visited.add(row.person_b_id); queue.push(row.person_b_id); }
      }
    }
  }
}
function flagParentage(state, relation) {
  if (relation.relation_type === 'parent_child' && relation.parentage_kind == null
    && needsParentageConfirmation(state.people,state.relations,relation.person_a_id,relation.person_b_id)) {
    relation.parentage_kind = 'unconfirmed';
  }
}

function relationFromRole(anchorId, otherId, role) {
  let a = anchorId; let b = otherId; let type = 'parent_child';
  if (['father','mother','parent'].includes(role)) { a = otherId; b = anchorId; }
  else if (role === 'spouse') { type = 'spouse'; [a,b] = [anchorId,otherId].sort(); }
  else if (role !== 'child') throw new Error('関係を選んでください');
  return { family_id:FAMILY_ID, person_a_id:a, person_b_id:b, relation_type:type };
}

class Query {
  constructor(store, table, action = 'select', payload = null, options = {}) {
    this.store = store;
    this.table = table; this.action = action; this.payload = payload;
    this.options = options;
    this.filters = []; this.sorts = []; this.maximum = null;
  }
  select() { return this; }
  eq(key,value) { this.filters.push(row => row[key] === value); return this; }
  in(key,values) { this.filters.push(row => values.includes(row[key])); return this; }
  order(key,{ascending = true} = {}) { this.sorts.push([key,ascending]); return this; }
  limit(n) { this.maximum = n; return this; }
  single() { return this.run('single'); }
  maybeSingle() { return this.run('maybe'); }
  then(resolve,reject) { return this.run().then(resolve,reject); }
  async run(mode = 'many') {
    const { read,write,restore } = this.store;
    const state = read();
    const before = this.action === 'select' ? null : clone(state);
    try {
      const source = rows(this.table,state);
      let matched = source.filter(row => this.filters.every(fn => fn(row)));
      let result;
      if (this.action === 'select') {
        result = [...matched];
        for (const [key,ascending] of this.sorts.reverse()) result.sort((a,b) =>
          (a[key] > b[key] ? 1 : a[key] < b[key] ? -1 : 0) * (ascending ? 1 : -1));
        if (this.maximum != null) result = result.slice(0,this.maximum);
      } else if (this.action === 'insert' || this.action === 'upsert') {
        const incoming = (Array.isArray(this.payload) ? this.payload : [this.payload]).map(item => ({ ...item }));
        for (const item of incoming) {
          if (this.table === 'family_person_profile_facts' && this.action === 'upsert') {
            const existing = source.find(row => row.id === item.id);
            if (existing) { Object.assign(existing,item); continue; }
          }
          if (this.table === 'family_timeline_photos') {
            item.ready = false;
            item.storage_path = item.created_by + '/' + item.id;
          }
          if (this.table === 'family_free_stories') {
            item.revision ||= 1;
            item.body ||= '';
            item.transcript_raw ||= '';
            item.transcript_readable ||= '';
            item.transcript_essay ||= '';
            item.updated_at ||= new Date().toISOString();
          }
          if (this.table === 'family_person_relations') {
            if (this.options.ignoreDuplicates && source.some(row => row.family_id === item.family_id
              && row.relation_type === item.relation_type && row.person_a_id === item.person_a_id
              && row.person_b_id === item.person_b_id)) continue;
            validateRelation(state,item);
            flagParentage(state,item);
          }
          if (this.table === 'family_relation_suggestions') {
            const existing = source.find(row => row.family_id === item.family_id && row.kind === item.kind
              && row.person_a_id === item.person_a_id && row.person_b_id === item.person_b_id);
            if (existing) { Object.assign(existing,item); item.id = existing.id; continue; }
          }
          item.id ||= uid(); item.created_at ||= new Date().toISOString(); source.push(item);
        }
        result = incoming;
      } else if (this.action === 'update') {
        for (const row of matched) {
          if (this.table === 'family_person_relations') validateRelation(state,{ ...row, ...this.payload },row.id);
          Object.assign(row,this.payload);
        }
        result = matched;
      } else if (this.action === 'delete') {
        for (const row of matched) source.splice(source.indexOf(row),1);
        result = matched;
      }
      if (this.action !== 'select') write();
      const data = mode === 'many' ? clone(result) : clone(result[0] || null);
      return { data, error:mode === 'single' && !data ? new Error('見つかりませんでした') : null };
    } catch (error) { if (before) restore(before); return { data:null, error }; }
  }
}

const fileToDataUrl = file => new Promise((resolve,reject) => {
  const reader = new FileReader(); reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(reader.error); reader.readAsDataURL(file);
});
function dataUrlToBlob(url) {
  const [metadata, payload] = url.split(',');
  const type = metadata.slice(5).split(';')[0];
  const bytes = Uint8Array.from(atob(payload), character => character.charCodeAt(0));
  return new Blob([bytes], { type });
}

async function demoMediaBlob(value) {
  if (value.startsWith('data:')) return dataUrlToBlob(value);
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password ||
      !/^[a-z0-9]+\.supabase\.co$/.test(url.hostname) ||
      !url.pathname.startsWith('/storage/v1/object/sign/tsumugi-demo-media/')) {
    throw new Error('公開デモのメディアURLを確認できませんでした');
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error('公開デモのメディアを読み込めませんでした');
  return response.blob();
}

async function demoMediaResult(value, missingMessage) {
  try {
    if (!value) throw new Error(missingMessage);
    return { data:await demoMediaBlob(value), error:null };
  } catch (error) {
    return { data:null,error };
  }
}

function createDemoRecordShelf(store, personId) {
  const { read,write } = store;
  const metadata = ({sourceUrl, adjustedUrl, ...record}) => ({...clone(record),
    eventId:record.timelineEventIds?.[personId] || record.eventId, existing:true});
  const find = record => read().records.find(item => item.id === record.id);
  const load = () => read().records.filter(record => record.personIds.includes(personId)).map(metadata);
  const saveRecords = (records, facts = []) => {
    const state = read();
    const previousRecords = state.records;
    const previousFacts = state.facts;
    state.records = records;
    if (facts.length) {
      const ids = new Set(facts.map(fact => fact.id));
      state.facts = [...state.facts.filter(item => !ids.has(item.id)),...facts];
    }
    try { write(); }
    catch (error) {
      state.records = previousRecords;
      state.facts = previousFacts;
      throw error;
    }
  };
  const loadFile = (record, adjusted) => {
    const item = find(record);
    const url = adjusted && item?.adjustedUrl || item?.sourceUrl;
    if (!url) throw new Error('記録のファイルがありません');
    return demoMediaBlob(url);
  };
  const withProfileLink = (item, profileEvent) => ({
    ...item,profileLinks:[...new Set([...(item.profileLinks || []),`${personId}:${profileEvent}`])],
  });
  return {
    supportsEvents:true,
    async timelineSettings() { return {scope:'private',group_ids:[],groups:[]}; },
    async load() { return load(); },
    async loadTimeline() {
      return load().flatMap(record => [
        ...(record.eventId ? [{...record,factId:record.eventId}]
          : record.timelinePersonId === personId && record.title && record.year ? [record] : []),
        ...(record.profileLinks || []).filter(link => link.startsWith(personId+':'))
          .map(link => ({...record,factId:link.slice(personId.length+1)})),
      ]);
    },
    async submitTimelineTargets(targets,event,assets) {
      const state=read();
      const records=state.records.filter(item=>assets.includes(item.id));
      if (records.length!==assets.length || targets.some(({person_id})=>records.some(record=>!record.personIds.includes(person_id)))) {
        throw new Error('関連する人物を確認してください');
      }
      const timelineEventIds=Object.fromEntries(targets.map(target=>[target.person_id,target.id]));
      const facts=targets.map(target=>({
        id:target.id,person_id:target.person_id,family_id:FAMILY_ID,created_by:USER_ID,
        fact_type:'other',label:event.label.trim(),detail:event.detail || '',
        event_year:event.year,event_month:event.month,event_day:event.day,show_in_timeline:true,
      }));
      saveRecords(state.records.map(item=>assets.includes(item.id) ? {...item,
        timelineEventIds:{...item.timelineEventIds,...timelineEventIds},
      } : item),facts);
      return Object.fromEntries(targets.map(target=>[target.person_id,'published']));
    },
    async linkProfileEvent(profileEvent, recordId) {
      if (!load().some(item=>item.id===recordId)) throw new Error('記録を確認してください');
      saveRecords(read().records.map(item=>item.id===recordId ? withProfileLink(item,profileEvent) : item));
    },
    async unlinkProfileEvent(profileEvent, recordId) {
      saveRecords(read().records.map(item=>item.id===recordId ? {
        ...item,profileLinks:(item.profileLinks || []).filter(link=>link!==`${personId}:${profileEvent}`),
      } : item));
    },
    async loadOriginal(record) { return loadFile(record,false); },
    async loadMedia(record) { return loadFile(record,true); },
    async remove(id) { saveRecords(read().records.filter(record => record.id !== id)); },
    async save(records, event = null) {
      const prepared = await Promise.all(records.map(async ({file, adjustedFile, saveSharing, existing, ...record}) => ({
        ...record,
        ...(saveSharing && {sharing:saveSharing,individualScope:saveSharing.scope}),
        sourceUrl:file ? await fileToDataUrl(file) : undefined,
        adjustedUrl:adjustedFile ? await fileToDataUrl(adjustedFile) : undefined,
      })));
      const state = read();
      const people = new Set(state.people.map(person => person.id));
      if (prepared.some(record => !record.personIds.length || record.personIds.some(id => !people.has(id)))) {
        throw new Error('関連する人物を確認してください');
      }
      const existing = event && state.facts.find(fact => fact.id === event.id && fact.person_id === personId);
      if (event?.mode === 'existing' && !existing) throw new Error('出来事を確認してください');
      const fact = event?.mode === 'new' ? {
        id:event.id, person_id:personId, family_id:FAMILY_ID, created_by:USER_ID,
        fact_type:'other', label:event.label.trim(), detail:event.detail || '',
        event_year:event.year, event_month:event.month, event_day:event.day, show_in_timeline:event.show,
      } : null;
      const updated = new Map(state.records.map(item => [item.id,item]));
      const saved = prepared.map(record => {
        const before = updated.get(record.id);
        let next = {...before,...record, sourceUrl:record.sourceUrl || before?.sourceUrl,
          adjustedUrl:record.adjustedUrl || before?.adjustedUrl};
        if (event?.mode === 'profile') {
          next = withProfileLink(next,event.id);
        } else if (event) {
          next.eventId = event.id;
          next.timelinePersonId = null;
        }
        if (!next.sourceUrl) throw new Error('記録のファイルがありません');
        updated.set(record.id,next);
        return metadata(next);
      });
      saveRecords([...updated.values()],fact ? [fact] : []);
      return saved;
    },
  };
}

export const publicDemoUser = { id:USER_ID, email:null, user_metadata:{} };
function createDemoClient(store, portraits) {
  const { read,write,restore } = store;
  const defaultPortraits = new Set(portraits.values());
  return {
    localFamilyDemo:true,
    from(table) { return {
      select:() => new Query(store,table), insert:payload => new Query(store,table,'insert',payload),
      upsert:(payload,options) => new Query(store,table,'upsert',payload,options),
      update:payload => new Query(store,table,'update',payload),
      delete:() => new Query(store,table,'delete'),
    }; },
    async rpc(name,args = {}) {
      const before = clone(read());
      try {
        const state = read();
        if (name === 'read_family_tree_people') {
          const people = state.people.filter(person => person.family_id === args.input_family)
            .map(person => {
              const portrait = portraits.get(person.id);
              return portrait && !person.portrait_storage_path
                ? { ...person, portrait_storage_path:portrait, portrait_source_storage_path:portrait }
                : person;
            });
          return {data:people,error:null};
        }
        if (name === 'ensure_family_group_home') return { data:FAMILY_ID, error:null };
        if (name === 'list_family_place_person_books') return { data:[], error:null };
        if (name === 'family_timeline_media_usage') {
          const photos = state.timelinePhotos.filter(photo => photo.ready && photo.family_id === args.input_family_id
            && state.media[photo.storage_path]);
          const videos = photos.filter(photo => photo.asset_type === 'video').length;
          return { data:[{ photo_count:photos.length-videos, video_count:videos,
            used_bytes:photos.reduce((sum, photo) => sum+photo.size_bytes, 0) }], error:null };
        }
        const withUnion=name==='create_family_tree_person_with_union';
        const withEndReason = name === 'create_family_tree_person_with_spouse_end_reason';
        if (name !== 'create_family_tree_person_with_name_details' && !withEndReason && !withUnion)
          throw new Error(`公開デモでは ${name} を利用できません`);
        if (withEndReason && (args.input_is_self !== false || args.input_relation !== 'spouse'
          || !['divorced','widowed'].includes(args.input_spouse_end_reason))) throw new Error('配偶者との関係を確認してください');
        if (args.input_is_self && state.people.some(person => person.id === 'self')) return { data:'self', error:null };
        const family_name = args.input_family_name || null;
        const given_name = args.input_given_name || null;
        const person = { id:args.input_is_self ? 'self' : uid(), family_id:FAMILY_ID, family_name, given_name,
          display_name:[family_name,given_name].filter(Boolean).join(' ') || UNNAMED_PERSON,
          family_name_kana:args.input_family_name_kana || null,
          given_name_kana:args.input_given_name_kana || null,
          maiden_name:args.input_maiden_name || null, maiden_name_kana:args.input_maiden_name_kana || null,
          birth_year:args.input_birth_year || null, birth_month:args.input_birth_month || null,
          birth_day:args.input_birth_day || null, gender:args.input_gender || null,
          death_year:null, notes:null, portrait_storage_path:null,
          portrait_source_storage_path:null, created_at:new Date().toISOString() };
        state.people.push(person);
        if (args.input_anchor_id && args.input_relation) {
          const relation = relationFromRole(args.input_anchor_id,person.id,args.input_relation);
          if(withUnion) Object.assign(relation,unionFields({kind:args.input_union_kind,end:args.input_spouse_end_reason,
            anchor:args.input_anchor_order,other:args.input_other_order},relation.person_a_id===args.input_anchor_id));
          if (withEndReason) relation.spouse_end_reason = args.input_spouse_end_reason;
          validateRelation(state,relation);
          flagParentage(state,relation);
          state.relations.push({ ...relation, id:uid(), created_at:new Date().toISOString() });
        }
        write();
        return { data:person.id, error:null };
      } catch (error) { restore(before); return { data:null,error }; }
    },
    storage:{ from:bucket => ({
      async upload(path,file) { try { read().media[path] = await fileToDataUrl(file); write(); return { error:null }; }
        catch (error) { delete read().media[path]; return { error }; } },
      async download(path) {
        if (bucket === 'family-person-portraits' && defaultPortraits.has(path)) {
          try {
            const response = await fetch(path);
            if (response.ok) return {data:await response.blob(),error:null};
          } catch { /* The shared avatar falls back to an illustration. */ }
        }
        const value = read().media[path];
        return demoMediaResult(value, '写真がありません'); },
      async remove(paths) { paths.forEach(path => { delete read().media[path]; }); write(); return { error:null }; },
    }) },
    functions:{ async invoke(name, options) {
      if (name === 'read-family-story-attachment') {
        const rows = options?.body?.kind === 'timeline' ? read().timelinePhotos : read().mediaRows;
        const row = rows.find(item => item.id === options?.body?.id);
        const value = row && read().media[row.storage_path];
        return demoMediaResult(value, 'メディアがありません');
      }
      return { data:null,error:new Error('この機能は公開デモでは利用できません') };
    } },
  };
}

export function createPublicFamilyDemo(tree = publicFamilyDemoTree, storageKey = KEY, upgrade, portraits = new Map(), publication) {
  const store = createDemoStore(tree,storageKey,upgrade,publication);
  const { read,write } = store;
  return {
    client:createDemoClient(store,portraits),
    homeGrowth:people => tsumugiHomeGrowth(publication, people),
    reset:store.reset,
    sessionId() {
      const key = storageKey === KEY ? 'tateyoko.public-family-demo.ai-browser.v1' : storageKey+'.ai-browser';
      try {
        let id = localStorage.getItem(key);
        if (!id) { id = uid(); localStorage.setItem(key, id); }
        return id;
      } catch { return read().sessionId; }
    },
    recordShelf:personId => createDemoRecordShelf(store,personId),
  };
}

export const publicFamilyDemo = createPublicFamilyDemo(
  () => ({ ...extendedPublicFamilyDemoTree(), demoTreeVersion }),KEY,expandDemoTree,publicDemoPortraits,
);
export const { client:publicDemoClient, reset:resetPublicDemo, sessionId:publicDemoSessionId,
  recordShelf:publicDemoRecordShelf } = publicFamilyDemo;

export function createPublishedFamilyDemo(publication) {
  return createPublicFamilyDemo(() => ({ ...extendedPublicFamilyDemoTree(), demoTreeVersion }),
    KEY, expandDemoTree, publicDemoPortraits, publication);
}
