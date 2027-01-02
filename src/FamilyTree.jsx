import {flushSync} from 'react-dom';
import {unionMark} from './lib/treeUnion.js';
import {useTreePreferences} from './useTreePreferences.js';
import { formalTree, photoPrintGap, treeLegend } from './lib/treePaper.js';
import TreePaper, { FormalBoard, LegendSample } from './TreePaper.jsx';
import { treeNameLabels } from './lib/treeNameLabels.js';
import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, Check, ChevronDown, ChevronRight, Pencil, Plus, RotateCcw, Share2, Users } from 'lucide-react';
import FamilyAvatar from './FamilyAvatar.jsx';
import FamilyTreeMenu from './FamilyTreeMenu.jsx';
import { FamilyRelationQuestion } from './FamilyRelationshipEditor.jsx';
import { familyTreeScope, familyTreeViews, nextMatchingRelationSuggestion, familyRelationPrompt, parentageLabel, treeNeighbors } from './lib/familyTreeModel.js';
import { personLifeCaption, personTreeLifeCaption } from './lib/personAge.js';
import { familyGenerationLevels, ancestorBranchOrder, layoutWholeFamily, layoutTreeOverview, centerTreeOverview, TREE_NODE_WIDTH, TREE_STEM_JOIN } from './lib/familyTreeLayout.js';
import { createFamilyTreeBranches } from './lib/familyTreeBranches.js';
import { familyTreeBranchMarks } from './lib/familyTreeBranchMarks.js';
import './family-tree.css';

export { treeNeighbors };

const emptyBranches = {};

function fitTreeZoom(graph, plan, maximum = 1.18) {
  if (!plan.width || !plan.height) return null;
  const style = getComputedStyle(graph);
  const width = graph.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 4;
  const height = graph.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) - 4;
  return width > 0 && height > 0 ? Math.min(maximum,width / plan.width,height / plan.height) : null;
}

function centerBoard(graph,board,plan,centerId,zoom) {
  if (plan.vertical) {
    const n = plan.vertical.nodes.find(item=>item.id===centerId);
    if (!n) return;
    const bounds=graph.getBoundingClientRect(), content=board.getBoundingClientRect();
    graph.scrollBy(content.left-bounds.left+n.x*plan.unit*zoom-graph.clientWidth/2,
      content.top-bounds.top+n.y*plan.unit*zoom-graph.clientHeight*.48);
    return;
  }
  const node = plan.nodes.find(item => item.person.id === centerId);
  if (!node) return;
  const bounds = graph.getBoundingClientRect(), content = board.getBoundingClientRect();
  graph.scrollBy(content.left-bounds.left+(node.x+TREE_NODE_WIDTH/2)*zoom-graph.clientWidth/2,
    content.top-bounds.top+(node.y+(plan.metrics?.classic ? plan.metrics.middle : 70))*zoom-graph.clientHeight*.48);
}

function showFittedBoard(graph,board) {
  const bounds = graph.getBoundingClientRect(), content = board.getBoundingClientRect();
  graph.scrollBy(content.left - bounds.left + (content.width-graph.clientWidth)/2,
    content.top - bounds.top + (content.height-graph.clientHeight)/2);
}

function roleName(item) {
  const parentage = parentageLabel(item.relation,'parent',item.person);
  if (parentage) return parentage;
  if (['実父','実母','養父','養母','継父','継母','実親','養親','継親'].includes(item.relation.kind)) return item.relation.kind;
  return item.person.gender === 'female' ? '母' : item.person.gender === 'male' ? '父' : '親';
}

// Offset both sides of a single adoption around the same two corners.
// A translated copy alone would collapse both horizontal strokes into one.
function adoptionStroke(d,dx) {
  const parts=d.split(' ');
  if(parts[3]!=='V'||parts[5]!=='H')return null;
  const sign=Math.sign(Number(parts.at(-3))-Number(parts[1]));
  const dy=-sign*dx;
  parts[1]=Number(parts[1])+dx;
  parts[4]=Number(parts[4])+dy;
  for(let i=5;i<parts.length-2;){
    if(parts[i]==='A'){
      parts[i+7]=Number(parts[i+7])+dy;
      i+=8;
    }else if(parts[i]==='H'){
      if(i===parts.length-4)parts[i+1]=Number(parts[i+1])+dx;
      i+=2;
    }else return null;
  }
  return parts.join(' ');
}

function ParentageStroke({d, className, kind, ...props}) {
  if (kind==='adoptive') return <g {...props} data-adoptive-rails="">
    {[-2.25,2.25].map(dx=><path key={dx} d={adoptionStroke(d,dx)||d} transform={adoptionStroke(d,dx)?undefined:`translate(${dx} 0)`}
      className={className} style={{strokeLinecap:'butt'}}/>)}
  </g>;
  return <path {...props} d={d} className={className + (kind === 'unconfirmed' ? ' ft-parentage-unconfirmed' : '')}/>;
}

function RelationLine({path, improved, mark}) {
  if (improved && mark) {
    const double=mark.kind!=='partnership';
    return <g data-edge={path.id} data-union={mark.kind}>
      {(double?[-2,2]:[0]).map((dy,i)=><path key={dy}
        d={double && path.rails ? path.rails[i] : path.d} transform={double && !path.rails ? 'translate(0 '+dy+')' : undefined}
        className="ft-connection ft-connection-spouse" style={{strokeWidth:double?1.6:2,strokeLinecap:'butt'}}/>)}
    </g>;
  }
  const trimmed = improved && path.spouseD;
  return <g>
    {<ParentageStroke data-edge={path.id} className={`ft-connection ft-connection-${path.kind}`}
      kind={path.parentage} strokeDasharray={path.past?'5 5':undefined} d={trimmed || path.d}
      style={trimmed ? { strokeLinecap:'butt' } : undefined}/>}
    {path.junction && !trimmed && <circle cx={path.junction.x} cy={path.junction.y} r="3" fill="#788875"/>}</g>;
}

