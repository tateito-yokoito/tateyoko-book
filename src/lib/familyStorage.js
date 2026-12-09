import { hasMediaHeader } from '../../supabase/functions/_shared/family-media-header.js';
import { resumableUpload } from './resumableMediaUpload.js';

const megabyte = 1_000_000;
export const familyStorageFullMessage = '家系図の保存容量がいっぱいです。不要な写真・動画・音声を削除して空きを作るか、BOOKを購入して容量を追加できます。';

const photoTypes = ['image/jpeg', 'image/png', 'image/webp'];
const audioTypes = ['audio/mp4', 'audio/webm', 'audio/mpeg', 'audio/aac', 'audio/ogg', 'audio/wav', 'audio/x-wav'];
const videoTypes = ['video/mp4', 'video/quicktime', 'video/webm'];

export function familyMediaMime(file) {
  return file?.type?.split(';')[0].trim().toLowerCase();
}

export function familyMediaSizeLimit(mime, portrait = false) {
  if (photoTypes.includes(mime)) return (portrait ? 20 : 30) * megabyte;
  if (!portrait && audioTypes.includes(mime)) return 200 * megabyte;
  if (!portrait && videoTypes.includes(mime)) return 500 * megabyte;
  return 0;
}

export function familyStorageError(error) {
  const body = error?.originalResponse?.getBody?.();
  return [error?.message, error?.error, body].some(value => /FAMILY_STORAGE_LIMIT|PT413/.test(String(value || '')))
    ? new Error(familyStorageFullMessage)
    : error;
}


export async function uploadFamilyMedia(client, bucket, path, file, { upsert = false } = {}) {
  const mime = familyMediaMime(file);
  const limit = familyMediaSizeLimit(mime, bucket === 'family-person-portraits');
  if (!limit || !file?.size || file.size > limit) {
    throw new Error(limit ? `1ファイル${limit / megabyte}MB以下のファイルを選んでください。` : '対応する形式のファイルを選んでください。');
  }
  if (!hasMediaHeader(new Uint8Array(await file.slice(0, 32).arrayBuffer()), mime)) throw new Error('ファイルの形式を確認できませんでした。');
  try {
    try {
      if (file.size > 6 * 1024 * 1024 && client.supabaseUrl) {
        await resumableUpload({ supabaseClient:client, bucket, path, file, upsert, cacheControl:'0' });
      } else {
        const { error } = await client.storage.from(bucket).upload(path, file, { contentType:mime, upsert, cacheControl:'0' });
        if (error) throw error;
      }
    } catch (error) {
      const body = error.originalResponse?.getBody?.() || '';
      const duplicate = error.error === 'Duplicate' || (String(error.statusCode) === '409' && /already exists|duplicate/i.test(error.message))
        || /already exists|duplicate/i.test(body);
      if (!duplicate || !['family-record-media', 'family-timeline-photos'].includes(bucket)) throw error;
    }
    if (client.supabaseUrl && ['family-record-media', 'family-timeline-photos'].includes(bucket)) {
      const { data, error } = await client.functions.invoke('family-storage-maintenance',{
        body:{ action:'verify', bucket, path },
      });
      if (error || !data?.verified) {
        const detail = await error?.context?.json?.().catch(() => null);
        throw new Error(detail?.error || '保存したファイルの形式を確認できませんでした。');
      }
    }
  } catch (error) {
    throw familyStorageError(error);
  }
}

export async function familyStorageQuota(client, familyId) {
  const { data, error } = await client.rpc('family_storage_quota', { input_family:familyId });
  if (error || !data) throw error || new Error('使用量を取得できませんでした。');
  return { used:Number(data.used_bytes), limit:Number(data.limit_bytes), additional:Number(data.additional_bytes) };
}

export function formatFamilyStorage(bytes) {
  if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toLocaleString('ja-JP', { maximumFractionDigits:2 })}GB`;
  if (bytes >= megabyte) return `${(bytes / megabyte).toLocaleString('ja-JP', { maximumFractionDigits:1 })}MB`;
  if (bytes > 0) return `${Math.ceil(bytes / 1000)}KB`;
  return '0GB';
}
