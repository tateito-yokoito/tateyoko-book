import React from 'react';
import { treeStyles } from './lib/treeDisplay.js';

export function StyleSelect({style,change,print=false}) {
  return <label>{print?'仕上げ':'表示スタイル'}
    <select value={style} onChange={e=>change('style',e.target.value)}>
      {Object.entries(treeStyles).map(([key,name])=><option key={key} value={key}>{name}</option>)}
    </select>
  </label>;
}
export function TreeSettings({settings,change}) {
  const select=(label,key,options)=><label>{label}
    <select value={settings[key]} onChange={e=>change(key,e.target.value)}>
      {Object.entries(options).map(([k,v])=><option key={k} value={k}>{v}</option>)}
    </select>
  </label>;
  const toggle=(label,key)=><label>{label}
    <input type="checkbox" role="switch" checked={settings[key]} onChange={e=>change(key,e.target.checked)}/>
  </label>;
  const dates={off:'表示しない',year:'年のみ',date:'年月日'};
  return <>
    {select('名前の表示','nameMode',{full:'姓名を表示',auto:'名字を自動省略',given:'名前のみ'})}
    {toggle('旧姓を表示','showMaiden')}
    {select('生年月日','birth',dates)}
    {select('没年月日','death',dates)}
    {toggle('年齢・享年を表示','showAge')}
    {toggle('婚姻関係の詳細を表示','showUnion')}
    {select('年代表記','era',{gregorian:'西暦',japanese:'和暦'})}
    <button type="button" className="ft-menu-row" onClick={()=>change('reset')}>このスタイルを初期設定に戻す</button>
  </>;
}
