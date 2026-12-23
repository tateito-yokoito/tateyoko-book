import React,{useState,useMemo} from 'react'
import {createRoot} from 'react-dom/client'
import '../../src/family-place.css'
import Tree from '../../src/FamilyTree.jsx'
import {FamilyAvatarProvider} from '../../src/FamilyAvatar.jsx'
import {useTreePreferences} from '../../src/useTreePreferences.js'
import {treeStyles} from '../../src/lib/treeDisplay.js'
import {cases,unionSample} from './tree-union-samples.js'
import FamilyRelationshipEditor from '../../src/FamilyRelationshipEditor.jsx'
import {unionFields} from '../../src/lib/treeUnion.js'
function App(){
 const [i,I]=useState(4),[center,C]=useState('a'),[edit,E]=useState(false),[r,R]=useState(0)
 const storageKey='sample.tree-unions.v1'
 const [d,change]=useTreePreferences(storageKey)
 const {people,relations}=useMemo(()=>{const tree=unionSample(i);tree.relations=JSON.parse(localStorage.getItem(storageKey+i))||tree.relations;return tree},[i,r])
 React.useEffect(()=>{
   if(edit)return
   const job=setTimeout(()=>document.querySelector('[aria-label="表示倍率"] button:last-child')?.click(),50)
   return ()=>clearTimeout(job)
 },[i,d.style,d.showUnion,edit])
 return <><div className="qa"><div className="row"><strong>婚姻関係　<span>架空の家族 ／ TEST</span></strong>
 <div>{cases.map((n,j)=><button key={j} aria-pressed={i===j} onClick={()=>{I(j);C('a');E(false)}}>{n}</button>)}</div></div>
 <div className="row"><div>{Object.entries(treeStyles).map(([k,v])=><button key={k} aria-pressed={k===d.style} onClick={()=>{change('style',k);E(false)}}>{v}</button>)}</div>
 <div>{[true,false].map(v=><button key={String(v)} aria-pressed={d.showUnion===v} onClick={()=>change('showUnion',v)}>{v?'詳細を表示':'詳細を非表示'}</button>)}</div>
 <div><button onClick={()=>E(!edit)}>{edit?'家系図に戻る':'関係を編集'}</button><button disabled={edit} onClick={()=>{document.querySelector('.ft-menu-trigger').click();setTimeout(()=>document.querySelector('.ft-menu-row svg').closest('button').click(),40)}}>印刷</button></div></div>
 <div className="row">{d.showUnion?'横二重線は婚姻、横一重線は事実婚。斜線は離婚・関係解消。数字は左の人｜右の人の順で、– は未登録です。':'横線に統一しました。つながりは残ります。'}　印刷時は印刷用の設定を選べます。</div></div>
 <FamilyAvatarProvider selfId="a" people={people} relations={relations}><div className="fp-app is-tree">
 {edit?<div className="editor"><button onClick={()=>{localStorage.removeItem(storageKey+i);R(r+1)}}>この見本を初期状態に戻す</button>
 <FamilyRelationshipEditor key={i} person={people[0]} people={people} relations={relations} suggestions={[]} onSave={async(other,role,id,union)=>{
 if(role!=='spouse'||!id){alert('見本では登録済みのパートナーを編集できます。');return false}
 localStorage.setItem(storageKey+i,JSON.stringify(relations.map(v=>v.id===id?{...v,...unionFields(union,true)}:v)));R(r+1);return id
 }} onRemove={()=>false}/></div>:
 <Tree key={i+d.style+d.showUnion} people={people} relations={relations} centerId={center} selfId="a" initialView="whole" initialZoom={Math.min(1.25,innerWidth/610,(innerHeight-260)/480)} onCenter={C} onHome={()=>C('a')} onOpenPerson={C} canEditRelations={false} comparison={{variant:'improved',...d,storageKey}} onDisplaySettingChange={change}/>}
 </div></FamilyAvatarProvider></>
}
createRoot(document.getElementById('root')).render(<App/>)
