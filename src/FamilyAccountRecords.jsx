import React, { useMemo } from 'react';
import FamilyRecordShelf from './FamilyRecordShelf.jsx';
import { createFamilyRecordShelfStore } from './lib/familyRecordShelfData.js';

export default function FamilyAccountRecords({ client, userId, familyId, person, contextual = false, existingStore, ...props }) {
  const store = useMemo(() => existingStore || createFamilyRecordShelfStore(client, userId, familyId, person.id, contextual),
    [client, userId, familyId, person.id, contextual, existingStore]);
  return <FamilyRecordShelf person={person} store={store} {...props}/>;
}
