import React from 'react';
import FamilyPlaceApp from './FamilyPlaceApp.jsx';
import { extendedPublicFamilyDemoTree } from './lib/familyTreeDemoData.js';
import { createPublicFamilyDemo } from './lib/familyPlacePublicDemo.js';

const demo = createPublicFamilyDemo(extendedPublicFamilyDemoTree,'tateyoko.familyTreePreview.v1');

export default function FamilyTreeViewsPreview() {
  return <FamilyPlaceApp publicDemo demo={demo} treePreview/>;
}
