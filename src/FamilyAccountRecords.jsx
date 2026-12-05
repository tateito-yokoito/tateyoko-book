import React, { useMemo } from 'react';
import FamilyRecordShelf from './FamilyRecordShelf.jsx';
import { createFamilyRecordShelfStore } from './lib/familyRecordShelfData.js';

export default function FamilyAccountRecords({ client, userId, familyId, person, ...props }) {
  const store = useMemo(() => createFamilyRecordShelfStore(client, userId, familyId, person.id),
    [client, userId, familyId, person.id]);
  return <FamilyRecordShelf person={person} store={store} {...props}/>;
}
