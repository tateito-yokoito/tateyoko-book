import { familyMediaCache } from './familyMediaCache.js';
import { readFamilyAttachment } from './familyAttachmentData.js';
import { openFamilyVideo } from './familyVideoPlayback.js';
import { measureFamilyUsage } from './familyUsage.js';
import { uploadFamilyMedia } from './familyStorage.js';

const table = 'family_record_assets';
const bucket = 'family-record-media';
const shelfFields = 'id,asset_type,adjustment_id,timeline_person_id,title,caption,event_year,event_month,event_day,created_at,family_record_people(person_id)';
const originalPath = id => id + '/original';
const adjustmentPath = (id, adjustmentId) => id + '/adjusted-' + adjustmentId;

export function createFamilyRecordShelfStore(client, userId, familyId, personId, contextual = false, studio = null, { relatedStudio = false } = {}) {
  const mediaCache = familyMediaCache(client,userId,familyId);
  const listKey = JSON.stringify(['shelf',personId,contextual]);
  const timelineKey = JSON.stringify(['record-timeline',personId]);
  const storage = client.storage.from(bucket);
  const path = name => userId + '/' + name;

  async function download(name) {
    const { data, error } = await storage.download(path(name));
    if (error) throw error;
    return data;
  }

  const mapScope = row => ({ scope:row.scope, groupIds:row.group_ids, individual:row.is_override });
  async function rpc(name, args) {
    const { data, error } = await client.rpc(name,args);
    if (error) throw error;
    return data;
  }

  const studioPublication = studio && (async () => ({
    active:false, is_self:false, can_publish:false, can_edit:false, can_approve:false,
  }));
  const privateScope = {scope:'private',groupIds:[],individual:true};
  const write = studio ? (name,args) => studio.rpc(personId,name,args) : rpc;

  async function prepareOriginal(record) {
    if (studio) return studio.save(personId,record.id,record.file,true);

    const { error } = await client.from(table).upsert(
      { id:record.id, family_id:familyId, asset_type:record.kind },
      { onConflict:'id', ignoreDuplicates:true },
    );
    if (error) throw error;
    await uploadFamilyMedia(client, bucket, path(originalPath(record.id)), record.file);
  }

  async function loadEventRecords() {
    if (!contextual || !personId) return [];
    return rpc('list_family_event_records',{input_person:personId});
  }

  async function loadProfileEventRecords() {
    if (studio?.birthRecords && !studio.support) return studio.birthRecords(personId);
    return contextual ? rpc('list_family_profile_event_records',{input_person:personId}) : [];
  }

  const timelineRecord = (row, factId = row.fact_id) => ({
    id:row.id, factId, kind:row.asset_type, title:row.title, memo:row.caption,
  });

  return {
    contextual, personId, mediaCache, studio:Boolean(studio), supportPhotos:Boolean(studio?.support),
    supportsBirth:contextual && !studio?.support && (!studio || Boolean(studio.birthRecords)),
    async loadBirthRecords(factIds) {
      const [profile, events] = await Promise.all([
        loadProfileEventRecords(), factIds.length ? loadEventRecords() : [],
      ]);
      return [...profile.filter(row => row.profile_event === 'birth-year'),
        ...events.filter(row => factIds.includes(row.fact_id))].map(row => timelineRecord(row,'birth-year'));
    },
    peek:() => mediaCache.get(listKey),
    peekTimeline:() => mediaCache.get(timelineKey),
    loadEventRecords,
    prepareOriginal,
    remove:contextual && !studio?.support ? async assetId => {
      await write('remove_authored_family_record',{input_asset:assetId});
      mediaCache.clear();
      // Referenced files stay available for their existing destinations.
      if (!studio) await client.functions.invoke('family-storage-maintenance',{
        body:{ action:'discard-record', assetId },
      }).catch(() => {});
    } : undefined,
    async settings() {
      if (studio) return { ...privateScope, canEdit:false, groups:[] };
      const value = await rpc('family_person_record_sharing_settings',{input_person:personId});
      if (!value) throw new Error('共有範囲を確認できません');
      return { ...mapScope(value), canEdit:value.can_edit, groups:value.groups };
    },

    async timelineSettings() {
      if (studio) return {scope:'private',group_ids:[],groups:[]};
      return rpc('family_person_timeline_area',{input_person:personId});
    },

    async saveSettings(sharing) {
      await rpc('set_family_person_record_scope',{
        input_person:personId, input_scope:sharing.scope, input_groups:sharing.groupIds,
      });
      mediaCache.clear();
    },

    async forEdit(record) {
      if (studio) {
        const details = await studio.details(personId,record.id);
        return { ...record, adjustmentId:details.adjustment_id,
          personIds:details.family_record_people.map(row => row.person_id),
          timelinePersonId:details.timeline_person_id, sharing:privateScope };
      }
      if (!contextual) return record;
      const [result, scope] = await Promise.all([
        client.from(table).select('adjustment_id,timeline_person_id,family_record_people(person_id)')
          .eq('owner_user_id',userId).eq('id',record.id).single(),
        rpc('family_record_asset_sharing_settings',{input_asset:record.id}),
      ]);
      if (result.error) throw result.error;
      if (!scope) throw new Error('記録を編集できません');
      return { ...record, adjustmentId:result.data.adjustment_id, personIds:result.data.family_record_people.map(row=>row.person_id),
        timelinePersonId:result.data.timeline_person_id, sharing:mapScope(scope) };
    },

    async load() {
      const pageSize = 100;
      const result = [];
      const studioRecords = studio ? await studio.load(personId) : [];
      const byAsset = new Map(studioRecords.map(record => [record.id,record]));
      const [firstPage, links] = contextual ? await Promise.all([
        rpc('family_record_shelf_for_person',{input_person:personId,input_offset:0}),
        loadEventRecords().then(rows => new Map(rows.map(row => [row.id,row.fact_id]))),
      ]) : [];
      for (let offset = 0;; offset += pageSize) {
        if (contextual) {
          const rows = offset === 0 ? firstPage : await rpc('family_record_shelf_for_person',{input_person:personId,input_offset:offset});
          result.push(...rows.map(row=>({
            id:row.id, kind:row.asset_type, title:row.title, memo:row.caption,
            year:row.event_year, month:row.event_month, day:row.event_day, createdAt:row.created_at,
            adjustmentId:row.adjustment_id, canEdit:relatedStudio || client.operator==='view' ? false : studio ? byAsset.has(row.id) && byAsset.get(row.id).editable !== false : row.can_edit, individualScope:row.individual_scope, eventId:links.get(row.id), existing:true, personIds:byAsset.get(row.id)?.people || [personId],
          })));
          if (rows.length < pageSize) break;
          continue;
        }
        const fields = personId ? shelfFields + ',selected_person:family_record_people!inner(person_id)' : shelfFields;
        const query = client.from(table).select(fields)
          .eq('owner_user_id',userId).eq('family_id',familyId).eq('ready',true);
        if (personId) query.eq('selected_person.person_id',personId);
        const { data, error } = await query.order('created_at',{ascending:false}).order('id').range(offset,offset + pageSize - 1);
        if (error) throw error;
        result.push(...data.map(row => ({
          id:row.id, kind:row.asset_type, adjustmentId:row.adjustment_id, existing:true, timelinePersonId:row.timeline_person_id,
          title:row.title, memo:row.caption, year:row.event_year, month:row.event_month, day:row.event_day,
          createdAt:row.created_at, personIds:row.family_record_people.map(person => person.person_id),
        })));
        if (data.length < pageSize) break;
      }
      const listed = new Set(result.map(record => record.id));
      // A draft relative may not have a public persons row until handoff.
      // The scoped studio list can already resolve the saved association.
      result.push(...studioRecords.filter(record => !listed.has(record.id) && (relatedStudio || !record.ready)).map(record => ({
        id:record.id, kind:record.kind, title:record.title, memo:record.caption, createdAt:record.created_at,
        year:record.event_year, month:record.event_month, day:record.event_day, adjustmentId:record.adjustment_id,
        canEdit:!relatedStudio && client.operator!=='view', existing:true,
        personIds:record.people || [personId], individualScope:'private',
      })));
      if (relatedStudio) result.sort((a,b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
      mediaCache.set(listKey, result);
      return result;
    },

    async loadTimeline() {
      const listRelated = promise => relatedStudio ? promise.catch(()=>[]) : promise;
      const [events, profileEvents] = await Promise.all([listRelated(loadEventRecords()), loadProfileEventRecords()]);
      const result = [...events.map(row => timelineRecord(row)),
        ...profileEvents.map(row => timelineRecord(row,row.profile_event))];
      for (let offset = 0;; offset += 100) {
        const rows = await listRelated(rpc('list_family_record_timeline',{input_person:personId,input_offset:offset}));
        result.push(...rows.map(row => ({
          id:row.id, kind:row.asset_type, title:row.title, memo:row.caption,
          year:row.event_year, month:row.event_month, day:row.event_day,
        })));
        if (rows.length < 100) break;
      }
      mediaCache.set(timelineKey, result);
      return result;
    },

    measureOpen(record) {
      measureFamilyUsage(client, familyId, 'media_opened', 'record', record.id, personId);
    },

    async loadOriginal(record) {
      if (studio) {
        const response = await fetch(await studio.media(personId,record.id,true));
        if (!response.ok) throw new Error('元の写真を読み込めませんでした');
        return response.blob();
      }
      return download(originalPath(record.id)).catch(error=>{
        if (!contextual) throw error;
        return readFamilyAttachment(client,'person-record',record.id,personId);
      });
    },

    loadMedia(record) {
      if (contextual) return readFamilyAttachment(client, 'person-record', record.id, personId);
      return download(record.adjustmentId ? adjustmentPath(record.id, record.adjustmentId) : originalPath(record.id));
    },

    openVideo: studio ? async record => ({url:await studio.media(personId,record.id),release(){}})
      : contextual ? record => openFamilyVideo(client, {
      kind:'person-record', personId, id:record.id,
    }) : undefined,

    async linkProfileEvent(profileEvent, recordId) {
      await rpc('link_family_profile_event_record',{input_person:personId,input_event:profileEvent,input_asset:recordId});
      mediaCache.clear();
    },

    timelinePublicationOptions:studioPublication || (contextual ? () => rpc('family_timeline_publication_options',{input_person:personId}) : null),
    timelinePublicationStatus:contextual ? assetId => rpc('family_record_timeline_status',{input_person:personId,input_asset:assetId}) : null,
    async submitTimeline(id,event,assets) {
      const result=await rpc('submit_family_timeline_publication',{
        input_person:personId,input_id:id,input_event:event,input_asset_ids:assets,
      });
      mediaCache.clear();
      return result;
    },
    submitTimelineTargets:contextual && !studio ? async (targets,event,assets) => {
      const outcomes=await rpc('submit_family_record_timeline_targets',{
        input_person:personId,input_targets:targets,input_event:event,input_assets:assets,
      });
      mediaCache.clear();
      return outcomes;
    } : null,
    async unlinkSelf(recordId) {
      await rpc('remove_my_family_record_association',{input_person:personId,input_asset:recordId});
      mediaCache.clear();
    },

    async unlinkProfileEvent(profileEvent, recordId) {
      if (profileEvent==='birth-year' && studio?.unlinkBirth) await studio.unlinkBirth(personId,recordId);
      else await rpc('unlink_family_profile_event_record',{input_person:personId,input_event:profileEvent,input_asset:recordId});
      mediaCache.clear();
    },

    async save(records, event = null) {
      const updates = [];
      for (const record of records) {
        if (record.file && !record.existing) await prepareOriginal(record);
        let adjustmentId = record.adjustmentId || null;
        if (record.adjustedFile) {
          adjustmentId = crypto.randomUUID();
          if (studio) await studio.adjust(personId,record.id,adjustmentId,record.adjustedFile);
          else await uploadFamilyMedia(client, bucket, path(adjustmentPath(record.id,adjustmentId)), record.adjustedFile);
        }
        updates.push({
          id:record.id, title:record.title || '', caption:record.memo || '', adjustment_id:adjustmentId,
          event_year:Number(record.year) || null, event_month:Number(record.month) || null, event_day:Number(record.day) || null,
          ...(typeof record.displayOnTimeline === 'boolean' && { display_on_timeline:record.displayOnTimeline }),
          ...(contextual && record.saveSharing ? { sharing:record.saveSharing } : {}),
        });
      }
      const args = {input_records:updates, input_people:records[0].personIds, ...(personId ? {input_person:personId} : {})};
      if (event?.mode === 'birth') {
        await write(studio ? 'save_family_record_shelf_with_scope' : 'save_family_records_for_birth',{
          ...args,input_birth:event.birthPersonId,
        });
      } else if (event?.mode === 'profile') {
        await rpc('link_family_profile_event_record',{
          input_person:personId,input_event:event.id,input_asset:updates[0].id,input_records:updates,
        });
      } else if (event) await write('save_family_records_with_event',{...args,input_event:event});
      else await write(personId ? 'save_family_record_shelf_with_scope' : 'save_family_record_shelf',args);
      mediaCache.clear();
      for (const record of records) {
        if (!client.operator && !record.existing) measureFamilyUsage(client, familyId, 'record_saved', 'record', record.id);
      }
      return records.map((record,index) => ({
        ...record, ...(event && !['profile','birth'].includes(event.mode) && {eventId:event.id}), file:undefined, adjustedFile:undefined, adjustmentId:updates[index].adjustment_id, existing:true,
      }));
    },
  };
}
