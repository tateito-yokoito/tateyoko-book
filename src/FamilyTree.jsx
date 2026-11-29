import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, ChevronRight, Pencil, Plus, RotateCcw, Share2, Users } from 'lucide-react';
import FamilyAvatar from './FamilyAvatar.jsx';
import { FamilyRelationQuestion } from './FamilyRelationshipEditor.jsx';
import { nextMatchingRelationSuggestion, spouseEndReasonLabels, treeNeighbors } from './lib/familyTreeModel.js';
import { personLifeCaption } from './lib/personAge.js';
import { layoutWholeFamily, TREE_NODE_HEIGHT, TREE_STEM_JOIN } from './lib/familyTreeLayout.js';
import './family-tree.css';

export { treeNeighbors };

function roleName(item) {
  if (item.relation.relation_type === 'spouse') return '配偶者';
  return item.person.gender === 'female' ? '母' : item.person.gender === 'male' ? '父' : '親';
}

function RelationLine({path}) {
  return <g>{path.kind==='parent_child' && <path d={path.d} className="ft-crossing-gap"/>}
    <path data-edge={path.id} className={`ft-connection ft-connection-${path.kind}`}
      strokeDasharray={path.past?'5 5':undefined} d={path.d}/>{path.junction && <circle cx={path.junction.x} cy={path.junction.y} r="3" fill="#788875"/>}</g>;
}

function TreeConnections({ plan }) {
  return <svg className="ft-connections" viewBox={`0 0 ${plan.width} ${plan.height}`} aria-hidden="true">
    {plan.paths.map(path => <RelationLine key={path.id} path={path}/>)}
    {plan.paths.filter(path => path.endReason === 'widowed').map(path =>
      <text key={path.id} className="ft-spouse-end-label" data-edge-label={path.id} x={path.x} y={path.y-6}>
        {spouseEndReasonLabels.widowed}
      </text>)}
  </svg>;
}

function PersonLifeDates({ birth, death, id }) {
  if (!birth && !death) return null;
  return <span className="ft-life-dates" id={id}>
    {birth && <span>{birth}</span>}
    {death && <span>没 {death}</span>}
  </span>;
}

function PersonNode({ item, label, onCenter, onEditProfile, onOpenPage, center = false }) {
  const person = item.person || item;
  const caption = personLifeCaption(person);
  const ageOrStatus = caption.age || caption.status;
  const dateId = useId();
  const metaId = useId();
  const description = [caption.birth || caption.death ? dateId : '', ageOrStatus || label ? metaId : ''].filter(Boolean);
  return <div className={`ft-node ${center ? 'is-center' : ''}`} data-person-id={person.id}>
    <button type="button" className="ft-node-main" onClick={() => onCenter(person.id)}
      aria-label={`${person.display_name}さんを中心にする`} aria-describedby={description.join(' ') || undefined}>
      <strong className="ft-person-name">{person.display_name}</strong>
      <PersonLifeDates birth={caption.birth} death={caption.death} id={dateId}/>
      {(ageOrStatus || label) && <span className="ft-node-meta" id={metaId}>
        {ageOrStatus && <span>{ageOrStatus}</span>}
        {label && <small>{label}</small>}
      </span>}
      <span className="ft-avatar-ring"><FamilyAvatar person={person}/></span>
    </button>
    {center && onEditProfile && <button type="button" className="ft-profile-edit" onClick={() => onEditProfile(person.id)}
      aria-label={`${person.display_name}さんの編集先を選ぶ`} title="編集先を選ぶ"><Pencil/></button>}
    {center && <button type="button" className="ft-page-open" onClick={() => onOpenPage(person.id)}
      aria-label={`${person.display_name}さんの個人ページを開く`} title="個人ページを開く"><BookOpen/></button>}
  </div>;
}

