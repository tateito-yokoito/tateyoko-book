import { readFamilyAttachment } from './familyAttachmentData.js';
import { familyMediaSizeLimit, uploadFamilyMedia } from './familyStorage.js';

const table = 'family_timeline_photos';
const bucket = 'family-timeline-photos';
const attachmentFields = 'id,person_id,fact_id,profile_event,caption,storage_path,asset_type';
const photoTypes = ['image/jpeg', 'image/png', 'image/webp'];
const videoTypes = ['video/mp4', 'video/quicktime', 'video/webm'];
export const timelinePhotoAccept = [...photoTypes, ...videoTypes].join(',');
export const timelineAssetType = file => videoTypes.includes(file.type) ? 'video' : 'photo';

export const TIMELINE_ATTACHMENT_LIMIT = 10;
export const TIMELINE_ATTACHMENT_LIMIT_ERROR = 'PT409';
export const timelineAttachmentLimitMessage = '写真・動画は1つの出来事につき、合わせて10件まで添付できます。';

export function timelinePhotosForEvent(photos, event) {
  return photos.filter(photo => photo.profile_event === event.id || photo.fact_id === event.id
    || event.mergedFactIds?.includes(photo.fact_id));
}

export function validateTimelinePhotos(files, alreadyAttached = 0) {
  if (files.length && alreadyAttached + files.length > TIMELINE_ATTACHMENT_LIMIT)
    throw new Error(timelineAttachmentLimitMessage);
  validateFamilyMediaFiles(files);
}

export function validateFamilyMediaFiles(files) {
  if (files.some(file => ![...photoTypes, ...videoTypes].includes(file.type) || !file.size || file.size > familyMediaSizeLimit(file.type)))
    throw new Error('JPEG・PNG・WebPの写真、またはMP4・MOV・WebMの動画を選んでください。写真は1枚30MB、動画は1本500MBまでです。');
}

export async function familyBirthTimelineMedia(client, personId, recordStore) {
  if(recordStore?.studio) {
    const records=await recordStore.loadBirthRecords([]);
    const [birth]=addTimelineRecordMedia([{id:'birth-year',photos:[]}],records,recordStore.loadMedia,recordStore.openVideo);
    return birth.galleryPhotos || birth.photos;
  }
  const { data, error } = await client.from('family_person_profile_facts').select('id')
    .eq('person_id',personId).eq('fact_type','birth').eq('show_in_timeline',true).is('removed_at',null);
  if (error) throw error;
  const factIds = data.map(fact => fact.id);
  const query = client.from(table).select(attachmentFields + ',record_asset_id')
    .eq('person_id',personId).eq('ready',true).order('created_at').order('id');
  const [profile, legacy, records] = await Promise.all([
    query.eq('profile_event','birth-year'),
    factIds.length ? client.from(table).select(attachmentFields + ',record_asset_id')
      .eq('person_id',personId).eq('ready',true).in('fact_id',factIds).order('created_at').order('id') : {data:[]},
    recordStore?.loadBirthRecords(factIds) || [],
  ]);
  if (profile.error || legacy.error) throw profile.error || legacy.error;
  const event = { id:'birth-year', photos:[...(profile.data || []),...(legacy.data || [])] };
  const [birth] = addTimelineRecordMedia([event],records,recordStore?.loadMedia,recordStore?.openVideo);
  return birth.galleryPhotos || birth.photos;
}

export async function familyTimelinePhotos(client, personId, includeRecordReference = false, relatedFactIds = []) {
  const fields = includeRecordReference ? attachmentFields + ',record_asset_id' : attachmentFields;
  const load = () => client.from(table).select(fields).eq('ready', true).order('created_at').order('id');
  const [own, linked] = await Promise.all([load().eq('person_id', personId),
    relatedFactIds.length ? load().in('fact_id', relatedFactIds) : {data:[]}]);
  if (own.error || linked.error) throw own.error || linked.error;
  return [...new Map([...own.data,...linked.data].map(photo => [photo.id,photo])).values()];
}

