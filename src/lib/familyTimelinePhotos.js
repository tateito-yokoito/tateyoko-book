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

export async function downloadFamilyTimelinePhoto(client, id) {
  const { data, error, response } = await client.functions.invoke('read-family-story-attachment',{body:{kind:'timeline',id}});
  if (error) throw error;
  const mime=response?.headers.get('X-Media-Type');
  return mime ? data.slice(0,data.size,mime) : data;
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

export function addTimelineRecordMedia(events, records, loadRecord) {
  if (!records.length) return events;
  const timeline = events.map(event => ({ ...event, galleryPhotos:[...event.photos] }));
  const eventKey = ({ year, month, day }, label) => JSON.stringify([label, +year || 0, +month || 0, +day || 0]);
  const byId = new Map(timeline.flatMap(event => [event.id,...(event.mergedFactIds || [])].map(id => [id,event])));
  const byDateAndLabel = new Map(timeline.map(event => [eventKey(event,event.label),event]));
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
    if (!event.photos.some(photo => photo.record_asset_id === record.id)) {
      event.galleryPhotos.push({
        id:'record-' + record.id, caption:record.memo, asset_type:record.kind,
        record, loadRecord, file:record.adjustedFile || record.file,
      });
    }
  }
  return timeline.sort((a,b) => (a.year ?? 9999)-(b.year ?? 9999)
    || (a.month ?? 0)-(b.month ?? 0) || (a.day ?? 0)-(b.day ?? 0));
}
