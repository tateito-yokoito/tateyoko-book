import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import FamilyTree from '../../../src/FamilyTree.jsx';
import { createFamilyTreeBranches } from '../../../src/lib/familyTreeBranches.js';
import { treeOrderReview } from './scenarios.js';
import '../../../src/family-avatar.css';
import '../../../src/family-place.css';
import './review.css';

const {people,relations} = treeOrderReview;
const model = createFamilyTreeBranches(people,relations);
const initialBranches = Object.fromEntries(['focus','lineage'].map(mode => {
  let changes = {};
  for (;;) {
    const visible = model.resolve(mode,'self',changes);
    const control = model.controls(mode,'self',changes,visible).find(item => !item.expanded);
    if (!control) return [mode,changes];
    changes = model.toggle(changes,control);
  }
}));

function Review() {
  const [display,setDisplay] = useState({style:'photo',spacing:100});
  const changeDisplay = (key,value) => setDisplay(current => ({...current,[key]:value}));
  return <>
    <div className="review-toolbar">
      <strong>TEST｜家系図の出生順</strong>
      <p>「夫婦と両家のきょうだい」「夫の父と二人の弟」を架空の人物で再現</p>
    </div>
    <FamilyTree people={people} relations={relations} selfId="self" centerId="self"
      initialView="whole" initialBranches={initialBranches}
      comparison={{variant:'improved',...display}} onDisplaySettingChange={changeDisplay}
      canEditRelations={false} onHome={()=>location.assign('/demo')} onOpenPerson={()=>{}} />
  </>;
}

createRoot(document.getElementById('root')).render(<Review />);
