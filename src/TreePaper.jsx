import {StyleSelect,TreeSettings} from './TreeSettings.jsx';
import {styleDefaults} from './lib/treeDisplay.js';
import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { treeLegend, formalBridges, formalStem, columnAdvance, formalCandidates, fitSheet, recommendSheet, lifeScale, sheets } from './lib/treePaper.js';
import './tree-paper.css';

function Column({text,x,y,size=1,life=false,primary=false}) {
  let offset=0;
  return <text x={x} y={y} textAnchor="middle" fontSize={size}
    fontWeight={primary?600:400} fill={primary?'#191914':life?'#595951':'#41413a'}>
    {text.map((ch,i)=>{
      const top=offset;
      offset+=columnAdvance(ch,life);
      return ch===' '?null:<tspan key={i} x={x} y={y+size*(top+.89)}>{ch==='（'?'︵':ch==='）'?'︶':ch}</tspan>;
    })}
  </text>;
}

function Stroke({line:l,lines}) {
  const vertical=l.x!==undefined;
  const double=l.kind==='adoptive'||(l.kind==='spouse' && l.mark?.kind!=='partnership');
  const middle=(l.x1+l.x2)/2;
  const bridges=formalBridges(l,lines);
  const strokes=(double ? [-.075,.075] : [0]).map(offset=>vertical
    ? formalStem(l,bridges,offset) : 'M '+l.x1+' '+(l.y+offset)+' H '+l.x2);
  return <g fill="none" data-formal-bridge={bridges.length || undefined}>
    {bridges.map(({y,side,radius},i)=>{
      const reach=radius < (double ? .22 : .06) ? 0 : radius-(double ? .075 : 0);
      const tip=l.x+side*reach;
      return <path key={i} d={'M '+tip+' '+(y-.13)+' v .26'} stroke="white" strokeWidth={double ? .51 : .23}/>;
    })}
    {strokes.map((d,i)=><path key={i} d={d} stroke="#282721" strokeLinecap="butt" strokeWidth=".057"/>)}
    {l.mark?.slash && <path d={'M '+(middle-.23)+' '+(l.y+.22)+' l .31 -.44'} stroke="#282721" strokeWidth=".075"/>}
    {l.mark?.label && <text x={middle} y={l.y-.32} textAnchor="middle" fill="#282721"
      fontSize={l.mark.label.length>5?.43:.55}>{l.mark.label}</text>}
  </g>;
}

function TreeDrawing({nodes,lines}) {
  return <>
      {[...lines].sort((a,b)=>Number(a.x!==undefined)-Number(b.x!==undefined)).map((l,i)=><Stroke key={i} line={l} lines={lines}/>)}
      {nodes.map(n=><g key={n.id} data-paper-person={n.id}>
        <Column x={n.x} y={n.y-n.h/2} text={n.main} primary/>
        {n.old.length>0 && <Column x={n.x+(n.oldX??-.88)} y={n.y-n.h/2} text={n.old} size={.69}/>}
        {n.info?.map((text,i)=><Column key={i} text={text} size={lifeScale} life
          x={n.x+(n.infoX?.[i]??((n.info.length-1)/2-i)*.68)} y={n.infoX?n.y-n.infoHeight/2:n.y+n.h/2+.3}/>)}
      </g>)}
  </>;
}

export function FormalBoard({tree,people,centerId,onPerson}) {
  const byId=new Map(people.map(p=>[p.id,p]));
  return <>
    <svg width="100%" height="100%" viewBox={`0 0 ${tree.width} ${tree.height}`} aria-hidden="true"
      fontFamily="'Hiragino Mincho ProN','Yu Mincho','Noto Serif CJK JP',serif" fill="#262620">
      <TreeDrawing {...tree}/>
    </svg>
    {tree.nodes.map(n=><button key={n.id} type="button" className="ft-formal-person"
      data-person-id={n.id} aria-current={n.id===centerId || undefined} aria-haspopup="dialog"
      aria-label={byId.get(n.id).display_name+'さんの人物メニュー'} onClick={()=>onPerson(n.id)}
      style={{left:(n.x+(n.left?(n.right-n.left)/2:n.old.length?-.28:0))/tree.width*100+'%',top:(n.y+n.extra/2)/tree.height*100+'%',
        width:(n.left?n.left+n.right+.18:n.old.length ? 2.1 : 1.64)/tree.width*100+'%',height:((n.block??n.h)+n.extra+.32)/tree.height*100+'%'}}/>)}
  </>;
}

const samples={
  pair:'M0 -5H14 M0 -2H14',single:'M0 -4H14',slash:'M0 -5H14 M0 -2H14 M4 1L10 -8',
  parent:'M7 -9V2',double:'M5.5 -9V2 M8.5 -9V2',
  bridge:'M0 -4H7 M11 -4H15 M6 -10V-7 A3 3 0 0 1 6 -1V2'
};
export function LegendSample({symbol}) {
  return symbol==='order'?<text y={0} fill="#282721">左|右</text>:<path d={samples[symbol]} stroke="#282721" fill="none" strokeWidth=".85"/>;
}

