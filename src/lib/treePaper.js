import { railJumps,jumpPath } from './treeCrossings.js';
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

export const lifeScale=.62;

// Expand only the gaps that need room. Apply the same monotone mapping to
// every generation and to all branch ports so aligned stems stay aligned.
function reserveColumns(nodes,partners,width,side) {
  const adjacent=new Map(nodes.map(n=>[n,new Set()]));
  for(const [a,b] of partners){adjacent.get(a).add(b);adjacent.get(b).add(a);}
  const rows=new Map(),offsets=new Map();
  for(const n of nodes){
    const mates=[...adjacent.get(n)];
    const direction=mates.some(m=>m.x<n.x)&&!mates.some(m=>m.x>n.x)?1:-1;
    n.oldX=.88*direction;
    if(side)n.infoX=n.info.map((_,i)=>direction*((n.old.length?1.61:.93)+.69*(direction<0?i:n.info.length-1-i)));
    const outer=n.infoX?.length?Math.max(...n.infoX.map(Math.abs))+.34:n.old.length?1.24:.52;
    n.left=direction<0?outer:.52;
    n.right=direction>0?outer:.52;
    if(!side)continue;
    n.block=Math.max(n.nameHeight,n.infoHeight);
    n.extra=0;
  }
  let shift=0;
  for(const n of [...nodes].sort((a,b)=>a.x-b.x)){
    const a=rows.get(n.row);
    if(a){
      const gap=adjacent.get(n).has(a)?1.06:(a.right>.52 || n.left>.52) ? .62 : .34;
      shift=Math.max(shift,a.x+offsets.get(a.x)+a.right+gap+n.left-n.x);
    }
    shift=Math.max(shift,n.left+.24-n.x);
    offsets.set(n.x,shift);
    rows.set(n.row,n);
  }
  const knots=[...offsets];
  function map(v) {
    const i=knots.findIndex(([x])=>x>=v);
    if(i<0)return v+shift;
    if(!i)return v+knots[0][1];
    const [x0,a]=knots[i-1],[x1,b]=knots[i];
    return v+a+(b-a)*(v-x0)/(x1-x0);
  }
  for(const n of nodes)n.x=map(n.x);
  return {map,width:Math.max(map(width),...nodes.map(n=>n.x+n.right+.24))};
}