export default function FamilyTree({ people, relations, selfId, centerId, onCenter, onAdd,
  onOpenPerson, onEditProfile, onHome, onScrollLeft, restoreScrollLeft, restoreScrollTop,
  previewTools = null, suggestions = [], promptPersonId = null, onAnswerSuggestion, busy = false }) {
  const [editTargetId, setEditTargetId] = useState(null);
  const [addOpen, setAddOpen] = useState(false);
  const [suggestionToConfirm, setSuggestionToConfirm] = useState(null);
  const suggestionShown = useRef(false);
  const [zoom, setZoom] = useState(1);
  const [viewMode, setViewMode] = useState(previewTools?.initialView === 'whole' ? 'whole' : 'focus');
  const [printDetails, setPrintDetails] = useState(false);
  const [printMenuOpen, setPrintMenuOpen] = useState(false);
  const pointers = useRef(new Map());
  const gesture = useRef(null);
  const pinchAnchor = useRef(null);
  const dragged = useRef(false);
  const graphRef = useRef(null);
  const firstLayout = useRef(true);
  const center = people.find(item => item.id === centerId) || null;
  const { parents, spouses, siblings, children } = treeNeighbors(centerId, people, relations);
  const whole = useMemo(() => layoutWholeFamily(people, relations), [people, relations]);
  const labels = new Map([[centerId,centerId===selfId?'自分':'中心の人物']]);
  for (const item of parents) labels.set(item.person.id,previewTools?.label(item.relation,centerId)||roleName(item));
  for (const item of spouses) labels.set(item.person.id,previewTools?.label(item.relation,centerId)
    || (item.relation.spouse_end_reason === 'divorced' ? '元配偶者' : '配偶者'));
  for (const item of siblings) labels.set(item.person.id,'兄弟姉妹');
  for (const item of children) labels.set(item.person.id,'子ども');
  const focus = useMemo(()=>{
    const visible=new Set([centerId,...Object.values(treeNeighbors(centerId,people,relations)).flat().map(i=>i.person.id)]);
    return layoutWholeFamily(people.filter(p=>visible.has(p.id)),relations.filter(r=>visible.has(r.person_a_id)&&visible.has(r.person_b_id)));
  },[centerId,people,relations]);
  const plan=viewMode==='whole'?whole:focus;
  const printArea = useRef(null);
  useLayoutEffect(() => {
    const area = printArea.current;
    if (!area) return;
    const fitPaper = () => {
      if (area.clientWidth && area.clientHeight) {
        const scale = Math.min(area.clientWidth / whole.width, area.clientHeight / whole.height);
        area.style.setProperty('--ft-paper-scale', String(scale));
      }
    };
    const observer = new ResizeObserver(fitPaper);
    observer.observe(area);
    window.addEventListener('beforeprint', fitPaper);
    return () => { observer.disconnect(); window.removeEventListener('beforeprint', fitPaper); };
  }, [whole,center,printDetails]);
  // A4 landscape with 8 mm margins; used before the print viewport is measured.
  const paperFallback = Math.min(1060 / (whole.width || 1), (printDetails ? 540 : 630) / (whole.height || 1));
  const familyName = people.find(item => item.id === selfId)?.family_name || center?.family_name || '';
  const selectPerson = id => {
    if (viewMode === 'whole') { setViewMode('focus'); setZoom(1); }
    onCenter(id);
  };
  useEffect(() => {
    if (suggestionShown.current) return;
    const pending = suggestions.filter(item => !item.status);
    const next = pending.find(item => promptPersonId
      && [item.person_a_id,item.person_b_id,item.child_id,item.anchor_parent_id]
        .includes(promptPersonId)) || pending[0];
    if (next) { suggestionShown.current = true; setSuggestionToConfirm(next); }
  }, [promptPersonId,suggestions]);
  useLayoutEffect(() => {
    const graph=graphRef.current;
    if (!graph) return;
    const anchor = pinchAnchor.current;
    pinchAnchor.current = null;
    if (anchor) {
      const bounds = graph.getBoundingClientRect();
      const board = graph.firstElementChild.getBoundingClientRect();
      graph.scrollBy(board.left - bounds.left + anchor.boardX * zoom - anchor.x,
        board.top - bounds.top + anchor.boardY * zoom - anchor.y);
      return;
    }
    if (viewMode === 'whole') return;
    const node=plan.nodes.find(n=>n.person.id===centerId);
    if(firstLayout.current && restoreScrollLeft!=null){
      graph.scrollLeft=restoreScrollLeft; graph.scrollTop=restoreScrollTop||0;
    } else if(node){
      graph.scrollLeft=(node.x+56)*zoom-graph.clientWidth/2;
      const centeredTop = (node.y + 53) * zoom - graph.clientHeight / 2;
      // On first open, keep upper generations in sight when the selected
      // person still fits. Later zooms and person changes keep centering.
      const captionHeight = TREE_NODE_HEIGHT + (node.person.death_year ? 14 : 0);
      const firstViewTop = (node.y + captionHeight) * zoom + 8 - graph.clientHeight;
      graph.scrollTop = Math.max(0, firstLayout.current ? Math.min(centeredTop, firstViewTop) : centeredTop);
    }
    firstLayout.current=false;
  },[centerId,plan,zoom,viewMode]);
  useLayoutEffect(() => {
    if (viewMode !== 'whole' || !graphRef.current || !whole.width) return undefined;
    const fit = () => {
      const graph = graphRef.current;
      const scale = Math.max(.88,Math.min(1.18,(graph.clientWidth-8)/whole.width,
        (graph.clientHeight-8)/whole.height));
      setZoom(scale);
      // Wait until the board has its new dimensions before centering it.
      frame=requestAnimationFrame(()=>{
        const selected=whole.nodes.find(n=>n.person.id===centerId);
        graph.scrollTo(Math.max(0,(selected ? selected.x+56 : whole.width/2)*scale-graph.clientWidth/2),0);
      });
    };
    let frame;
    fit();
    window.addEventListener('resize', fit);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', fit); };
  }, [viewMode, whole, centerId]);
  const pinchPosition = graph => {
    const [a, b] = [...pointers.current.values()];
    const bounds = graph.getBoundingClientRect();
    const board = graph.firstElementChild.getBoundingClientRect();
    const x = (a.x + b.x) / 2;
    const y = (a.y + b.y) / 2;
    return { distance: Math.hypot(a.x - b.x, a.y - b.y),
      x: x - bounds.left, y: y - bounds.top,
      boardX: (x - board.left) / zoom, boardY: (y - board.top) / zoom };
  };
  const startPan = (point, graph) => ({
    ...point, left: graph.scrollLeft, top: graph.scrollTop,
  });
  const capturePointer = (graph, id) => {
    try { graph.setPointerCapture(id); } catch { /* The pointer already ended. */ }
  };
  const onPointerDown = event => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (pointers.current.size >= 2) return;
    const graph = event.currentTarget;
    if (pointers.current.size === 0) dragged.current = false;
    const point = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, point);
    if (pointers.current.size === 1) gesture.current = startPan(point, graph);
    else {
      dragged.current = true;
      gesture.current = { ...pinchPosition(graph), zoom };
      for (const id of pointers.current.keys()) capturePointer(graph, id);
    }
  };
  const onPointerMove = event => {
    const start = gesture.current;
    if (!start || !pointers.current.has(event.pointerId)) return;
    const graph = event.currentTarget;
    const point = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, point);
    if (pointers.current.size === 2 && start.distance) {
      const position = pinchPosition(graph);
      const fit = viewMode === 'whole' ? .12 : Math.min(.55,
        (graph.clientWidth || 320) / (plan.width || 320));
      const nextZoom = Math.max(fit, Math.min(2.2, start.zoom * position.distance / start.distance));
      if (nextZoom === zoom) return;
      pinchAnchor.current = { boardX: start.boardX, boardY: start.boardY, x: position.x, y: position.y };
      setZoom(nextZoom);
    } else if (pointers.current.size === 1) {
      const dx = point.x - start.x;
      const dy = point.y - start.y;
      if (Math.hypot(dx, dy) > 6 && !dragged.current) {
        dragged.current = true;
        capturePointer(graph, event.pointerId);
      }
      if (dragged.current) graph.scrollTo(start.left - dx, start.top - dy);
    }
  };
  const onPointerUp = event => {
    if (!pointers.current.delete(event.pointerId)) return;
    const [remaining] = pointers.current.values();
    gesture.current = remaining ? startPan(remaining, event.currentTarget) : null;
  };
  return <main className="ft-page">
    <header className="ft-header">
      <button type="button" onClick={onHome} aria-label="家族ホームへ戻る"><ArrowLeft aria-hidden="true"/></button>
      <div className="ft-heading">
        <h1>家系図</h1>
        {center && viewMode === 'focus' && <p className="ft-center-name" aria-live="polite">{center.display_name}</p>}
      </div>
      {center && <button type="button" className="ft-share" onClick={() => setPrintMenuOpen(true)}
        aria-label={previewTools ? 'PDF・印刷' : '共有・印刷'} aria-haspopup="dialog">
        <Share2 aria-hidden="true"/><span>{previewTools ? 'PDF・印刷' : '共有・印刷'}</span>
      </button>}
    </header>
    {!center ? <section className="ft-empty"><Users/><h2>家族を一人ずつ、ここから</h2>
      <p>最初に自分を登録すると、家族のつながりを広げられます。</p>
      {onAdd && <button type="button" className="ft-primary" onClick={() => onAdd(null, 'self')}>自分を登録する</button>}
    </section> : <>
      <div className="ft-toolbar">
        <div className="ft-view-controls" role="group" aria-label="表示する人物">
          <button type="button" aria-pressed={viewMode === 'focus'} onClick={() => { setViewMode('focus'); setZoom(1); }}>選んだ人中心</button>
          <button type="button" aria-pressed={viewMode === 'whole'} onClick={() => setViewMode('whole')}>家族全員</button>
        </div>
        {viewMode === 'focus' && onAdd && <button type="button" className="ft-add-family" aria-haspopup="dialog" aria-expanded={addOpen}
          onClick={() => previewTools ? onAdd(centerId,null) : setAddOpen(true)}>
          <Plus aria-hidden="true"/><span>家族を追加</span>
        </button>}
      </div>
      <section ref={graphRef} tabIndex={0} style={{'--ft-fit-height':(plan.height*1.18+8)+'px'}} className={`ft-graph ft-graph-${viewMode}`} aria-label={`${center.display_name}さんの家系図`}
        onScroll={event => onScrollLeft?.(event.currentTarget.scrollLeft, event.currentTarget.scrollTop)}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove}
        onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
        onLostPointerCapture={event => { if (event.target === event.currentTarget) onPointerUp(event); }}
        onPointerLeave={event => { if (!event.currentTarget.hasPointerCapture(event.pointerId)) onPointerUp(event); }}
        onClickCapture={event => { if (event.detail && dragged.current) { event.preventDefault(); event.stopPropagation(); dragged.current = false; } }}>
        <div className="ft-board-scale" style={{width:plan.width*zoom,height:plan.height*zoom}}>
          <div className="ft-full-board" style={{'--ft-stem-join':TREE_STEM_JOIN+'px',width:plan.width,height:plan.height,transform:`scale(${zoom})`}}>
            <TreeConnections plan={plan}/>
            {plan.nodes.map(node=><div className="ft-full-node" data-direct-parent={node.directParentStem || undefined} key={node.person.id} style={{left:node.x,top:node.y}}>
              <PersonNode item={node.person} center={viewMode==='focus' && node.person.id===centerId}
                label={viewMode==='focus'?labels.get(node.person.id):node.person.id===selfId?'自分':''}
                onCenter={selectPerson} onEditProfile={onEditProfile ? setEditTargetId : null} onOpenPage={onOpenPerson}/>
            </div>)}
          </div>
        </div>
      </section>
      <div className="ft-scale-controls">
        {selfId && center.id !== selfId && viewMode === 'focus'
          ? <button type="button" className="ft-reset-center" onClick={() => onCenter(selfId)}>
            <RotateCcw aria-hidden="true"/>自分を中心に戻る
          </button>
          : <p className="ft-gesture-hint">二本指で拡大</p>}
        <div role="group" aria-label="表示倍率">
          <button type="button" aria-label="縮小" onClick={() => setZoom(z => Math.max(.12,z/1.2))}>−</button>
          <button type="button" aria-label="拡大" onClick={() => setZoom(z => Math.min(2.2,z*1.2))}>＋</button>
          {viewMode === 'whole' && <button type="button" onClick={() => {
            const graph=graphRef.current;
            if (!graph) return;
            setZoom(Math.min(1.18,(graph.clientWidth-8)/whole.width,(graph.clientHeight-8)/whole.height));
            graph.scrollTo(0,0);
          }}>画面に合わせる</button>}
        </div>
      </div>
      {viewMode==='focus' && previewTools && parents.length<2 && <button className="tree-parent-slot ft-parent-action" onClick={()=>onAdd(centerId,'parent')} aria-label={center.display_name+'さんの親を追加'}>＋ {center.display_name}さんの親を追加</button>}
      {!selfId && <p className="ft-hint">自分が未登録です。通常の人物登録から「自分」を登録できます。</p>}
    </>}
    {center && <section className="ft-print-sheet" aria-label="印刷用の家系図">
      <header><h1>{familyName ? `${familyName}家の家系図` : '家族の家系図'}</h1>
        <time>{new Intl.DateTimeFormat('ja-JP', { year:'numeric', month:'long', day:'numeric' }).format(new Date())}</time></header>
      <div className="ft-print-board-wrap" ref={printArea} style={{'--ft-paper-default':paperFallback}}>
        <div className="ft-full-board" style={{'--ft-stem-join':TREE_STEM_JOIN+'px', width:whole.width, height:whole.height, transform:'translate(-50%, -50%) scale(var(--ft-paper-scale,var(--ft-paper-default)))' }}>
          <TreeConnections plan={whole}/>
          {whole.nodes.map(node => {
            const { birth, death, age, status } = personLifeCaption(node.person);
            return <div className="ft-print-person" data-direct-parent={node.directParentStem || undefined} key={node.person.id}
              style={{ left:node.x, top:node.y }}>
              <strong>{node.person.display_name}</strong>
              <PersonLifeDates birth={birth} death={death}/>
              {(age || status) && <span className="ft-node-meta">{age || status}</span>}
              <span className="ft-print-avatar"><FamilyAvatar person={node.person}/></span>
            </div>;
          })}
        </div>
      </div>
      {previewTools && printDetails && <p>{previewTools.details.join(' ／ ')}</p>}
      <footer>たて糸♾️よこ糸 家族アプリ</footer>
    </section>}
    {printMenuOpen && <div className="ft-suggestion-backdrop" role="presentation">
      <div className="ft-edit-choice" role="dialog" aria-modal="true" aria-label="共有・印刷">
        <h2>家系図を持ち出す</h2>
        <p>登録済みの家族をA4横向きにまとめます。</p>
        {previewTools && <label><input type="checkbox" checked={printDetails} onChange={e => setPrintDetails(e.target.checked)}/> 関係の詳細を印刷する</label>}
        <button type="button" onClick={() => { setPrintMenuOpen(false); window.print(); }}>
          家系図をPDFで保存・印刷<ChevronRight/>
        </button>
        <p>印刷画面からPDFとして保存できます。</p>
        <button type="button" className="ft-edit-choice-close" onClick={() => setPrintMenuOpen(false)}>閉じる</button>
      </div>
    </div>}
    {addOpen && <div className="ft-suggestion-backdrop" role="presentation"
      onClick={event => { if (event.target === event.currentTarget) setAddOpen(false); }}>
      <div className="ft-add-choice" role="dialog" aria-modal="true" aria-labelledby="ft-add-choice-title"
        onKeyDown={event => { if (event.key === 'Escape') setAddOpen(false); }}>
        <h2 id="ft-add-choice-title">{center.display_name}さんの家族を追加しますか？</h2>
        <div className="ft-add-choice-options">
          {[['father','父'],['mother','母'],['spouse','配偶者'],['child','子ども'],['sibling','兄弟姉妹']].map(([role,label]) =>
            <button type="button" key={role} onClick={() => { setAddOpen(false); onAdd(centerId,role); }}>
              {label}<ChevronRight aria-hidden="true"/></button>)}
        </div>
        <button type="button" className="ft-add-choice-close" onClick={() => setAddOpen(false)}>閉じる</button>
      </div>
    </div>}
    {editTargetId && <div className="ft-suggestion-backdrop" role="presentation">
      <div className="ft-edit-choice" role="dialog" aria-modal="true" aria-label="編集する内容を選ぶ">
        <h2>編集する内容を選ぶ</h2>
        <button type="button" onClick={() => { const id=editTargetId; setEditTargetId(null); onEditProfile(id,'profile'); }}>
          プロフィール<ChevronRight/></button>
        <button type="button" onClick={() => { const id=editTargetId; setEditTargetId(null); onEditProfile(id,'relations'); }}>
          家族関係<ChevronRight/></button>
        <button type="button" className="ft-edit-choice-close" onClick={() => setEditTargetId(null)}>閉じる</button>
      </div>
    </div>}
    {suggestionToConfirm && <div className="ft-suggestion-backdrop" role="presentation">
      <div className="ft-suggestion-sheet" role="dialog" aria-modal="true" aria-label="家族関係の確認">
        <FamilyRelationQuestion item={suggestionToConfirm} busy={busy} onAnswer={async (item,answer) => {
          if (await onAnswerSuggestion(item,answer))
            setSuggestionToConfirm(nextMatchingRelationSuggestion(suggestions,item,answer));
        }}/>
      </div>
    </div>}
  </main>;
}
