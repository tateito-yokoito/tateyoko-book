import React, { useRef, useState } from 'react';
import { FamilyAvatarProvider } from './FamilyAvatar.jsx';
import FamilyPersonPage from './FamilyPersonPage.jsx';
import FamilyTree from './FamilyTree.jsx';
import { extendedPublicFamilyDemoTree } from './lib/familyTreeDemoData.js';
import './family-place.css';

export default function FamilyTreeViewsPreview() {
  const [{ people,relations }] = useState(extendedPublicFamilyDemoTree);
  const [centerId,setCenterId] = useState('self');
  const [personId,setPersonId] = useState(null);
  const [tab,setTab] = useState('ring');
  const view = useRef({});
  const person = people.find(item => item.id === personId);
  const openPerson = id => { setTab('ring'); setPersonId(id); };
  const openTreeAt = id => {
    view.current = {};
    setCenterId(id);
    setPersonId(null);
  };

  return <FamilyAvatarProvider people={people} relations={relations}>
    <div className={`fp-app${person ? '' : ' is-tree'}`}>
      {person ? <FamilyPersonPage key={person.id} person={person} activeTab={tab} onTabChange={setTab}
        onOpenTree={() => openTreeAt(person.id)} onBack={() => setPersonId(null)} backLabel="家系図" entryOrigin="tree"/>
        : <FamilyTree people={people} relations={relations} selfId="self" centerId={centerId} onCenter={setCenterId}
          onHome={() => openPerson('self')} onOpenPerson={openPerson}
          initialView={view.current.mode} initialZoom={view.current.zoom} initialBranches={view.current.branches}
          initialGutters={view.current.gutters}
          restoreScrollLeft={view.current.left} restoreScrollTop={view.current.top}
          onViewChange={(mode,zoom,branches,gutters) => { Object.assign(view.current,{ mode,zoom,branches,gutters }); }}
          onScrollLeft={(left,top) => { Object.assign(view.current,{ left,top }); }}/>}
    </div>
  </FamilyAvatarProvider>;
}