export async function saveFamilyTimelinePhoto(client, userId, person, event, photo) {
  if (photo.record) {
    const { data, error } = await client.rpc('attach_family_record_to_timeline', {
      input_id:photo.id, input_family:person.family_id, input_person:person.id,
      input_fact:event.profileEvent ? null : event.id, input_profile_event:event.profileEvent || null,
      input_asset:photo.record.id, input_adjustment:photo.record.adjustmentId ?? null, input_caption:photo.caption,
    });
    if (error) throw error;
    return data;
  }
  const storagePath = userId + '/' + photo.id;
  const existing = await client.from(table).select('id,ready').eq('id', photo.id).maybeSingle();
  if (existing.error) throw existing.error;
  if (!existing.data) {
    const created = await client.from(table).insert({
      id: photo.id, family_id: person.family_id, person_id: person.id,
      fact_id: event.profileEvent ? null : event.id, profile_event: event.profileEvent || null,
      created_by: userId, caption: photo.caption.trim(), size_bytes: photo.file.size,
      asset_type: timelineAssetType(photo.file),
    });
    if (created.error) throw created.error;
  }
  if (!existing.data?.ready) {
    await uploadFamilyMedia(client, bucket, storagePath, photo.file);
  }
  const updated = await client.from(table).update({ ready: true, caption: photo.caption.trim() })
    .eq('id', photo.id).select('id,person_id,fact_id,profile_event,caption,storage_path,asset_type').single();
  if (updated.error) {
    if (updated.error.code === TIMELINE_ATTACHMENT_LIMIT_ERROR && !existing.data?.ready) {
      // The database rejected this attachment after the upload. Remove the
      // temporary file and row so a retry can start cleanly if a slot opens.
      await removeFamilyTimelinePhoto(client, { id:photo.id, storage_path:storagePath }).catch(() => {});
    }
    throw updated.error;
  }
  return updated.data;
}

export function downloadFamilyTimelinePhoto(client, id) {
  return readFamilyAttachment(client, 'timeline', id);
}

export async function editFamilyTimelinePhotoCaption(client, id, caption) {
  const { error } = await client.from(table).update({ caption: caption.trim() }).eq('id', id).select('id').single();
  if (error) throw error;
}

export async function removeFamilyTimelinePhoto(client, photo) {
  if (!photo.record_asset_id) {
    const removed = await client.storage.from(bucket).remove([photo.storage_path]);
    if (removed.error) throw removed.error;
  }
  const { error } = await client.from(table).delete().eq('id', photo.id);
  if (error) throw error;
}

export async function familyTimelinePhotoUsage(client, familyId) {
  const { data, error } = await client.rpc('family_timeline_media_usage', { input_family_id: familyId });
  if (error) throw error;
  return { count: Number(data[0]?.photo_count || 0), videos: Number(data[0]?.video_count || 0), bytes: Number(data[0]?.used_bytes || 0) };
}

export function addTimelineRecordMedia(events, records, loadRecord, openRecordVideo) {
  if (!records.length) return events;
  const timeline = events.map(event => ({ ...event, galleryPhotos:[...event.photos] }));
  const eventKey = ({ year, month, day }, label) => JSON.stringify([label, +year || 0, +month || 0, +day || 0]);
  const byId = new Map(timeline.flatMap(event => [event.id,...(event.mergedFactIds || [])].map(id => [id,event])));
  const byDateAndLabel = new Map(timeline.filter(event => !event.sourcePersonId).map(event => [eventKey(event,event.label),event]));
  for (const record of records) {
    const { title, year, month, day } = record;
    const key = eventKey(record,title);
    let event = record.factId ? byId.get(record.factId) : byDateAndLabel.get(key);
    if (record.factId && !event) continue;
    if (!event) {
      event = { id:'record-' + record.id, label:title, year, month, day, photos:[], galleryPhotos:[], fromRecord:true };
      byDateAndLabel.set(key,event);
      timeline.push(event);
    }
    if (!event.galleryPhotos.some(photo => photo.record_asset_id === record.id || photo.record?.id === record.id)) {
      event.galleryPhotos.push({
        id:'record-' + record.id, caption:record.memo, asset_type:record.kind,
        ...(record.factId === 'birth-year' && {profile_record_link:true,record_asset_id:record.id}),
        record, loadRecord, openRecordVideo, file:record.adjustedFile || record.file,
      });
    }
  }
  return timeline.sort((a,b) => (a.year ?? 9999)-(b.year ?? 9999)
    || (a.month ?? 0)-(b.month ?? 0) || (a.day ?? 0)-(b.day ?? 0));
}
