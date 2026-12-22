import React,{useState} from 'react';
import FamilyHome,{FamilyHomeNav,familyHomeDisplayGroups} from './FamilyHome.jsx';
import FamilyTree from './FamilyTree.jsx';

export function FamilyStart({onHome,onStories,groups,...props}) {
  return <FamilyHome {...props} groups={familyHomeDisplayGroups(groups)}
    navigation={<FamilyHomeNav onHome={onHome} onStories={onStories} onFamily={props.onTree}/>}/>;
}

export function useTreeDisplay(treeDisplayKey) {
  const read = key => {
    let saved, legacy;
    try {
      saved = JSON.parse(localStorage.getItem(key));
      legacy = JSON.parse(localStorage.getItem(key.split(':')[0]));
    } catch { /* Browser storage may be unavailable. */ }
    const style = (saved ?? legacy)?.style;
    return { style:['classic','formal'].includes(style) ? style : 'photo',
      nameMode:['full','given'].includes(saved?.nameMode) ? saved.nameMode : 'auto',
      showMaiden:saved?.showMaiden !== false,
      era:(saved ?? legacy)?.era === 'japanese' ? 'japanese' : 'gregorian' };
  };
  const [state,setState] = useState(() => ({ key:treeDisplayKey,value:read(treeDisplayKey) }));
  const treeDisplay = state.key === treeDisplayKey ? state.value : read(treeDisplayKey);
  const changeTreeDisplay = (key,value) => {
    const next = { ...treeDisplay,[key]:value };
    setState({ key:treeDisplayKey,value:next });
    try { localStorage.setItem(treeDisplayKey,JSON.stringify(next)); }
    catch { /* Keep the setting for this session. */ }
  };
  return {treeDisplay,changeTreeDisplay};
}

export function FamilyTreeScreen({treeDisplay,changeTreeDisplay,...props}) {
  return <FamilyTree {...props} comparison={{variant:'improved',...treeDisplay}}
    onDisplaySettingChange={changeTreeDisplay}/>;
}