const TreeConnections = React.memo(function TreeConnections({ plan, improved, showUnion=true }) {
  const pairs=plan.paths.filter(path=>path.kind==='spouse');
  const marks=new Map(pairs.map(path=>[path.id,unionMark(path.union || {spouse_end_reason:path.endReason},path.leftId,showUnion)]));
  const parentPaths = plan.paths.filter(path => path.kind === 'parent_child');
  return <svg className="ft-connections" viewBox={`0 0 ${plan.width} ${plan.height}`} aria-hidden="true">
    {pairs.map(path => <RelationLine key={path.id} mark={marks.get(path.id)} path={path} improved={improved}/>)}
    {parentPaths.map(path => <path key={path.id} d={improved && path.spouseD || path.d} className="ft-crossing-gap"/>)}
    {parentPaths.map(path => <RelationLine key={path.id} path={path} improved={improved}/>)}
    {parentPaths.map(path => {
      if (!path.bridges?.length) return null;
      // One SVG path per rail instead of a separate DOM subtree per crossing.
      const d=path.bridges.map(bridge=>bridge.d).join(' ');
      const gap=path.bridges.map(bridge=>bridge.gap).join(' ');
      return <g key={path.id} data-bridge-edge={path.id}>
        <path d={gap} className="ft-crossing-gap ft-bridge-clearance" style={path.parentage==='adoptive'?{strokeWidth:8}:undefined}/>
        {(path.parentage==='adoptive'?[-2.25,2.25]:[0]).map(dy=><path key={dy} d={d} transform={`translate(0 ${dy})`} className="ft-connection"/>)}
      </g>;
    })}
    {pairs.map(path=>{
      const mark=marks.get(path.id);
      return <g key={path.id} transform={'translate('+path.x+' '+path.y+')'}>
        {mark.slash && <path d="M -6 6 L 1 -6" stroke="#735217" strokeWidth="2.2" fill="none"/>}
        {mark.label && <text className="ft-spouse-end-label" data-edge-label={path.id} y="-9"
          style={{fontSize:mark.label.length>5?9:11}}>{mark.label}</text>}
      </g>;
    })}
  </svg>;
});

function PersonLifeDates({ birth, death, id }) {
  if (!birth && !death) return null;
  return <span className="ft-life-dates" id={id}>
    {birth && <span>{birth}</span>}
    {death && <span>没 {death}</span>}
  </span>;
}

function TreePortrait({ person, className }) {
  return <span className={className}><FamilyAvatar person={person}/></span>;
}

function treeCaption(label,person) {
  const old = person.maiden_name?.trim();
  const suffix = old && '（'+old+'）';
  if (!suffix || !label?.endsWith(suffix)) return label;
  return <>{label.slice(0,-suffix.length)}<span className="ft-former-name">{suffix}</span></>;
}

function PersonNode({ treeName, item, label, onPersonMenu, onEditProfile, onOpenPage, center = false, display }) {
  const person = item.person || item;
  const caption = display ? personTreeLifeCaption(person,display) : personLifeCaption(person);
  const ageOrStatus = caption.age || caption.status;
  const dateId = useId();
  const metaId = useId();
  const description = [caption.birth || caption.death ? dateId : '', ageOrStatus || label ? metaId : ''].filter(Boolean);
  return <div className={`ft-node ${center ? 'is-center' : ''}`} data-person-id={person.id}>
    <button type="button" className="ft-node-main" onClick={onPersonMenu ? () => onPersonMenu(person.id) : undefined}
      aria-haspopup={onPersonMenu ? 'dialog' : undefined} aria-current={center || undefined}
      aria-label={`${person.display_name}さん${onPersonMenu ? 'の人物メニュー' : ''}`}
      aria-describedby={description.join(' ') || undefined}>
      <strong className="ft-person-name" title={person.display_name}>{treeCaption(treeName,person)}</strong>
      <PersonLifeDates birth={caption.birth} death={caption.death} id={dateId}/>
      {(ageOrStatus || label) && <span className="ft-node-meta" id={metaId}>
        {ageOrStatus && <span>{ageOrStatus}</span>}
        {label && <small>{label}</small>}
      </span>}
      {!display?.classic && <TreePortrait person={person} className="ft-avatar-ring"/>}
    </button>
    {center && !display?.classic && onEditProfile && !person.profile_read_only && <button type="button" className="ft-profile-edit" onClick={() => onEditProfile(person.id)}
      aria-label={`${person.display_name}さんの編集先を選ぶ`} title="編集先を選ぶ"><Pencil/></button>}
    {center && !display?.classic && <button type="button" className="ft-page-open" onClick={() => onOpenPage(person.id)}
      aria-label={`${person.display_name}さんの個人ページを開く`} title="個人ページを開く"><BookOpen/></button>}
  </div>;
}