export function PaperPage({layout,page,index,title,credit,date,brand,legend=true}) {
  const {w,h,font,cols,rows}=layout;
  const {left,top,width,height,nodes,lines,r,c}=page;
  const total=rows*cols;
  const points=72/25.4, W=w*points,H=h*points, inset=11*points;
  const footer=layout.footer||0;
  const startX=(W-width*font)/2, startY=(H-footer-height*font)/2+6;
  const {entries}=treeLegend(lines,W-2*inset-96);
  return <svg className="tp-page" viewBox={'0 0 '+W+' '+H} width={w+'mm'} height={h+'mm'}
    xmlns="http://www.w3.org/2000/svg" role="img" aria-label={title+' '+(index+1)+'枚目'}
    fontFamily="'Hiragino Mincho ProN','Yu Mincho','Noto Serif CJK JP',serif" fill="#262620">
    <rect width={W} height={H} fill="white"/>
    <rect x={inset-10} y={inset-10} width={W-2*inset+20} height={H-2*inset+20} stroke="#706a59" fill="none" strokeWidth=".75"/>
    <path d={'M '+inset+' '+(inset+26)+' H '+(W-inset)+' M '+inset+' '+(H-inset-16-footer)+' H '+(W-inset)} stroke="#98927e" strokeWidth=".5"/>
    <text fontSize="18" letterSpacing="3" x={inset} y={inset+16}>{title}</text>
    <text fontSize="10" x={W-inset} y={inset+15} textAnchor="end">{credit && '作成　'+credit+'　　 '}{date}</text>
    <g transform={'translate('+startX+' '+startY+') scale('+font+') translate('+(-left)+' '+(-top)+')'}>
      <TreeDrawing nodes={nodes} lines={lines}/>
    </g>
    <g fontSize="9">
      {legend && entries.map(({x,row,symbol,label})=>
        <g key={symbol} data-legend={symbol} transform={`translate(${inset+x} ${H-inset-footer+row*14})`}>
          <LegendSample symbol={symbol}/><text x="20">{label}</text>
        </g>)}
      {total>1 && <text x={W/2} y={H-inset} textAnchor="middle">{r>0?'↑ '+(index+1-cols)+'　':''}{c>0?'← '+index+'　':''}【 {index+1} / {total} 】{c+1<cols?'　'+(index+2)+' →':''}{r+1<rows?'　'+(index+1+cols)+' ↓':''}</text>}
      {brand && <text x={W-inset} y={H-inset} textAnchor="end">たて糸 ∞ よこ糸</text>}
    </g>
  </svg>;
}

