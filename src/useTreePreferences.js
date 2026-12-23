import {useState} from 'react';
import {readPreferences,updatePreferences} from './lib/treeDisplay.js';

export function useTreePreferences(key,initial='photo') {
  function read() {
    let value;
    try { value=key && JSON.parse(localStorage.getItem(key)); } catch { /* local only */ }
    return readPreferences(value,initial);
  }
  const [saved,setSaved]=useState(()=>({key,value:read()}));
  const current=saved.key===key?saved.value:read();
  const change=(field,value)=>{
    const next=updatePreferences(current,field,value);
    setSaved({key,value:next});
    try { if(key) localStorage.setItem(key,JSON.stringify(next)); } catch { /* session only */ }
  };
  return [{style:current.style,...current.profiles[current.style]},change];
}