export default function FamilyTree({ people, relations, selfId, centerId, onCenter, onAdd,
  onOpenPerson, onEditProfile, canEditRelations = true, onHome, onScrollLeft, restoreScrollLeft, restoreScrollTop,
  initialView, initialZoom, initialBranches, initialGutters, onViewChange, onDisplaySettingChange,
  previewTools = null, comparison = null, suggestions = [], promptPersonId = null, onAnswerSuggestion, busy = false }) {
  const [editTargetId, setEditTargetId] = useState(null);
  const [personMenuId, setPersonMenuId] = useState(null);
  const [addOpen, setAddOpen] = useState(false);
  const [suggestionToConfirm, setSuggestionToConfirm] = useState(null);
  const suggestionShown = useRef(false);
  const improved = comparison?.variant === 'improved';
  const style = improved ? comparison?.style : undefined;
  const spacing = improved ? comparison?.spacing : undefined;
  const classic = style === 'classic';
  const canAddFamily = !classic && Boolean(onAdd);
  const [paper,changePaper]=useTreePreferences(comparison?.storageKey && comparison.storageKey+':print','formal');
  const life=useMemo(()=>improved ? {era:comparison.era,birth:comparison.birth,death:comparison.death,showAge:comparison.showAge,showUnion:comparison.showUnion} : undefined,
    [improved,comparison?.era,comparison?.birth,comparison?.death,comparison?.showAge,comparison?.showUnion]);
  const modeBranches = useRef(initialBranches || {});
  const [zoom, setZoom] = useState(initialZoom || 1);
  const [viewMode, setViewMode] = useState(initialView || previewTools?.initialView || 'focus');
  const [currentBranches,setCurrentBranches] = useState(initialBranches || {});
  const branchChanges = improved ? currentBranches[viewMode] || emptyBranches : currentBranches;
  const setBranchChanges = next => {
    const branches = improved ? { ...modeBranches.current, [viewMode]:next } : next;
    if (improved) modeBranches.current = branches;
    setCurrentBranches(branches);
  };
  const [gutters,setGutters] = useState(null);
  const viewPicker = useRef(null);
  const fitRequested = useRef(false);
  const resetRequested = useRef(false);
  const [resetSequence,setResetSequence] = useState(0);
  const centerRequested = useRef(false);
  const [printDetails, setPrintDetails] = useState(false);
  const [printMenuOpen, setPrintMenuOpen] = useState(false);
  const [printScope,setPrintScope] = useState('whole');
  const pointers = useRef(new Map());
  const gesture = useRef(null);
  const pinchAnchor = useRef(null);
  const branchAnchor = useRef(null);
  const dragged = useRef(false);
  const graphRef = useRef(null);
  const boardRef = useRef(null);
  const zoomRef = useRef(zoom);
  const trackpadGesture = useRef(null);
  zoomRef.current = zoom;
  const lastPlan = useRef(null);
  const lastGutters = useRef(null);
  const center = people.find(item => item.id === centerId) || null;
  const hasCenter = Boolean(center);
  useEffect(() => {
    const graph = graphRef.current;
    if (!graph) return;
    const anchorAt = (clientX,clientY) => {
      const bounds = graph.getBoundingClientRect();
      const board = boardRef.current?.getBoundingClientRect();
      if (!board) return null;
      const x = clientX - bounds.left, y = clientY - bounds.top;
      return { x,y,boardX:(clientX-board.left)/zoomRef.current,
        boardY:(clientY-board.top)/zoomRef.current };
    };
    const updateZoom = (next,anchor) => {
      const bounded = Math.max(.12,Math.min(2.2,next));
      if (!anchor || bounded === zoomRef.current) return;
      pinchAnchor.current = anchor;
      zoomRef.current = bounded;
      setZoom(bounded);
    };
    const onWheel = event => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      updateZoom(zoomRef.current*Math.exp(-event.deltaY*.008),anchorAt(event.clientX,event.clientY));
    };
    const onGestureStart = event => {
      event.preventDefault();
      trackpadGesture.current = { zoom:zoomRef.current,anchor:anchorAt(event.clientX,event.clientY) };
    };
    const onGestureChange = event => {
      if (!trackpadGesture.current) return;
      event.preventDefault();
      updateZoom(trackpadGesture.current.zoom*event.scale,trackpadGesture.current.anchor);
    };
    const onGestureEnd = () => { trackpadGesture.current = null; };
    graph.addEventListener('wheel',onWheel,{ passive:false });
    graph.addEventListener('gesturestart',onGestureStart,{ passive:false });
    graph.addEventListener('gesturechange',onGestureChange,{ passive:false });
    graph.addEventListener('gestureend',onGestureEnd);
    return () => {
      graph.removeEventListener('wheel',onWheel);
      graph.removeEventListener('gesturestart',onGestureStart);
      graph.removeEventListener('gesturechange',onGestureChange);
      graph.removeEventListener('gestureend',onGestureEnd);
    };
  }, [hasCenter]);
  const menuPerson = people.find(item => item.id === personMenuId);
  const view = familyTreeViews.find(item => item.id === viewMode);
  const { parents, spouses, siblings, children, partnerParents } = treeNeighbors(centerId, people, relations);
  const branchOrder = useMemo(() => improved ? ancestorBranchOrder(people,relations,centerId) : null,
    [people,relations,centerId,improved]);
  // Native printing needs the entire board synchronously, but focus mode
  // only needs generation numbers, not a second invisible chart.
  const [printing,setPrinting]=useState(false);
  useLayoutEffect(()=>{
    const before=()=>flushSync(()=>setPrinting(true));
    const after=()=>setPrinting(false);
    window.addEventListener('beforeprint',before);
    window.addEventListener('afterprint',after);
    return ()=>{window.removeEventListener('beforeprint',before);window.removeEventListener('afterprint',after);};
  },[]);
  const needWhole=!improved || viewMode==='whole' || (printing && !printMenuOpen && printScope==='whole');
  const overview = useMemo(() => improved && needWhole
    ? layoutTreeOverview(people,relations,{ selfId,style,spacing,life }) : null,
    [improved,needWhole,people,relations,selfId,style,spacing,life]);
  const whole = useMemo(() => !needWhole ? null : overview ? centerTreeOverview(overview,centerId)
    : layoutWholeFamily(people,relations,{ centerId,branchOrder }),
    [needWhole,overview,people,relations,centerId,branchOrder]);
  const generations = useMemo(() => whole ? new Map(whole.nodes.map(node => [node.person.id,node.generation]))
    : familyGenerationLevels(people,relations,selfId,centerId),[whole,people,relations,selfId,centerId]);
  const branchModel = useMemo(() => createFamilyTreeBranches(people,relations),[people,relations]);
  const base = useMemo(() => familyTreeScope(viewMode,centerId,people,relations),[viewMode,centerId,people,relations]);
  const visible = useMemo(() => branchModel.resolve(viewMode,centerId,branchChanges,base),[branchModel,viewMode,centerId,branchChanges,base]);
  const labels = new Map([[centerId,centerId===selfId?'自分':'中心の人物']]);
  for (const item of parents) labels.set(item.person.id,previewTools?.label?.(item.relation,centerId)||roleName(item));
  for (const item of spouses) labels.set(item.person.id,previewTools?.label?.(item.relation,centerId)
    || (item.relation.spouse_end_reason === 'divorced' ? '元配偶者'
      : (['配偶者','パートナー','元配偶者','元パートナー'].includes(item.relation.kind) ? item.relation.kind : '配偶者')));
  for (const item of siblings) labels.set(item.person.id,'兄弟姉妹');
  for (const item of children) labels.set(item.person.id,parentageLabel(item.relation,'child',item.person)||'子ども');
  for (const item of partnerParents) labels.set(item.person.id,`配偶者の${roleName(item)}`);
  const screenPlan = useMemo(() => {
    if (visible.size === people.length && (!improved || viewMode === 'whole')) return whole;
    const scope = branchModel.scope(visible);
    return layoutWholeFamily(scope.people,scope.relations,{ generations, centerId:improved ? centerId : undefined,
      branchOrder, layoutMode:improved ? viewMode : undefined, style, spacing, life, allRelations:relations });
  },[visible,people.length,whole,branchModel,generations,improved,viewMode,branchOrder,centerId,style,spacing,life,relations]);
  const nameMode = improved ? comparison.nameMode ?? 'auto' : 'full';
  const showMaiden = improved && comparison.showMaiden !== false;
  const vertical = useMemo(()=>style==='formal' && screenPlan.nodes.length
    ? formalTree(screenPlan,centerId,nameMode,showMaiden,life,'side') : null,[style,screenPlan,centerId,nameMode,showMaiden,life]);
  const plan = useMemo(()=>{
    if (!vertical || vertical.issues.length) return screenPlan;
    const unit=26;
    return {...screenPlan,vertical,unit,width:vertical.width*unit,height:vertical.height*unit};
  },[screenPlan,vertical]);
  const branchControls = useMemo(() => branchModel.controls(viewMode,centerId,branchChanges,visible,base),
    [branchModel,viewMode,centerId,branchChanges,visible,base]);
  const branches = useMemo(() => plan.vertical ? [] : familyTreeBranchMarks(plan,branchControls,centerId),
    [plan,branchControls,centerId]);
  const boardHeight = branches.reduce((height,branch) => branch.captionClearance === undefined ? height
    : Math.max(height,branch.y+branch.captionClearance/2),plan.height);
  const printPlan = useMemo(()=>{
    if (!printMenuOpen) return printScope==='current' || !whole ? screenPlan : whole;
    const options={style:paper.style,life:paper,spacing,selfId};
    const build=printGap=>{
      const opts={...options,printGap};
      if (printScope==='whole' || (viewMode==='whole' && visible.size===people.length))
        return centerTreeOverview(layoutTreeOverview(people,relations,opts),centerId);
      const scope=branchModel.scope(visible);
      return layoutWholeFamily(scope.people,scope.relations,{...opts,generations,centerId,branchOrder,
        layoutMode:viewMode,allRelations:relations});
    };
    const base=build(0);
    const gap=paper.style==='photo'?photoPrintGap(base,paper):0;
    if (!gap) return base;
    const trial=build(gap);
    const crossings=p=>p.paths.reduce((sum,line)=>sum+(line.bridges?.length||0),0);
    return crossings(trial)<=crossings(base) && trial.shortBends<=base.shortBends ? trial : base;
  },[printMenuOpen,printScope,screenPlan,whole,spacing,selfId,viewMode,visible,people,relations,centerId,
    branchModel,generations,branchOrder,paper.orientation,paper.paperSize,paper.custom,paper.style,paper.birth,paper.death,paper.era,paper.showAge,paper.showUnion]);
  const printDisplay=printMenuOpen?paper:comparison;
  const printClassic=printDisplay?.style==='classic';
  const names = useMemo(() => treeNameLabels(plan,centerId,nameMode,showMaiden),[plan,centerId,nameMode,showMaiden]);
  const printNames = treeNameLabels(printPlan,centerId,printDisplay?.nameMode ?? nameMode,printDisplay?.showMaiden ?? showMaiden);
  const printArea = useRef(null);
  useLayoutEffect(() => {
    const area = printArea.current;
    if (!area) return;
    const fitPaper = () => {
      if (area.clientWidth && area.clientHeight) {
        const scale = Math.min(area.clientWidth / printPlan.width, area.clientHeight / printPlan.height);
        area.style.setProperty('--ft-paper-scale', String(scale));
      }
    };
    fitPaper();
    const observer = new ResizeObserver(fitPaper);
    observer.observe(area);
    window.addEventListener('beforeprint', fitPaper);
    return () => { observer.disconnect(); window.removeEventListener('beforeprint', fitPaper); };
  }, [printPlan,center,printDetails,printing,printMenuOpen]);
  // A4 landscape with 8 mm margins; used before the print viewport is measured.
  const paperFallback = Math.min(1060 / (printPlan.width || 1), (printDetails ? 540 : 630) / (printPlan.height || 1));
  const familyName = people.find(item => item.id === selfId)?.family_name || center?.family_name || '';
  const selectPerson = id => {
    setPersonMenuId(null);
    if (id === centerId) return;
    centerRequested.current = true;
    if (improved) {
      modeBranches.current = {};
      setCurrentBranches({});
    } else setBranchChanges({});
    onCenter(id);
  };
  const resetView = mode => {
    resetRequested.current = true;
    setBranchChanges({});
    setZoom(1);
    setViewMode(mode);
    if (improved) setResetSequence(sequence => sequence+1);
  };
  const selectView = mode => {
    viewPicker.current.open = false;
    viewPicker.current.querySelector('summary').focus();
    if (mode === viewMode) return;
    if (improved) {
      resetRequested.current = true;
      setZoom(1);
      setViewMode(mode);
    } else resetView(mode);
  };
  const menuOnCenter = menuPerson?.id === centerId;
  const portraitOf = id => graphRef.current?.querySelector(`[data-person-id="${CSS.escape(id)}"] ${classic ? '.ft-person-name' : '.ft-avatar-ring'}`);
  const cancelPersonMenu = () => {
    setPersonMenuId(null);
    portraitOf(menuPerson.id)?.closest('button')?.focus({ preventScroll:true });
  };
  const changeBranch = (anchor,next,folding) => {
    if (folding) {
      const remaining = branchModel.resolve(viewMode,centerId,next,base);
      next = branchModel.prune(next,remaining);
    }
    const portrait = portraitOf(anchor);
    if (portrait) {
      const bounds = portrait.getBoundingClientRect();
      const motion = improved && !matchMedia('(prefers-reduced-motion: reduce)').matches;
      const oldNodes = motion ? new Map(plan.nodes.map(node => [node.person.id,node])) : null;
      branchAnchor.current = { id:anchor,x:bounds.left+bounds.width/2,y:bounds.top+bounds.height/2,oldNodes };
    }
    setBranchChanges(next);
    setPersonMenuId(null);
  };
  const openAddFamily = () => {
    if (previewTools) onAdd(centerId,null);
    else setAddOpen(true);
  };
  const openPersonPage = id => {
    const graph = graphRef.current;
    if (graph) onScrollLeft?.(graph.scrollLeft,graph.scrollTop);
    onOpenPerson(id);
  };
  useEffect(() => {
    if (suggestionShown.current) return;
    const next = familyRelationPrompt(suggestions,promptPersonId);
    if (next) { suggestionShown.current = true; setSuggestionToConfirm(next); }
  }, [promptPersonId,suggestions]);
  useLayoutEffect(() => {
    const graph = graphRef.current;
    if (!graph) return;
    const measure = () => {
      if (!graph.clientWidth || !graph.clientHeight) return;
      // Keep a little more than half a viewport above and below the board,
      // including when the whole tree fits on screen.
      const x = Math.ceil(graph.clientWidth/2), y = Math.ceil(graph.clientHeight*.75);
      setGutters(current => current?.x === x && current?.y === y ? current : { x,y });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(graph);
    return () => observer.disconnect();
  },[hasCenter]);
  useLayoutEffect(() => {
    const graph = graphRef.current;
    const board = boardRef.current;
    if (!graph || !board || !gutters) return;
    const first = lastPlan.current === null;
    const planChanged = lastPlan.current !== plan;
    const previousGutters = lastGutters.current;
    lastPlan.current = plan;
    lastGutters.current = gutters;
    onViewChange?.(viewMode,zoom,improved ? modeBranches.current : branchChanges,gutters);
    if (first && restoreScrollLeft != null) {
      const style = getComputedStyle(graph);
      const oldWidth = graph.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
      const oldX = initialGutters?.x ?? Math.max(0,(oldWidth-plan.width*zoom)/2);
      graph.scrollTo(restoreScrollLeft+gutters.x-oldX,(restoreScrollTop || 0)+gutters.y-(initialGutters?.y ?? 0));
      return;
    }
    if (branchAnchor.current) {
      const { id,x,y,oldNodes } = branchAnchor.current;
      branchAnchor.current = null;
      const bounds = portraitOf(id)?.getBoundingClientRect();
      if (bounds) graph.scrollBy(bounds.left+bounds.width/2-x,bounds.top+bounds.height/2-y);
      if (oldNodes && planChanged) {
        const anchor = plan.nodes.find(node => node.person.id === id);
        const oldAnchor = oldNodes.get(id);
        const positions = new Map(plan.nodes.map(node => [node.person.id,node]));
        const duration = 240;
        for (const item of board.querySelectorAll('.ft-full-node')) {
          const personId = item.firstElementChild.dataset.personId;
          const previous = oldNodes.get(personId);
          const node = positions.get(personId);
          item.getAnimations().forEach(animation => animation.cancel());
          if (previous && anchor && oldAnchor) {
            const dx = previous.x - oldAnchor.x - node.x + anchor.x;
            const dy = previous.y - oldAnchor.y - node.y + anchor.y;
            if (dx || dy) item.animate([{ transform:`translate(${dx}px,${dy}px)` },{ transform:'none' }],{ duration,easing:'ease-out' });
          } else if (!previous) {
            item.animate([{ opacity:0,transform:'translateY(-8px)' },{ opacity:1,transform:'none' }],{ duration,easing:'ease-out' });
          }
        }
        board.querySelector('.ft-connections')?.animate([{ opacity:.2 },{ opacity:1 }],{ duration,easing:'ease-out' });
      }
      return;
    }
    if (centerRequested.current) {
      centerRequested.current = false;
      centerBoard(graph,board,plan,centerId,zoom);
      return;
    }
    const reset = resetRequested.current;
    resetRequested.current = false;
    if (viewMode === 'focus' && (planChanged || reset) && !(first && comparison && initialZoom)) {
      const scale = fitTreeZoom(graph,plan,1);
      if (scale !== null) {
        if (zoom !== scale) { fitRequested.current = true; setZoom(scale); }
        else showFittedBoard(graph,board);
        return;
      }
    }
    if (fitRequested.current) {
      fitRequested.current = false;
      showFittedBoard(graph,board);
      return;
    }
    const anchor = pinchAnchor.current;
    pinchAnchor.current = null;
    if (anchor) {
      const bounds = graph.getBoundingClientRect();
      const content = board.getBoundingClientRect();
      graph.scrollBy(content.left-bounds.left+anchor.boardX*zoom-anchor.x,
        content.top-bounds.top+anchor.boardY*zoom-anchor.y);
      return;
    }
    if (!planChanged && previousGutters !== gutters) {
      graph.scrollBy(gutters.x-previousGutters.x,gutters.y-previousGutters.y);
      return;
    }
    centerBoard(graph,board,plan,centerId,zoom);
  },[centerId,plan,zoom,viewMode,branchChanges,gutters,resetSequence]);
  const scaleAtCenter = nextZoom => {
    const graph = graphRef.current;
    if (!graph || nextZoom === zoom) return;
    const bounds = graph.getBoundingClientRect();
    const board = boardRef.current.getBoundingClientRect();
    const x = graph.clientWidth / 2, y = graph.clientHeight / 2;
    pinchAnchor.current = { x,y,boardX:(bounds.left + x - board.left) / zoom,
      boardY:(bounds.top + y - board.top) / zoom };
    setZoom(nextZoom);
  };
  const fitBoard = () => {
    const graph = graphRef.current;
    if (!graph) return;
    const nextZoom = fitTreeZoom(graph,plan);
    if (nextZoom === null) return;
    if (nextZoom === zoom) showFittedBoard(graph,boardRef.current);
    else {
      fitRequested.current = true;
      setZoom(nextZoom);
    }
  };
  const pinchPosition = graph => {
    const [a, b] = [...pointers.current.values()];
    const bounds = graph.getBoundingClientRect();
    const board = boardRef.current.getBoundingClientRect();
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
      const nextZoom = Math.max(Math.min(.12,start.zoom), Math.min(2.2, start.zoom * position.distance / start.distance));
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
  const display = improved ? { ...comparison, classic } : null;
  const printBoard=(
        <div className="ft-full-board" data-tree-style={printDisplay?.style} style={{'--ft-stem-join':(printPlan.metrics?.stem ?? TREE_STEM_JOIN)+'px', width:printPlan.width, height:printPlan.height, transform:'translate(-50%, -50%) scale(var(--ft-paper-scale,var(--ft-paper-default)))' }}>
          <TreeConnections showUnion={printDisplay?.showUnion} plan={printPlan} improved={improved}/>
          {printPlan.nodes.map(node => {
            const { birth, death, age, status } = display ? personTreeLifeCaption(node.person,printDisplay) : personLifeCaption(node.person);
            return <div className={`ft-print-person${printClassic && node.person.id===centerId ? ' is-center' : ''}`} data-person-id={node.person.id} data-generation={node.generation} data-compact-name={node.compactName || undefined} data-direct-parent={node.directParentStem || undefined} key={node.person.id}
              style={{ left:node.x, top:node.y,'--ft-person-stem':node.stem && node.stem+'px' }}>
              <strong>{treeCaption(printNames.get(node.person.id),node.person)}</strong>
              <PersonLifeDates birth={birth} death={death}/>
              {(age || status) && <span className="ft-node-meta">{age || status}</span>}
              {!printClassic && <TreePortrait person={node.person} className="ft-print-avatar"/>}
            </div>;
          })}
        </div>
  );
  return <main className="ft-page" data-tree-variant={improved ? 'improved' : undefined} onPointerDownCapture={event => {
    const picker = viewPicker.current;
    if (picker?.open && !picker.contains(event.target)) picker.open = false;
  }}>
    <header className="ft-header">
      <button type="button" onClick={onHome} aria-label="家族ホームへ戻る"><ArrowLeft aria-hidden="true"/></button>
      <div className="ft-heading">
        <h1>家系図</h1>
        {center && <p className="ft-center-name" aria-live="polite" title={`中心：${center.display_name}さん`}>中心：{center.display_name}さん</p>}
      </div>
      {center && (improved && onDisplaySettingChange
        ? <FamilyTreeMenu settings={comparison} onSettingChange={onDisplaySettingChange}
          onShare={() => { if (plan.vertical) setPrintScope('current'); setPrintMenuOpen(true); }}/>
        : <button type="button" className="ft-share" onClick={() => setPrintMenuOpen(true)}
          aria-label={previewTools ? 'PDF・印刷' : '共有・印刷'} aria-haspopup="dialog">
          <Share2 aria-hidden="true"/><span>{previewTools ? 'PDF・印刷' : '共有・印刷'}</span>
        </button>)}
    </header>
    {!center ? <section className="ft-empty"><Users/><h2>家族を一人ずつ、ここから</h2>
      <p>最初に自分を登録すると、家族のつながりを広げられます。</p>
      {canAddFamily && <button type="button" className="ft-primary" onClick={() => onAdd(null, 'self')}>自分を登録する</button>}
    </section> : <>
      <div className="ft-toolbar">
        <details className="ft-view-controls" ref={viewPicker}
          onKeyDown={event => {
            if (event.key === 'Escape') { event.preventDefault(); viewPicker.current.open = false; viewPicker.current.querySelector('summary').focus(); }
          }}>
          <summary>表示：{view.label}<ChevronDown aria-hidden="true"/></summary>
          <div className="ft-view-options" role="group" aria-label="表示する人物">
            {familyTreeViews.map(option => <button type="button" key={option.id} aria-pressed={viewMode === option.id}
              onClick={() => selectView(option.id)}>
              <span>{option.label}{option.hint && <small>{option.hint}</small>}</span>
              {viewMode === option.id && <Check aria-hidden="true"/>}
            </button>)}
            <button type="button" className="ft-view-reset" onClick={() => {
              viewPicker.current.open = false;
              viewPicker.current.querySelector('summary').focus();
              resetView(viewMode);
            }}><RotateCcw aria-hidden="true"/>初期表示に戻す</button>
          </div>
        </details>
        {viewMode === 'focus' && canAddFamily && <button type="button" className="ft-add-family" aria-haspopup="dialog" aria-expanded={addOpen}
          onClick={openAddFamily}>
          <Plus aria-hidden="true"/><span>家族を追加</span>
        </button>}
      </div>
      {!improved && plan.paths.some(path=>path.parentage==='adoptive') && <p className="ft-adoption-key">二重線は養子縁組</p>}
      {!!vertical?.issues.length && <small role="status">この範囲は縦書きで関係線を正しく描けないため、写真家系図で表示しています。</small>}
      <section ref={graphRef} tabIndex={0} style={{'--ft-fit-height':(boardHeight*1.18+8)+'px'}} className={`ft-graph ft-graph-${viewMode}`} aria-label={`${center.display_name}さんの家系図`}
        onScroll={event => onScrollLeft?.(event.currentTarget.scrollLeft, event.currentTarget.scrollTop)}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove}
        onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
        onLostPointerCapture={event => { if (event.target === event.currentTarget) onPointerUp(event); }}
        onPointerLeave={event => { if (!event.currentTarget.hasPointerCapture(event.pointerId)) onPointerUp(event); }}
        onClickCapture={event => { if (event.detail && dragged.current) { event.preventDefault(); event.stopPropagation(); dragged.current = false; } }}>
        <div style={gutters ? { boxSizing:'border-box',width:plan.width*zoom+2*gutters.x,
          height:boardHeight*zoom+2*gutters.y,padding:`${gutters.y}px ${gutters.x}px` } : undefined}>
          <div ref={boardRef} className="ft-board-scale" style={{width:plan.width*zoom,height:boardHeight*zoom}}>
            <div className="ft-full-board" data-tree-style={style} style={{'--ft-stem-join':(plan.metrics?.stem ?? TREE_STEM_JOIN)+'px',
              '--ft-branch-hit':classic ? Math.min(1/zoom,1.6/Math.sqrt(zoom)) : 1/zoom,
              '--ft-branch-ink':Math.min(1,Math.sqrt(zoom)),
              width:plan.width,height:plan.height,transform:`scale(${zoom})`}}>
              {plan.vertical ? <FormalBoard tree={plan.vertical} people={people} centerId={centerId} onPerson={setPersonMenuId}/> : <>
              <TreeConnections showUnion={comparison?.showUnion} plan={plan} improved={improved}/>
              {plan.nodes.map(node=><div className="ft-full-node" data-generation={node.generation} data-compact-name={node.compactName || undefined} data-direct-parent={node.directParentStem || undefined} key={node.person.id} style={{left:node.x,top:node.y,'--ft-caption-height':node.captionHeight && node.captionHeight+'px',
                '--ft-person-stem':node.stem && node.stem+'px'}}>
                <PersonNode treeName={names.get(node.person.id)} display={display} item={node.person} center={node.person.id===centerId}
                  label={improved ? undefined : labels.get(node.person.id)}
                  onPersonMenu={improved || node.person.id !== centerId || viewMode === 'whole' ? setPersonMenuId : null}
                  onEditProfile={onEditProfile ? setEditTargetId : null} onOpenPage={openPersonPage}/>
              </div>)}
              {branches.map(branch => <button type="button" key={branch.group.key} className="ft-branch-toggle"
                data-branch-direction={branch.group.direction} data-branch-anchor={branch.anchor}
                aria-label={branch.label} aria-expanded={branch.expanded} title={branch.label}
                style={{left:branch.x,top:branch.y,
                  '--ft-branch-clearance':branch.hitClearance === undefined ? undefined : branch.hitClearance+'px'}}
                onClick={() => changeBranch(branch.anchor,branchModel.toggle(branchChanges,branch),branch.expanded)}>
                <span className={`ft-branch-glyph${branch.stub ? ' has-stub' : ''}`} aria-hidden="true">{branch.expanded ? '−' : '＋'}</span>
              </button>)}
              </>}
            </div>
          </div>
        </div>
      </section>
      <div className="ft-scale-controls">
        {selfId && center.id !== selfId
          ? <button type="button" className="ft-reset-center" onClick={() => selectPerson(selfId)} aria-label="自分を中心に戻る">
            <RotateCcw aria-hidden="true"/>自分へ戻る
          </button>
          : <p className="ft-gesture-hint">二本指で拡大</p>}
        <div role="group" aria-label="表示倍率">
          {improved && <output className="ft-scale-value" aria-label="現在の倍率">{Math.round(zoom*100)}%</output>}
          <button type="button" aria-label="縮小" onClick={() => scaleAtCenter(Math.max(Math.min(.12,zoom),zoom/1.2))}>−</button>
          <button type="button" aria-label="拡大" onClick={() => scaleAtCenter(Math.min(2.2,zoom*1.2))}>＋</button>
          <button type="button" onClick={fitBoard}>画面に合わせる</button>
        </div>
      </div>
      {viewMode==='focus' && previewTools && canAddFamily && parents.length<2 && <button className="tree-parent-slot ft-parent-action" onClick={()=>onAdd(centerId,'parent')} aria-label={center.display_name+'さんの親を追加'}>＋ {center.display_name}さんの親を追加</button>}
      {!selfId && <p className="ft-hint">自分が未登録です。通常の人物登録から「自分」を登録できます。</p>}
    </>}
    {center && (printing || printMenuOpen) && <section className="ft-print-sheet" aria-label="印刷用の家系図">
      <header><h1>{familyName ? `${familyName}家の家系図` : '家族の家系図'}</h1>
        <time>{new Intl.DateTimeFormat('ja-JP', { year:'numeric', month:'long', day:'numeric' }).format(new Date())}</time></header>
      <div className="ft-print-board-wrap" ref={printArea} style={{'--ft-paper-default':paperFallback}}>
        {printBoard}
      </div>
      {previewTools && printDetails && <p>{previewTools.details.join(' ／ ')}</p>}
      <footer style={{flexWrap:'wrap',gap:'4px 14px'}}>
        {treeLegend(printPlan.paths.map(p=>({
          kind:p.parentage||p.kind,mark:p.kind==='spouse'?unionMark(p.union||{spouse_end_reason:p.endReason},null,printDisplay?.showUnion!==false):null,
          bridges:p.bridges
        })),Infinity).entries.map(({symbol,label})=>
          <span style={{whiteSpace:'nowrap'}} key={symbol}><svg width="26" height="16" viewBox="-1 -11 21 14" style={{display:'inline-block',verticalAlign:'middle',fontSize:9}}><LegendSample symbol={symbol}/></svg>{label}</span>)}
        <span>たて糸♾️よこ糸 家族アプリ</span></footer>
    </section>}
    {printMenuOpen && <div className="ft-suggestion-backdrop" role="presentation">
      <div className="ft-edit-choice" role="dialog" aria-modal="true" aria-label="共有・印刷">
        <TreePaper plan={printPlan} centerId={centerId} familyName={familyName} settings={paper} change={changePaper}
          preview={<BoardPreview plan={printPlan}>{printBoard}</BoardPreview>} onClose={() => setPrintMenuOpen(false)}
          details={previewTools && <label><input type="checkbox" checked={printDetails} onChange={e => setPrintDetails(e.target.checked)}/> 関係の詳細を印刷する</label>}>
        <fieldset className="ft-print-scope">
          <legend>出力範囲</legend>
          <label><input type="radio" name="tree-print-scope" checked={printScope === 'current'} onChange={() => setPrintScope('current')}/> 現在の表示（{plan.nodes.length}人）</label>
          <label><input type="radio" name="tree-print-scope" checked={printScope === 'whole'} onChange={() => setPrintScope('whole')}/> 家系図全体（{people.length}人）</label>
        </fieldset>
        </TreePaper>
      </div>
    </div>}
    {addOpen && canAddFamily && <div className="ft-suggestion-backdrop" role="presentation"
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
    {menuPerson && <div className="ft-suggestion-backdrop" role="presentation"
      onClick={event => { if (event.target === event.currentTarget) cancelPersonMenu(); }}>
      <div className="ft-edit-choice" role="dialog" aria-modal="true" aria-label={`${menuPerson.display_name}さんの人物メニュー`}
        onKeyDown={event => { if (event.key === 'Escape') cancelPersonMenu(); }}>
        <h2>{menuPerson.display_name}さん</h2>
        <button type="button" onClick={() => { setPersonMenuId(null); openPersonPage(menuPerson.id); }} autoFocus>
          {menuOnCenter ? '人物ページを開く' : 'この人の人物ページを開く'}<ChevronRight aria-hidden="true"/></button>
        {!menuOnCenter && <button type="button" onClick={() => selectPerson(menuPerson.id)}>
          この人を中心人物にする<ChevronRight aria-hidden="true"/></button>}
        <button type="button" className="ft-edit-choice-close" onClick={cancelPersonMenu}>{menuOnCenter ? '閉じる' : 'キャンセル'}</button>
      </div>
    </div>}
    {editTargetId && !classic && <div className="ft-suggestion-backdrop" role="presentation"
      onClick={event => { if (event.target === event.currentTarget) setEditTargetId(null); }}>
      <div className="ft-edit-choice" role="dialog" aria-modal="true" aria-label="編集する内容を選ぶ"
        onKeyDown={event => { if (event.key === 'Escape') setEditTargetId(null); }}>
        <h2>編集する内容を選ぶ</h2>
        <button type="button" autoFocus onClick={() => { const id=editTargetId; setEditTargetId(null); onEditProfile(id,'profile'); }}>
          基本情報<ChevronRight/></button>
        {canAddFamily && <button type="button" aria-haspopup="dialog"
          onClick={() => { setEditTargetId(null); openAddFamily(); }}>家族を追加<ChevronRight/></button>}
        {canEditRelations && <button type="button" onClick={() => { const id=editTargetId; setEditTargetId(null); onEditProfile(id,'relations'); }}>
          家族関係<ChevronRight/></button>}
        <button type="button" className="ft-edit-choice-close" onClick={() => setEditTargetId(null)}>閉じる</button>
      </div>
    </div>}
    {!classic && suggestionToConfirm && <div className="ft-suggestion-backdrop" role="presentation">
      <div className="ft-suggestion-sheet" role="dialog" aria-modal="true" aria-label="家族関係の確認">
        <FamilyRelationQuestion item={suggestionToConfirm} busy={busy} onAnswer={async (item,answer) => {
          const saved = await onAnswerSuggestion(item,answer);
          setSuggestionToConfirm(saved && answer !== 'later'
            ? nextMatchingRelationSuggestion(suggestions,item,answer) : null);
        }}/>
      </div>
    </div>}
  </main>;
}

function BoardPreview({plan,children}) {
  const ref=useRef(null);
  useLayoutEffect(()=>{
    const el=ref.current;
    const observer=new ResizeObserver(()=>{
      el.style.setProperty('--ft-paper-scale',String(Math.min(el.clientWidth/plan.width,el.clientHeight/plan.height)));
    });
    observer.observe(el);
    return ()=>observer.disconnect();
  },[plan]);
  return <div className="tp-preview tp-board" ref={ref} aria-label="印刷プレビュー">{children}</div>;
}
