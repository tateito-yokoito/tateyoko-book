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
  { id:'album', url:'/site/guest-trial-album-import-20261107.jpg', kind:'photo', personIds:['self','father'],
    createdAt:'2026-12-05T03:00:00Z' },
  { id:'family', url:'/site/tsumugi-demo-family.jpg', kind:'photo', personIds:['self','spouse','child'],
    title:'家族で過ごした日', year:'2021', createdAt:'2026-12-04T03:00:00Z' },
];

function renderRecords(props) {
  return <FamilyRecordShelf {...props} samples={sampleRecords}/>;
}

export default function FamilyRecordsPreview() {
  return <FamilyPlaceApp publicDemo demo={demo} renderRecords={renderRecords}/>;
}
