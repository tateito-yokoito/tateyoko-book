import { groupSampleWebBook } from './sampleWebBookThemes.js';

export const SAMPLE_WEB_BOOK_ID = '0ae7500b3ee6507721663b40c02ea7dc3c5de4f7be949288';

export function sampleWebBookRingStories(publication) {
  return groupSampleWebBook(publication).items.map(item => ({
    source:'published', readOnly:true, id:item.order, theme:item.chapterTitle, question:item.question,
    body:item.transcript, hasAudio:Boolean(item.audio?.length), photoCount:item.photos?.length || 0, item,
  }));
}

export function loadSampleWebBookAssets(client, story, kind, assets) {
  return Promise.all(assets.map(async (asset, index) => {
    const assetIndex = asset.assetIndex ?? index;
    const { data, error } = await client.functions.invoke('public-voice', { body:{
      action:'asset', publicId:SAMPLE_WEB_BOOK_ID, itemOrder:story.id, assetIndex, kind,
    } });
    if (error || !data?.asset?.url) throw new Error('素材を読み込めませんでした。');
    return { id:`${kind}-${assetIndex}`, kind, url:data.asset.url };
  }));
}
