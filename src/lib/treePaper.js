import {unionMark} from './treeUnion.js';
import {personTreeLifeCaption} from './personAge.js';
import { treeNameLabels } from './treeNameLabels.js';
import { TREE_NODE_WIDTH } from './familyTreeLayout.js';

export const sheets = { A4:[297,210], A3:[420,297], A2:[594,420], A1:[841,594], A0:[1189,841], BOOK:[296,210] };
const pt = 72/25.4;
const unique = a => [...new Set(a)].sort((a,b)=>a-b);
const chars = s => Array.from(s.trim().replace(/\s+/g,' '));
export const columnAdvance = (c,life=false) => c===' ' ? (life ? .5 : .38) : 1.06;
const length = (a,life=false) => a.reduce((n,c)=>n+columnAdvance(c,life),0);

const digits='〇一二三四五六七八九';
function kanjiNumber(value) {
  const n=Number(value);
  if (!n) return digits[0];
  return [...String(n)].reverse().map((d,i)=>Number(d)
    ? (i && d==='1' ? '' : digits[d])+['','十','百','千'][i] : '').reverse().join('');
}

// Gregorian years use positional digits. Era years, months, days and ages use units.
export function verticalLifeText(text) {
  return text.replace(/^(\d{1,4})\.(\d{1,2})(?:\.(\d{1,2}))?$/,(_,y,m,d)=>
    y+'年'+m+'月'+(d?d+'日':''))
    .replace(/^(\d+)(?=年)/,y=>[...y].map(d=>digits[d]).join(''))
    .replace(/\d{1,4}/g,kanjiNumber);
}

