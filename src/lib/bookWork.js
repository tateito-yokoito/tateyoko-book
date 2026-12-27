import { bookPhotoDimensions } from "./bookPhotoLayout.js";

// The sandboxed page iframe has an opaque origin. A small inline preview
// avoids sharing object URLs with it while retaining the original for the PDF.
export async function inlineBookPhotoPreview(file, decoded = null) {
  const bitmap = decoded || await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', .86);
  } finally {
    if (!decoded) bitmap.close();
  }
}

// Fetch with a fresh signature only when the story is shown. Keep the signed
// source on the edition so the PDF service can authorize and re-sign it.
export async function loadBookPhotoPreview(client, projectId, path) {
  const {data,error}=path.startsWith('book-record-snapshot/')
    ? await client.functions.invoke('book-record-photo',{body:{action:'frozen',projectId,path}})
    : await client.storage.from('photos').createSignedUrl(path,3600);
  if(error) throw error;
  const url=data?.signedUrl || data?.url;
  if(!url) throw Error('写真を読み込めませんでした');
  const response=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(15000)});
  if(!response.ok) throw Error('写真を読み込めませんでした');
  return inlineBookPhotoPreview(await response.blob());
}

// Shared source for paper preview, production rendering, and Web Book publication.
export async function loadBookWork(client, projectId, recordPhotosEnabled = false) {
  const {data:work,error}=await client.rpc('get_book_work',{input_project_id:projectId});
  if(error)throw error;
  let answers,media;
  if(work.confirmed_at) {
    answers=work.snapshot.answers;
    media=work.snapshot.media;
    // After publication use the same immutable asset copies as the Web Book.
    const copies=new Map();
    for(const item of work.publication?.items||[]) {
      for(const asset of [...(item.audio_assets||[]),...(item.photo_assets||[])])
        copies.set(asset.sourceMediaId,asset.storagePath);
    }
    media=media.map(m=>({...m,storage_path:copies.get(m.id)||m.storage_path}));
  } else {
    const result=await client.from('answers').select('*').eq('book_project_id',projectId).order('sequence_order');
    if(result.error)throw result.error;
    answers=result.data||[];
    const resultMedia=await client.from('media_assets').select('*').eq('book_project_id',projectId).order('created_at');
    if(resultMedia.error)throw resultMedia.error;
    const ids=new Set(answers.map(a=>a.id));
    media=(resultMedia.data||[]).filter(m=>ids.has(m.answer_id));
  }
  const grouped={};
  for(const m of media) {
    if(!['photo','audio'].includes(m.asset_type))continue;
    const bucket=m.asset_type==='photo'?'photos':'audio';
    const frozenRecord=m.storage_path.startsWith('book-record-snapshot/');
    const {data,error}=frozenRecord
      ? await client.functions.invoke('book-record-photo',{body:{ action:'frozen', projectId, path:m.storage_path }})
      : await client.storage.from(bucket).createSignedUrl(m.storage_path,3600);
    if(error)throw error;
    (grouped[m.answer_id]||=[]).push({...m,url:data?.signedUrl || data?.url});

  }
  const recordUrls=[];
  if(recordPhotosEnabled && !work.confirmed_at) {
    const {data:refs,error}=await client.rpc('book_record_photos_for_preview',{input_project:projectId});
    if(error) throw error;
    for(const ref of refs || []) {
      let url=null;
      let paperPreviewUrl=null;
      if(ref.available) {
        const {data,error,response}=await client.functions.invoke('book-record-photo',{body:{action:'read',referenceId:ref.id}});
        if(!error && data instanceof Blob) {
          const file=data.slice(0,data.size,response?.headers.get('X-Media-Type') || 'image/jpeg');
          url=URL.createObjectURL(file);
          recordUrls.push(url);
          paperPreviewUrl=await inlineBookPhotoPreview(file).catch(()=>null);
        }
      }
      (grouped[ref.answer_id]||=[]).push({id:ref.id,asset_type:'photo',url,paperPreviewUrl,caption:ref.caption,recordReference:true,recordAssetId:ref.asset_id});
    }
  }
  return {work,answers,mediaByAnswerId:grouped,recordUrls};
}

// Older uploads may not carry dimensions. Resolve them using the same signed
// image used in the preview and freeze the measurements with the selected work.
export async function measureBookPhotos(mediaByAnswerId) {
  const candidates = Object.values(mediaByAnswerId).flat().filter(item =>
    item.asset_type === "photo" && item.url && item.meta_json?.book_layout?.placement !== "excluded"
    && !bookPhotoDimensions(item.meta_json?.width, item.meta_json?.height));
  const dimensions = {};
  for (let index = 0; index < candidates.length; index += 12) {
    await Promise.all(candidates.slice(index, index + 12).map(item => new Promise(resolve => {
      const image = new Image();
      const done = () => {
        window.clearTimeout(timer);
        image.onload = null;
        image.onerror = null;
        const size = bookPhotoDimensions(image.naturalWidth, image.naturalHeight);
        if (size) dimensions[item.id] = size;
        resolve();
      };
      const timer = window.setTimeout(done, 5000);
      image.onload = done;
      image.onerror = done;
      image.src = item.url;
    })));
  }
  return dimensions;
}
