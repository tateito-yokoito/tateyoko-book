import React, { useRef, useState } from 'react';
import { FamilyAvatarProvider } from './FamilyAvatar.jsx';
import FamilyPersonPage from './FamilyPersonPage.jsx';
import FamilyTree from './FamilyTree.jsx';
import { extendedPublicFamilyDemoTree } from './lib/familyTreeDemoData.js';
import './family-place.css';
import './family-tree-branch-preview.css';

const branchStyles = [['a','A 丸い＋'],['b','B ＋3'],['c','C 線の先']];
const comparisonScales = [['normal','通常'],['reduced','縮小']];

export default function FamilyTreeViewsPreview({ compareBranches = false }) {
  const [{ people,relations }] = useState(extendedPublicFamilyDemoTree);
  const [centerId,setCenterId] = useState('self');
  const [personId,setPersonId] = useState(null);
  const [tab,setTab] = useState('ring');
  const [branchStyle,setBranchStyle] = useState('a');
  const [comparisonScale,setComparisonScale] = useState({ level:'normal' });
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
      {compareBranches && !person && <aside className="ft-comparison" aria-label="展開マークの比較">
        <div className="ft-comparison-options" role="group" aria-label="展開マークのデザイン">
          {branchStyles.map(([id,label]) => <button type="button" key={id} aria-pressed={branchStyle === id}
            onClick={() => setBranchStyle(id)}>{label}</button>)}
        </div>
        <div className="ft-comparison-options ft-comparison-scale" role="group" aria-label="比較倍率">
          {comparisonScales.map(([id,label]) => <button type="button" key={id} aria-pressed={comparisonScale.level === id}
            onClick={() => setComparisonScale({ level:id })}>{label}</button>)}
        </div>
      </aside>}
      {person ? <FamilyPersonPage key={person.id} person={person} activeTab={tab} onTabChange={setTab}
        onOpenTree={() => openTreeAt(person.id)} onBack={() => setPersonId(null)} backLabel="家系図" entryOrigin="tree"/>
        : <FamilyTree people={people} relations={relations} selfId="self" centerId={centerId} onCenter={setCenterId}
          onHome={() => openPerson('self')} onOpenPerson={openPerson}
          branchStyle={compareBranches ? branchStyle : undefined}
          comparisonScale={compareBranches ? comparisonScale : undefined}
          initialView={view.current.mode} initialZoom={view.current.zoom} initialBranches={view.current.branches}
          initialGutters={view.current.gutters}
          restoreScrollLeft={view.current.left} restoreScrollTop={view.current.top}
          onViewChange={(mode,zoom,branches,gutters) => { Object.assign(view.current,{ mode,zoom,branches,gutters }); }}
          onScrollLeft={(left,top) => { Object.assign(view.current,{ left,top }); }}/>}
    </div>
  </FamilyAvatarProvider>;
}
