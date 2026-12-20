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
const reviewIds = ['uncle1','uncle2','sibling1','sibling2','spouseSibling1','spouseSibling2','spouse'];
const initialBranches = Object.fromEntries(['focus','lineage'].map(mode => {
  let changes = {};
  for (const id of reviewIds) {
    const visible = model.resolve(mode,'self',changes);
    const control = model.controls(mode,'self',changes,visible).find(item => item.targets.includes(id));
    if (control) changes = model.toggle(changes,control);
  }
  return [mode,changes];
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