// Coordinates in units of one printed name character. Keep relationship
// lanes from the screen solver, replacing portrait rows with text rows.
export function formalTree(plan,centerId,mode='auto',maiden=true,settings) {
  const labels = treeNameLabels(plan,centerId,mode,false);
  const stride = TREE_NODE_WIDTH+plan.metrics.personGap;
  const detailed=settings?.showUnion!==false;
  const wide=detailed && plan.paths.some(p=>p.endReason || p.union?.union_order_a || p.union?.union_order_b);
  const x = px => px*(wide?4.8:2.31)/stride;
  const nodes = plan.nodes.map(n=>{
    const p=n.person, name=labels.get(p.id);
    const old = maiden && p.maiden_name && p.maiden_name!==p.family_name && !name.includes(p.maiden_name)
      ? chars('旧姓 '+p.maiden_name) : [];
    const main=chars(name || '不詳');
    const {birth,death,age}=settings ? personTreeLifeCaption(p,settings) : {};
    const info=[birth && '生 '+verticalLifeText(birth),death && '没 '+verticalLifeText(death),age && verticalLifeText(age)].filter(Boolean)
      .map(chars);
    const nameHeight=Math.max(length(main),length(old)*.69);
    const extra=info.length ? .3+Math.max(...info.map(a=>length(a,true)))*.59 : 0;
    return {id:p.id,main,old,info,nameHeight,extra,x:x(n.x+TREE_NODE_WIDTH/2),row:n.y,h:nameHeight};
  });
  const byId=new Map(nodes.map(n=>[n.id,n]));
  const rows=unique(nodes.map(n=>n.row));
  const links=(plan.drawingJunctions??plan.childJunctions).map(j=>({...j,children:[...j.childIds].map(id=>byId.get(id))}));
  const lines=[],cuts=[];
  let y=.6;
  for (const row of rows) {
    const members=nodes.filter(n=>n.row===row);
    const h=Math.max(...members.map(n=>n.nameHeight));
    const lanes=unique(links.filter(l=>l.children[0].row===row).map(l=>l.y));
    if (row!==rows[0]) {
      cuts.push(y+.32);
      y+=.78;
      for (const level of lanes) {
        for (const l of links) if (l.y===level && l.children[0].row===row) l.rail=y;
        y+=.6;
      }
      y+=.14;
    }
    for(const n of members) n.y=y+h/2;
    y+=h+Math.max(...members.map(n=>n.extra));
  }
  const marriages=plan.paths.filter(p=>p.kind==='spouse');
  const partners=plan.partnerPairs.map(([a,b])=>[byId.get(a),byId.get(b)].sort((u,v)=>u.x-v.x));
  const issues=[];
  for(const [a,b] of partners) {
    const path=marriages.find(m=>m.y===a.row+plan.metrics.middle && x(m.x)>a.x && x(m.x)<b.x);
    if(a.row!==b.row || nodes.some(n=>n.row===a.row && n.x>a.x && n.x<b.x)) {
      issues.push('離れた配偶者の接続は画面と同じ形式で出力してください');
      continue;
    }
    const mark=unionMark(path?.union || {spouse_end_reason:path?.endReason},a.id,detailed);
    lines.push({x1:a.x+.6,x2:b.x-(b.old.length?1.26:.6),y:a.y,kind:'spouse',mark});
  }
  for(const l of links) {
    const parents=l.parentIds.map(id=>byId.get(id));
    const from=parents[0], kind=l.kind==='adoptive'?'standard':l.kind;
    if(parents.some(p=>rows.indexOf(p.row)+1!==rows.indexOf(l.children[0].row))) issues.push('世代をまたぐ接続は画面と同じ形式で出力してください');
    const start=parents.length===1 ? from.x : x(l.originX);
    const top=from.y+(parents.length===1 ? from.h/2+from.extra+.1 : .075);
    const points=[start];
    lines.push({x:start,y1:top,y2:l.rail,kind,fromPair:parents.length===2});
    for(const n of l.children) {
      const childKind=l.adopted?.has(n.id)?'adoptive':l.kind;
      const port=plan.paths.find(p=>p.id.startsWith('child:') && p.id.endsWith(':'+n.id)
        && p.parentage===childKind && Number(p.d.split(' ')[2])===l.y);
      const entry=port ? x(Number(port.d.split(' ')[1])) : n.x;
      if (childKind==='adoptive') points.push(entry-.10,entry+.10);
      else points.push(entry);
      lines.push({x:entry,y1:l.rail,y2:n.y-n.h/2-.12,kind:childKind});
    }
    if(Math.max(...points)-Math.min(...points)>.001)
      lines.push({x1:Math.min(...points),x2:Math.max(...points),y:l.rail,kind});
  }
  const horizontal=lines.filter(l=>l.y!==undefined);
  for(const l of lines.filter(l=>l.x!==undefined)){
    l.cross=horizontal.filter(h=>h.y>l.y1+.01 && h.y<l.y2-.01 && h.x1<l.x-.01 && h.x2>l.x+.01).map(h=>h.y);
  }
  return {nodes,lines,cuts,partners,width:x(plan.width),height:y+.6,issues:[...new Set(issues)]};
}

// Cut in the gaps closest to equal widths. Insert a gutter at each
// seam so even tightly staggered generations keep their full labels.
function columns(tree,count){
  const points=unique(tree.nodes.map(n=>n.x));
  const slots=points.slice(1).map((v,i)=>(v+points[i])/2);
  const out=[];
  for(let i=1;i<count;i++){
    const target=tree.width*i/count;
    const cost=x=>Math.abs(x-target)+tree.partners.filter(([a,b])=>a.x<x && b.x>x).length*6;
    const candidates=slots.filter(v=>v>(out.at(-1)??0));
    const safe=candidates.filter(x=>Math.abs(x-target)<tree.width/count*.12 && tree.partners.every(([a,b])=>x<a.x || x>b.x));
    const cut=(safe.length?safe:candidates).sort((a,b)=>cost(a)-cost(b))[0];
    if(cut) out.push(cut);
  }
  return out;
}