export default function TreePaper({plan,centerId,familyName,settings={style:"formal",...styleDefaults("formal")},change,preview,onClose,children,details}){
  const {paperSize:size='auto',orientation='auto',placement='auto',custom=[500,350],split=false,brand=false,japaneseDate:japanese=true}=settings;
  const setSize=v=>change('paperSize',v),setCustom=v=>change('custom',v);
  const setSplit=v=>change('split',v),setBrand=v=>change('brand',v),setJapanese=v=>change('japaneseDate',v);
  const {style:format,showMaiden:old,nameMode:name}=settings;

  const [title,setTitle]=useState(familyName?familyName+'家　系図':'家　系図'),[credit,setCredit]=useState('');


  const trees=useMemo(()=>formalCandidates(plan,centerId,name,old,settings),[plan,centerId,name,old,settings]);
  const formal=format==='formal';
  const date=new Intl.DateTimeFormat(japanese?'ja-JP-u-ca-japanese':'ja-JP',{year:'numeric',month:'long',day:'numeric'}).format(new Date());
  const boardScale=([w,h])=>Math.min((w-16)*96/25.4/plan.width,((h-16)*96/25.4-110)/plan.height);
  const screenPt=d=>boardScale(d)*12;
  const photoFont=formal?undefined:screenPt;
  const recommended=recommendSheet(trees,{orientation,placement},photoFont);
  const activeSize=size==='auto'?(recommended?.size||'A0'):size;
  const fixed=['custom','BOOK'].includes(size);
  const dimensions=sheets[activeSize] || custom.map(v=>Math.max(148,Math.min(1600,Number(v)||148)));
  const layout=fitSheet(trees,dimensions,{orientation:fixed?'landscape':orientation,placement,split},photoFont);
  const {font,w,h}=layout;
  const dims=[w,h];
  const [legend,setLegend]=useState(true);
  const pages=layout.pages.map((page,index)=><PaperPage key={index} {...{layout,page,index,title,credit,date,brand,legend}}/>);
  const lifeVisible=trees.length>1;
  const infoPt=font*(formal?lifeScale:11/16);
  const describe=l=>(l.w<l.h?'縦':'横')+(formal && lifeVisible?(l.tree.placement==='side'?'・横添え':'・下置き'):'');
  const quality=font>=12?'ゆったり読める':font>=10?'読みやすい':font>=9?'標準':font>=8?'やや小さい':'小さい';
  const longHeader=formal && title.length*21+credit.length*10+178 > (dims[0]-22)*72/25.4;
  const invalid=size==='custom' && custom.some((v,i)=>Number(v)!==dims[i]);
  const issue=formal && layout.issues[0];

  return <>
    <div className="tp-panel">
      <h2>家系図の印刷</h2>
      <div className="tp-advice">{recommended?'一枚のおすすめ　'+recommended.size+'・'+describe(recommended.layout):'A0でも文字が小さくなります。表示項目を減らしてください。'}</div>
      <details className="tp-adjust"><summary>仕上がりを調整する</summary>
      {children}
      <div className="tp-options">
        <StyleSelect style={format} change={change} print/>
        <label>用紙<select value={size} onChange={e=>setSize(e.target.value)}>
          <option value="auto">おまかせ</option>
          {Object.keys(sheets).map(s=><option key={s} value={s}>{s==='BOOK'?'A5 見開き':s}</option>)}
          <option value="custom">サイズ指定</option>
        </select></label>
        {!fixed && <label>用紙の向き<select value={orientation} onChange={e=>change('orientation',e.target.value)}>
          <option value="auto">おまかせ</option><option value="portrait">縦</option><option value="landscape">横</option>
        </select></label>}
        {formal && <label>生没の配置<select value={placement} onChange={e=>change('placement',e.target.value)}>
          <option value="auto">おまかせ</option><option value="side">横添え</option><option value="below">下置き</option>
        </select></label>}
        {size==='custom'  && custom.map((v,i)=><label key={i}>{i?'高さ':'幅'}（mm）<input type="number" min="148" max="1600" value={v}
          onChange={e=>setCustom(custom.map((x,j)=>j===i?e.target.value:x))}/></label>)}
        {formal && <>
          <label>表題<input maxLength={16} value={title} onChange={e=>setTitle(e.target.value)}/></label>
          <label>作成者（任意）<input maxLength={18} value={credit} onChange={e=>setCredit(e.target.value)}/></label>
          <label>印刷方法<select value={split?'auto':'one'} onChange={e=>setSplit(e.target.value==='auto')}>
            <option value="auto">小さい場合は分割</option><option value="one">一枚に収める</option>
          </select></label>
        </>}
      </div>
      {formal && <div className="tp-checks">{[[japanese,setJapanese,'作成日を和暦に'],[legend,setLegend,'凡例'],[brand,setBrand,'サービス名']].map(([v,set,t])=>
        <label key={t}><input type="checkbox" checked={v} onChange={()=>set(!v)}/>{t}</label>)}</div>}
      <details className="tp-settings"><summary>印刷用の名前・年月日・年齢・婚姻関係</summary>
        <TreeSettings settings={settings} change={change}/>
      </details>
      {!formal && details}
      </details>
      {!formal && preview}
      <p className="tp-result">{size==='custom'?w+'×'+h+'mm':activeSize}・{describe(layout)}　{plan.nodes.length}人　{formal?pages.length:1}枚<br/>
        氏名 約{font.toFixed(1)}pt（{quality}）　{lifeVisible && '生没・年齢 約'+infoPt.toFixed(1)+'pt'}</p>
      {(font<9 || (lifeVisible && infoPt<6)) && <p role="alert">文字が小さくなります。大きな用紙か、表示項目の調整をおすすめします。</p>}
      {longHeader && <p role="alert">表題または作成者を短くしてください。</p>}
      {invalid && <p role="alert">148〜1600mmで指定してください。</p>}
      {issue && <p role="alert">{issue}</p>}
      {formal && !issue && <div className="tp-preview" aria-label="印刷プレビュー">{pages}</div>}
    </div>
    <button className="tp-submit" disabled={!!issue||invalid||longHeader} type="button" onClick={()=>window.print()}>PDFで保存・印刷</button>
    <button type="button" className="ft-edit-choice-close" onClick={onClose}>閉じる</button>
    {typeof document!=='undefined' && createPortal(<div className="tp-print" data-formal={formal && !issue && !invalid && !longHeader}>
      <style>{'@page{size:'+w+'mm '+h+'mm;margin:0}@media print{.ft-print-sheet{width:'+w+'mm!important;height:'+h+'mm!important}.ft-print-sheet .ft-print-board-wrap{--ft-paper-scale:'+boardScale(dims)+'!important}}'}</style>
      {formal && !issue && pages}
    </div>,document.body)}
  </>;
}
