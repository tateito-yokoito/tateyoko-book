import React,{useState} from 'react';
import FamilyHome,{FamilyHomeNav,familyHomeDisplayGroups} from './FamilyHome.jsx';
import FamilyTree from './FamilyTree.jsx';

export function FamilyStart({onHome,onStories,groups,...props}) {
  return <FamilyHome {...props} groups={familyHomeDisplayGroups(groups)}
    navigation={<FamilyHomeNav onHome={onHome} onStories={onStories} onFamily={props.onTree}/>}/>;
}

export function useTreeDisplay(treeDisplayKey) {
  const [treeDisplay,setTreeDisplay] = useState(() => {
    let saved;
    try { saved = JSON.parse(localStorage.getItem(treeDisplayKey)); }
    catch { /* Browser storage may be unavailable. */ }
    return { style:saved?.style === 'classic' ? 'classic' : 'photo',
      era:saved?.era === 'japanese' ? 'japanese' : 'gregorian' };
  });
  const changeTreeDisplay = (key,value) => {
    const next = { ...treeDisplay,[key]:value };
    setTreeDisplay(next);
    try { localStorage.setItem(treeDisplayKey,JSON.stringify(next)); }
    catch { /* Keep the setting for this session. */ }
  };
  return {treeDisplay,changeTreeDisplay};
}

export function FamilyTreeScreen({treeDisplay,changeTreeDisplay,...props}) {
  return <FamilyTree {...props} comparison={{variant:'improved',...treeDisplay}}
    onDisplaySettingChange={changeTreeDisplay}/>;
}