export function paperLayout(tree,size,split=false) {
  const [w,h]=size;
  const innerW=(w-22)*pt, innerH=(h-22)*pt-56;
  const single=Math.min(innerW/tree.width,innerH/tree.height);
  let cx=[], cy=[];
  if(split && single<9){
    for(let count=Math.ceil(tree.width*9/innerW);count<=tree.nodes.length;count++){
      cx=columns(tree,count);
      const edges=[0,...cx,tree.width];
      if(edges.slice(1).every((v,i)=>v-edges[i]+3<=innerW/8.7) || cx.length<count-1) break;
    }
    let top=0;
    while(tree.height-top>innerH/8.4){
      const next=tree.cuts.filter(c=>c>top && c-top<innerH/9).at(-1);
      if(!next) break;
      cy.push(next);
      top=next;
    }
  }
  // Expand whitespace within each page, keeping type and strokes at
  // their native size. Do not stretch glyphs to fill a wide sheet.
  const pages=[];
  const xs=[0,...cx,tree.width],ys=[0,...cy,tree.height];
  const gutter=cx.length?1.5:0;
  const width=Math.max(...xs.slice(1).map((v,i)=>v-xs[i]))+2*gutter;
  const height=Math.max(...ys.slice(1).map((v,i)=>v-ys[i]));
  const font=Math.min(16,innerW/width,innerH/height);
  const issues=[...tree.issues];
  const stretchX=Math.max(1,Math.min(1.55,innerW/width/font));
  const stretchY=Math.max(1,Math.min(1.32,innerH/height/font));
  const moveX=x=>x*stretchX;
  const moveY=y=>y*stretchY;
  const tips=new Map();
  for (const n of tree.nodes) {
    tips.set(n.y-n.h/2-.12,moveY(n.y)-n.h/2-.12);
    tips.set(n.y+n.h/2+(n.extra||0)+.1,moveY(n.y)+n.h/2+(n.extra||0)+.1);
  }
  for(let r=0;r<ys.length-1;r++)for(let c=0;c<xs.length-1;c++){
    const left=xs[c],right=xs[c+1],top=ys[r],bottom=ys[r+1];
    const nodes=tree.nodes.filter(n=>n.x>=left && n.x<right && n.y>=top && n.y<bottom);
    if(nodes.some(n=>n.x-(n.old.length?1.27:.52)<left-gutter || n.x+.52>right+gutter ||
       n.y-n.h/2<top || n.y+n.h/2+(n.extra||0)>bottom)) issues.push('用紙の端にかかる名前があります');
    const lines=[];
    for(const l of tree.lines){
      if(l.x!==undefined){
        if(l.x<left || l.x>=right || l.y2<=top || l.y1>=bottom)continue;
        lines.push({...l,y1:Math.max(top,l.y1),y2:Math.min(bottom,l.y2)});
      }else if(l.y>=top && l.y<bottom && l.x2>left && l.x1<right){
        lines.push({...l,x1:l.x1<left?left-gutter:l.x1,x2:l.x2>right?right+gutter:l.x2});
      }
    }
    const spaced=lines.map(l=>{
      if(l.x!==undefined) return {...l,x:moveX(l.x),cross:l.cross.map(moveY),
        y1:l.fromPair && l.y1>top ? moveY(l.y1-.075)+.075 : tips.get(l.y1)??moveY(l.y1),y2:tips.get(l.y2)??moveY(l.y2)};
      return {...l,x1:moveX(l.x1),x2:moveX(l.x2),y:moveY(l.y)};
    });
    pages.push({nodes:nodes.map(n=>({...n,x:moveX(n.x),y:moveY(n.y)})),lines:spaced,
      left:moveX(left-gutter),top:moveY(top),width:moveX(width),height:moveY(height),r,c});
  }
  return {pages,font,single,cols:xs.length-1,rows:ys.length-1,w,h,issues:[...new Set(issues)]};
}
