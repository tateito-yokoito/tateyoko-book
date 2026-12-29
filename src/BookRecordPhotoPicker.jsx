import React, { useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import FamilyRecordPicker from './FamilyRecordPicker.jsx';
import { createFamilyRecordShelfStore } from './lib/familyRecordShelfData.js';

const noAttachments = new Set();

export function useBookRecordPhotos(client, userId, familyId, personId) {
  return useMemo(() => {
    if (!client || !userId || !personId || client?.adminReadOnly
        || client?.operator === 'view' || (client?.operator && !client.studioRecords && !client.accountRecordTools)) return null;
    return createFamilyRecordShelfStore(client, userId, familyId, personId, true,
      client.studioRecords || client.accountRecordTools);
  }, [client, userId, familyId, personId]);
}

export default function BookRecordPhotoPicker({ store, max = 1, onFiles, onClose }) {
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  return createPortal(<FamilyRecordPicker store={store} personId={store.personId} max={max} kind="photo" onlyRelated
    excludedIds={noAttachments} onClose={onClose} onAdd={async records => {
      const files = await Promise.all(records.map(async record => {
        const blob = await store.loadMedia(record);
        if (!blob?.size || !blob.type.startsWith('image/')) throw Error('記録の写真を読み込めませんでした。');
        return new File([blob], record.title || '記録の写真', {type:blob.type});
      }));
      if (!active.current) return;
      await onFiles(files);
      if (active.current) onClose();
    }}/>,document.body);
}
