const PHOTO_PREFIX = "/storage/v1/object/sign/photos/";

export function signedPhotoPath(value, supabaseUrl) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.host !== new URL(supabaseUrl).host
      || !url.pathname.startsWith(PHOTO_PREFIX)) return null;
    const path = decodeURIComponent(url.pathname.slice(PHOTO_PREFIX.length));
    return path && !path.split("/").includes("..") ? path : null;
  } catch { return null; }
}

export function authorizedPhotoPaths(work, rows = []) {
  const copies = new Map();
  for (const item of work.publication?.items || []) {
    for (const asset of item.photo_assets || []) {
      if (asset.sourceMediaId && asset.storagePath) copies.set(asset.sourceMediaId, asset.storagePath);
    }
  }
  const media = work.confirmed_at ? work.snapshot?.media || [] : rows;
  const paths = new Map();
  for (const item of media) {
    if (item.asset_type !== "photo" || !item.answer_id || !item.storage_path) continue;
    const path = copies.get(item.id) || item.storage_path;
    if (!paths.has(item.answer_id)) paths.set(item.answer_id, new Set());
    paths.get(item.answer_id).add(path);
  }
  return paths;
}
