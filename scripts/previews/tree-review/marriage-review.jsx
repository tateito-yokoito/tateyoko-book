import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import FamilyAvatar,{FamilyAvatarProvider} from '../../../src/FamilyAvatar.jsx';
import {scenarios} from './scenarios.js';
import './marriage-review.css';

const data=scenarios.multiple;
const person=id=>data.people.find(p=>p.id===id);
const marriages=data.relations.filter(r=>r.relation_type==='spouse');
const parents=new Map();
for(const r of data.relations.filter(r=>r.relation_type==='parent_child')){
  const ids=parents.get(r.person_b_id)??[];
  ids.push(r.person_a_id);
  parents.set(r.person_b_id,ids);
}
const childrenOf=(...ids)=>[...parents].filter(([,ps])=>ps.length===ids.length && ids.every(id=>ps.includes(id))).map(([child])=>child);
const endpoints=r=>[r.person_a_id,r.person_b_id];
const degrees=new Map();
for(const r of marriages)for(const id of endpoints(r))degrees.set(id,(degrees.get(id)||0)+1);
const hub=[...degrees].sort((a,b)=>b[1]-a[1])[0][0];
const partners=marriages.filter(r=>endpoints(r).includes(hub)).map(r=>{
  const id=endpoints(r).find(id=>id!==hub);
  return {id,past:r.kind.startsWith('元'),children:childrenOf(hub,id)};
}).sort((a,b)=>b.children.length-a.children.length || Number(a.past)-Number(b.past));
const variants=[
 ['A','横一列・上に専用線','端に共通人物を置き、離れた婚姻関係には高さの異なる専用線を使います。'],
 ['B','中央から左右へ','共通人物の左右に、子のいる組と現在の配偶者を優先して配置します。'],
 ['C','婚姻ごとに区切る','婚姻が3件以上のとき、組ごとに親と子を表示します。共通人物の名前は各組にも記します。']
];
function Portrait({id}){
  return <span className="portrait"><FamilyAvatar person={person(id)}/></span>;
}
function Node({id,x,y}){
  return <g><foreignObject x={x-24} y={y-24} width="48" height="48"><Portrait id={id}/></foreignObject>
    <text x={x} y={y+42} textAnchor="middle">{person(id).display_name}</text></g>;
}
function Diagram({central}){
  const rows=partners.map((p,i)=>({...p,col:central?(i%2?1:-1)*Math.ceil((i+1)/2):i+1}));
  const min=Math.min(0,...rows.map(p=>p.col)),max=Math.max(0,...rows.map(p=>p.col));
  const pos=col=>56+(col-min)*124;
  const x=pos(0),y=58+rows.length*15;
  const paths=[],nodes=[<Node key={hub} id={hub} x={x} y={y}/>];
  function kids(ids,anchor,top){
    ids.forEach((id,i)=>{
      const end=anchor+(i-(ids.length-1)/2)*88;
      paths.push(<path key={'child'+id} className="child" d={`M ${anchor} ${top} V ${y+76} H ${end} V ${y+100}`}/>);
      nodes.push(<Node key={id} id={id} x={end} y={y+124}/>);
    });
  }
  kids(childrenOf(hub),x,y+54);
  for(const p of rows){
    const px=pos(p.col),dir=Math.sign(p.col),dist=Math.abs(p.col);
    const anchor=px-dir*62, track=y-31-dist*16;
    const start=x+dir*(6+14/dist);
    const path=dist===1?`M ${x+dir*24} ${y} H ${px-dir*24}`:
      `M ${start} ${y-Math.sqrt(24**2-(start-x)**2)} V ${track} H ${anchor} V ${y} H ${px-dir*24}`;
    paths.push(<path key={p.id} className={p.past?'past':'current'} d={path}/>,
      <circle key={'joint'+p.id} cx={anchor} cy={y} r="3" fill="#9b812c"/>);
    nodes.push(<Node key={p.id} id={p.id} x={px} y={y}/>);
    kids(p.children,anchor,y);
    kids(childrenOf(p.id),px,y+54);
  }
  const [expanded,setExpanded]=useState(false);
  return <><button className="zoom" aria-pressed={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?'全体を表示':'拡大して見る'}</button><div className={expanded?'pan expanded':'pan'} tabIndex="0" aria-label="横にスクロールして家系図を見る"><svg viewBox={'0 0 '+(pos(max)+56)+' '+(y+183)} width={pos(max)+56} height={y+183} role="img" aria-label="婚姻と登録された親子関係">{paths}{nodes}</svg></div></>;
}
function Groups(){
  return <><div className="identity"><Portrait id={hub}/>{person(hub).display_name}</div><div className="groups">{partners.map(p=><section key={p.id}>
    <small>{p.past?'元配偶者':'現在の配偶者'}</small>
    <div className="pair"><span>{person(hub).display_name}</span><i className={p.past?'dashed':''}/><span><Portrait id={p.id}/>{person(p.id).display_name}</span></div>
    {p.children.length>0 && <div className="offspring"><small>この二人の子</small>{p.children.map(id=><div key={id}><Portrait id={id}/>{person(id).display_name}</div>)}</div>}
  </section>)}{[hub,...partners.map(p=>p.id)].filter(id=>childrenOf(id).length).map(id=><section key={'single'+id}><small>{person(id).display_name}さんだけが親として登録されている子</small>
  {childrenOf(id).map(child=><div className="identity" key={child}><Portrait id={child}/>{person(child).display_name}</div>)}</section>)}</div></>;
}
function App(){
  const [active,setActive]=useState(new URLSearchParams(location.search).get('plan')||'B');
  return <FamilyAvatarProvider people={data.people} relations={data.relations}><main><h1>三つの婚姻関係</h1><nav aria-label="配置案">{variants.map(([v])=><button key={v} aria-pressed={v===active} onClick={()=>{setActive(v);history.replaceState(null,'','?plan='+v)}}>{v}案</button>)}</nav>
  {variants.map(([v,title,desc])=><article className={v===active?'selected':''} key={v}><h2>{v}案　{title}</h2><p>{desc}</p>{v==='C'?<Groups/>:<Diagram central={v==='B'}/>}</article>)}
  <footer>実線は現在の婚姻、点線は過去の婚姻、緑の線は親子関係です。</footer></main></FamilyAvatarProvider>;
}
createRoot(document.getElementById('root')).render(<App/>);
