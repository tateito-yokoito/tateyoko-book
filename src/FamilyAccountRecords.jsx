import React, { useMemo } from 'react';
import FamilyRecordShelf from './FamilyRecordShelf.jsx';
import { createFamilyRecordShelfStore } from './lib/familyRecordShelfData.js';

export default function FamilyAccountRecords({ client, userId, familyId, person, contextual = false, ...props }) {
  const store = useMemo(() => createFamilyRecordShelfStore(client, userId, familyId, person.id, contextual),
    [client, userId, familyId, person.id, contextual]);
  return <FamilyRecordShelf person={person} store={store} {...props}/>;
}
