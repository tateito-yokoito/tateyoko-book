import React from 'react';
import FamilyPlaceApp from './FamilyPlaceApp.jsx';
import FamilyRecordShelf from './FamilyRecordShelf.jsx';
import { createPublicFamilyDemo } from './lib/familyPlacePublicDemo.js';

const demo = createPublicFamilyDemo(undefined, 'tateyoko.family-records-preview.family.v1', undefined, new Map([
  ['self','/site/tsumugi-demo-makoto.jpg'],
  ['spouse','/site/tsumugi-demo-yumi.jpg'],
  ['father','/site/tsumugi-demo-kenichi.jpg'],
  ['child','/site/tsumugi-demo-haru.jpg'],
]));

const sampleRecords = [
  { id:'trip-first', eventId:'sample-trip', url:'/site/theme-likes-triptych.jpg', kind:'photo',
    title:'旅先でのひとこま', personIds:['self'], createdAt:'2026-12-08T03:00:00Z' },
  { id:'trip-second', eventId:'sample-trip', url:'/site/theme-living-triptych.jpg', kind:'photo',
    title:'旅先で見た景色', personIds:['self'], createdAt:'2026-12-07T03:00:00Z' },
  { id:'trip-video', eventId:'sample-trip', url:'/assets/product-plan-comparison.mp4', kind:'video',
    title:'動画サンプル', personIds:['self'], createdAt:'2026-12-06T04:00:00Z' },
  { id:'other-trip', eventId:'sample-other-trip', url:'/site/theme-childhood-classroom.jpg', kind:'photo',
    title:'旅の記念写真', personIds:['self'], createdAt:'2026-12-06T03:00:00Z' },
  { id:'album', url:'/site/guest-trial-album-import-20261107.jpg', kind:'photo', personIds:['self','father'],
    createdAt:'2026-12-05T03:00:00Z' },
  { id:'family', url:'/site/tsumugi-demo-family.jpg', kind:'photo', personIds:['self','spouse','child'],
    title:'家族で過ごした日', year:'2021', createdAt:'2026-12-04T03:00:00Z' },
];

const sampleEvents = [
  { factId:'sample-trip', label:'伊勢への小旅行', year:2026, month:6, day:26 },
  { factId:'sample-other-trip', label:'伊勢への小旅行', year:2025, month:9, day:20 },
];

function renderRecords(props) {
  return <FamilyRecordShelf {...props} timelineEvents={[...props.timelineEvents,...sampleEvents]} samples={sampleRecords}/>;
}

export default function FamilyRecordsPreview() {
  return <FamilyPlaceApp publicDemo demo={demo} renderRecords={renderRecords}/>;
}
