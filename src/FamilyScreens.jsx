import React from 'react';
import {useTreePreferences} from './useTreePreferences.js';
import FamilyHome,{FamilyHomeNav,familyHomeDisplayGroups} from './FamilyHome.jsx';
import FamilyTree from './FamilyTree.jsx';

export function FamilyStart({onHome,onStories,groups,...props}) {
  return <FamilyHome {...props} groups={familyHomeDisplayGroups(groups)}
    navigation={<FamilyHomeNav onHome={onHome} onStories={onStories} onFamily={props.onTree}/>}/>;
}

export function useTreeDisplay(treeDisplayKey) {
  const [treeDisplay,changeTreeDisplay]=useTreePreferences(treeDisplayKey);
  return {treeDisplay:{...treeDisplay,storageKey:treeDisplayKey},changeTreeDisplay};
}

export function FamilyTreeScreen({treeDisplay,changeTreeDisplay,...props}) {
  return <FamilyTree {...props} comparison={{variant:'improved',...treeDisplay}}
    onDisplaySettingChange={changeTreeDisplay}/>;
}