// Coordinates in units of one printed name character. Keep relationship
// lanes from the screen solver, replacing portrait rows with text rows.
export function formalTree(plan,centerId,mode='auto',maiden=true,settings,placement='below') {
  const labels = treeNameLabels(plan,centerId,mode,false);
  const stride = TREE_NODE_WIDTH+plan.metrics.personGap;
  const detailed=settings?.showUnion!==false;
  const wide=detailed && plan.paths.some(p=>p.endReason || p.union?.union_order_a || p.union?.union_order_b);
  const baseX = px => px*(wide?4.8:2.31)/stride;
  const nodes = plan.nodes.map(n=>{
    const p=n.person, name=labels.get(p.id);
    const old = maiden && p.maiden_name && p.maiden_name!==p.family_name && !name.includes(p.maiden_name)
      ? chars('旧姓 '+p.maiden_name) : [];
    const main=chars(name || '不詳');
    const {birth,death,age}=settings ? personTreeLifeCaption(p,settings) : {};
    const info=[birth && '生 '+verticalLifeText(birth),death && '没 '+verticalLifeText(death),age && verticalLifeText(age)].filter(Boolean)
      .map(chars);
    const nameHeight=Math.max(length(main),length(old)*.69);
    const infoHeight=info.length ? Math.max(...info.map(a=>length(a,true)))*lifeScale : 0;
    const extra=infoHeight ? .3+infoHeight : 0;
    return {id:p.id,main,old,info,infoHeight,nameHeight,extra,x:baseX(n.x+TREE_NODE_WIDTH/2),row:n.y,h:nameHeight};
  });
  const byId=new Map(nodes.map(n=>[n.id,n]));
  const partners=plan.partnerPairs.map(([a,b])=>[byId.get(a),byId.get(b)].sort((u,v)=>u.x-v.x));
  const side=placement==='side' && nodes.some(n=>n.info.length);
  // Old surnames need their own outer column even when dates sit below
  // the name (or are missing). Use the same bounds for both types of line.
  const reserve=side||nodes.some(n=>n.old.length)
    ?reserveColumns(nodes,partners,baseX(plan.width),side):null;
  const x=px=>reserve?reserve.map(baseX(px)):baseX(px);
  const rows=unique(nodes.map(n=>n.row));
  const links=(plan.drawingJunctions??plan.childJunctions).map(j=>({...j,children:[...j.childIds].map(id=>byId.get(id))}));
  const lines=[],cuts=[];
  let y=.6;
  for (const row of rows) {
    const members=nodes.filter(n=>n.row===row);
    const h=Math.max(...members.map(n=>n.block??n.nameHeight));
    const lanes=unique(links.filter(l=>l.children[0].row===row).map(l=>l.y));
    if (row!==rows[0]) {
      cuts.push(y+.32);
      const mixed=links.some(l=>l.children[0].row===row && (l.kind==='adoptive'||l.adopted?.size));
      y+=mixed?1:.84;
      for (const level of lanes) {
        for (const l of links) if (l.y===level && l.children[0].row===row) l.rail=y;
        y+=.6;
      }
      y+=mixed ? .40 : .24;
    }
    for(const n of members) n.y=y+h/2;
    y+=h+Math.max(...members.map(n=>n.extra));
  }
  const marriages=plan.paths.filter(p=>p.kind==='spouse');

  const issues=[];
  for(const [a,b] of partners) {
    const path=marriages.find(m=>m.y===a.row+plan.metrics.middle && x(m.x)>a.x && x(m.x)<b.x);
    if(a.row!==b.row || nodes.some(n=>n.row===a.row && n.x>a.x && n.x<b.x)) {
      issues.push('離れた配偶者の接続は画面と同じ形式で出力してください');
      continue;
    }
    const mark=unionMark(path?.union || {spouse_end_reason:path?.endReason},a.id,detailed);
    lines.push({x1:a.x+(reserve?a.right+.08:.6),x2:b.x-(reserve?b.left+.08:.6),y:a.y,kind:'spouse',mark});
  }
  for(const l of links) {
    const parents=l.parentIds.map(id=>byId.get(id));
    const from=parents[0], kind=l.kind==='adoptive'?'standard':l.kind;
    if(parents.some(p=>rows.indexOf(p.row)+1!==rows.indexOf(l.children[0].row))) issues.push('世代をまたぐ接続は画面と同じ形式で出力してください');
    let start=parents.length===1 ? from.x : x(l.originX);
    if(reserve && parents.length===2){
      const [a,b]=[...parents].sort((u,v)=>u.x-v.x);
      start=Math.max(a.x+a.right+.18,Math.min(b.x-b.left-.18,start));
    }
    const top=from.y+(parents.length===1 ? from.h/2+from.extra+.1 : .075);
    if(l.singleEntry!=null){
      const entry=x(l.singleEntry),end=l.children[0].y-l.children[0].h/2-.12;
      const dir=Math.sign(entry-start);
      const pair=parents.length===2;
      if(Math.abs(entry-start)<.18)lines.push({x:entry,y1:top,y2:end,kind:'adoptive',fromPair:pair});
      else {
        lines.push({x:start,y1:top,y2:l.rail,kind:'adoptive',fromPair:pair,turnOut:-dir},
          {x1:Math.min(start,entry),x2:Math.max(start,entry),y:l.rail,kind:'adoptive',turn:-dir},
          {x:entry,y1:l.rail,y2:end,kind:'adoptive',turnIn:-dir});
      }
      continue;
    }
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
  return {nodes,lines,cuts,partners,placement:side?'side':'below',width:reserve?.width??x(plan.width),height:y+.6,issues:[...new Set(issues)]};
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
  const innerW=(w-22)*pt;
  const footer=treeLegend(tree.lines,innerW-96).extra+(split?14:0);
  const innerH=(h-22)*pt-56-footer;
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
  const gutter=cx.length?Math.max(1.5,...tree.nodes.map(n=>Math.max(n.left||0,n.right||0))):0;
  const width=Math.max(...xs.slice(1).map((v,i)=>v-xs[i]))+2*gutter;
  const height=Math.max(...ys.slice(1).map((v,i)=>v-ys[i]));
  const font=Math.min(16,innerW/width,innerH/height);
  const issues=[...tree.issues];
  const stretchX=Math.max(1,Math.min(1.55,innerW/width/font));
  const stretchY=Math.max(1,Math.min(1.44,innerH/height/font));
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
    if(nodes.some(n=>n.x-(n.left??(n.old.length?1.27:.52))<left-gutter || n.x+(n.right??.52)>right+gutter ||
       n.y-(n.block??n.h)/2<top || n.y+(n.block??n.h)/2+(n.extra||0)>bottom)) issues.push('用紙の端にかかる名前があります');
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
  return {pages,font,single,footer,cols:xs.length-1,rows:ys.length-1,w,h,issues:[...new Set(issues)]};
}

// Compare at equal paper size. Avoid extra sheets merely to win a fraction
// of a point. With equivalent legibility, favour fewer crossings and bends.
export function formalCandidates(plan,id,mode,maiden,settings) {
  const below=formalTree(plan,id,mode,maiden,settings);
  if(!below.nodes.some(n=>n.info.length))return [below];
  return [below,formalTree(plan,id,mode,maiden,settings,'side')];
}

export function choosePaper(trees,size,split=false) {
  const candidates=trees.map(tree=>{
    const result=paperLayout(tree,size,split);
    const bends=tree.lines.reduce((sum,l)=>sum+(l.cross?.length||0)+(l.kind!=='spouse'&&l.x1!==undefined?1:0),0);
    return {...result,tree,bends};
  });
  return candidates.sort((a,b)=>a.issues.length-b.issues.length ||
    a.pages.length-b.pages.length ||
    (Math.abs(a.font-b.font)>.1?b.font-a.font:0) ||
    a.bends-b.bends || Number(b.tree.placement==='side')-Number(a.tree.placement==='side'))[0];
}

// Print choices never change the interactive board or the stored family data.
export function fitSheet(trees,dimensions,{orientation='auto',placement='auto',split=false}={},photoFont) {
  const options=trees.length>1 && placement!=='auto'?trees.filter(t=>t.placement===placement):trees;
  const sizes=[dimensions];
  if(orientation==='portrait') sizes[0]=[...dimensions].reverse();
  if(orientation==='auto') sizes.push([...dimensions].reverse());
  const fits=sizes.map(d=>photoFont
    ? {w:d[0],h:d[1],font:photoFont(d),issues:[],pages:[],bends:0}
    : choosePaper(options,d,split));
  return fits.sort((a,b)=>a.issues.length-b.issues.length || a.pages.length-b.pages.length ||
    b.font-a.font || a.bends-b.bends)[0];
}

export function recommendSheet(trees,settings={},photoFont) {
  const hasInfo=trees.some(t=>t.nodes.some(n=>n.info.length));
  const minFont=hasInfo?Math.max(9,6/(photoFont?11/16:lifeScale)):9;
  for(const size of ['A4','A3','A2','A1','A0']){
    const layout=fitSheet(trees,sheets[size],{...settings,split:false},photoFont);
    if(!layout.issues.length && layout.font>=minFont) return {size,layout};
  }
  return null;
}

// Coordinates are in name-height units for both the board and printed sheets.
// Recompute clearance after fitting/clipping, which can change the neighbours.
export function formalBridges(line,lines) {
  if(line.y===undefined || line.kind==='spouse')return [];
  const {x1,x2,y}=line;
  const stems=lines.filter(l=>l.x>x1+.01 && l.x<x2-.01 && l.y1<y-.01 && l.y2>y+.01)
    .map(l=>({x:l.x,half:l.kind==='adoptive'?.075:0}));
  return railJumps(y,x1,x2,stems,lines,.36);
}

export function formalStem(line,bridges,offset=0) {
  if(line.x!==undefined) {
    const x=line.x+offset;
    return 'M '+x+' '+(line.y1+(line.turnIn||0)*offset)+' V '+(line.y2+(line.turnOut||0)*offset);
  }
  const y=line.y+offset,dx=(line.turn||0)*offset;
  let d='M '+(line.x1+dx)+' '+y;
  for(const jump of bridges){
    const arc=jumpPath(jump,y);
    d+=' H '+(jump.x-jump.radius)+' '+arc.slice(arc.indexOf('A'));
  }
  return d+' H '+(line.x2+dx);
}

export function photoPrintGap(plan,settings) {
  const {orientation='auto',paperSize='auto',custom=[500,350]}=settings;
  const fixed=['BOOK','custom'].includes(paperSize);
  const scale=([w,h])=>Math.min((w-16)*96/25.4/plan.width,((h-16)*96/25.4-110)/plan.height)*12;
  const size=paperSize==='auto'?(recommendSheet([],{orientation},scale)?.size||'A0'):paperSize;
  const {w,h}=fitSheet([],sheets[size]||custom.map(v=>Math.max(148,Math.min(1600,Number(v)||148))),
    {orientation:fixed?'landscape':orientation},scale);
  const levels=plan.nodes.map(n=>n.generation);
  const steps=Math.max(...levels)-Math.min(...levels);
  if (!(steps>0)) return 0;
  const available=((h-16)*96/25.4-110)*plan.width/((w-16)*96/25.4);
  return Math.max(0,Math.min(118,Math.floor((available*.96-plan.height)/steps)));
}

// Units are PDF points. The last row is reserved for page navigation and branding.
export function treeLegend(lines,width) {
  const marks=lines.map(l=>l.mark).filter(Boolean);
  const entries=[];
  function add(symbol,label){entries.push({symbol,label,width:26+9*label.length});}
  if(marks.some(m=>m.kind==='neutral')) add('pair','配偶者・パートナー');
  else {
    if(marks.some(m=>m.kind==='marriage')) add('pair','婚姻');
    if(marks.some(m=>m.kind==='partnership')) add('single','内縁・事実婚');
    if(marks.some(m=>m.slash)) add('slash','離婚・関係解消');
    if(marks.some(m=>m.sequence)) add('order','左右の婚姻・パートナー順');
  }
  if(lines.some(l=>l.kind!=='spouse')) add('parent','親子');
  if(lines.some(l=>l.kind==='adoptive')) add('double','養子縁組');
  if(lines.some(l=>l.bridges?.length || l.cross?.some(y=>y>l.y1 && y<l.y2))) add('bridge','跨ぎ線　交差のみ・つながりなし');
  let row=0,x=0;
  for(const e of entries){
    if(x && x+e.width>width){row++;x=0;}
    Object.assign(e,{x,row});
    x+=e.width;
  }
  return {entries,extra:row*14};
}
