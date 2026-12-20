import { TREE_NODE_HEIGHT, TREE_NODE_WIDTH, TREE_STEM_JOIN } from './familyTreeLayout.js';

const minimumTouchGap = 48;
const branchReferenceZoom = .42;
const classicBranchGap = 22;
const photoBranchGap = 26;

function clearanceAt({ x,y },others,gap) {
  return others.reduce((minimum,other) => Math.min(minimum,Math.hypot(other.x-x,other.y-y)),gap);
}

function clearOfPeople({ x,y },nodes,radius,height) {
  return !nodes.some(node => {
    const inset = node.visibleCaptionHeight === undefined ? 0 : 4;
    return x > node.x+inset-radius && x < node.x+TREE_NODE_WIDTH-inset+radius
      && y > node.y-radius && y < node.y+(node.visibleCaptionHeight ?? height)+radius;
  });
}

function anchorSideMarks(marks,nodes,centerId,paths,classic) {
  const anchored = [];
  const sides = marks.filter(mark => mark.group.direction === 'side');
  const center = sides.find(mark => mark.anchor === centerId);
  if (center) anchored.push(center);
  for (const mark of sides) {
    if (mark === center) continue;
    const person = nodes.get(mark.anchor);
    const right = person.x+TREE_NODE_WIDTH+8;
    let leftRoom = Infinity, rightRoom = Infinity;
    for (const other of nodes.values()) {
      if (other.generation !== person.generation) continue;
      if (other.x < person.x) leftRoom = Math.min(leftRoom,
        mark.x-other.x-TREE_NODE_WIDTH-(other.person.id===centerId ? 9 : 0));
      if (other.x > person.x) rightRoom = Math.min(rightRoom,other.x-right);
    }
    const gap = minimumTouchGap / branchReferenceZoom;
    const leftClearance = Math.min(leftRoom,clearanceAt(mark,anchored,gap));
    const rightClearance = Math.min(rightRoom,clearanceAt({ x:right,y:mark.y },anchored,gap));
    // Choose the open side of the portrait in tree coordinates so zooming
    // doesn't move its control, even beside the selected person's tools.
    if (rightClearance > leftClearance) mark.x = right;
    anchored.push(mark);
  }
  for (const mark of anchored) {
    const rail = paths.find(path => path.rail && path.y === mark.y
      && mark.x >= path.rail.left-8 && mark.x <= path.rail.right+8);
    if (!rail) continue;
    const person = nodes.get(mark.anchor);
    const towardPerson = person.x+TREE_NODE_WIDTH/2 > mark.x ? 1 : -1;
    mark.x += towardPerson*18;
    mark.y = person.y-(classic ? 16 : 12);
  }
  return anchored;
}

function anchorSiblingMarks(marks,nodes,height,classic) {
  const siblings = marks.filter(mark => mark.siblingStem);
  const occupied = marks.filter(mark => !mark.siblingStem);
  const gap = (classic ? 26 : minimumTouchGap) / branchReferenceZoom;
  const radius = 10 / Math.sqrt(branchReferenceZoom);
  for (const mark of siblings) {
    const limit = Math.max(mark.siblingStem.trunkTop+14,mark.y-(classic ? 26 : 88));
    let bestY = mark.y;
    let clearance = clearanceAt(mark,occupied,gap);
    // Start at the real fork and move only along its own vertical line.
    // A fixed reference scale keeps the mark there while the board zooms.
    for (let y=mark.y-4;y>=limit && clearance<gap;y-=4) {
      const point = { x:mark.x,y };
      if (!clearOfPeople(point,nodes,radius,height)) continue;
      const candidate = clearanceAt(point,occupied,gap);
      if (candidate > clearance) {
        bestY = y;
        clearance = candidate;
      }
    }
    mark.y = bestY;
    occupied.push(mark);
  }
  return siblings;
}

function spaceMarks(marks,plan,sideMarks) {
  const classic = plan.metrics?.classic;
  const gap = classic ? Math.min(minimumTouchGap/branchReferenceZoom,76/Math.sqrt(branchReferenceZoom))
    : minimumTouchGap/branchReferenceZoom;
  const step = 12;
  const inkRadius = 10/Math.sqrt(branchReferenceZoom);
  const height = plan.metrics?.height ?? TREE_NODE_HEIGHT;
  const fixedMarks = marks.filter(mark => mark.onJunction || mark.captionClearance !== undefined);
  const occupied = [...sideMarks,...fixedMarks,...anchorSiblingMarks(marks,plan.nodes,height,classic)];
  const order = mark => mark.group.direction === 'up' ? 0 : mark.stub ? 2 : 1;
  const movable = marks.filter(mark => !mark.onJunction && mark.captionClearance === undefined
    && !mark.siblingStem && mark.group.direction !== 'side').sort((a,b) => order(a)-order(b));
  for (const mark of movable) {
    const initial = { x:mark.x,y:mark.y };
    let clearance = clearanceAt(initial,occupied,gap);
    if (clearance < gap || (classic && !clearOfPeople(initial,plan.nodes,inkRadius,height))) {
      let best = initial;
      let move = Infinity;
      if (classic && !clearOfPeople(initial,plan.nodes,inkRadius,height)) clearance = -1;
      const maxMove = mark.nearParent ? classicBranchGap : 36;
      for (const dy of [0,-1,-2,1,-3,2,-4]) for (const dx of [0,-1,1,-2,2,-3,3,-4,4,-5,5]) {
        if ((!dx && !dy) || Math.hypot(dx,dy)*step > maxMove) continue;
        const point = { x:mark.x+dx*step,y:mark.y+dy*step };
        if (point.x < 10 || point.x > plan.width-10 || point.y < 8 || point.y > plan.height-8) continue;
        if (!clearOfPeople(point,plan.nodes,inkRadius,height)) continue;
        const nextClearance = clearanceAt(point,occupied,gap);
        const nextMove = Math.hypot(dx,dy*1.2);
        if (nextClearance > clearance || !mark.nearParent && nextClearance === clearance && nextMove < move) {
          best = point;
          clearance = nextClearance;
          move = nextMove;
        }
      }
      if (best !== initial) Object.assign(mark,best,{ guide:initial,stub:false });
    }
    occupied.push(mark);
  }
  return marks.map(mark => {
    // The visible position belongs to the branch. Shrink a dense button
    // around that position instead of moving it away from its line.
    const nearest = marks.reduce((distance,other) => mark === other ? distance
      : Math.min(distance,Math.hypot(mark.x-other.x,mark.y-other.y)),mark.captionClearance ?? Infinity);
    return Number.isFinite(nearest) ? { ...mark,hitClearance:nearest } : mark;
  });
}

export function familyTreeBranchMarks(plan,controls,centerId) {
  const nodes = new Map(plan.nodes.map(node => [node.person.id,node]));
  const marks = [];
  const usedJunctions = new Set();
  const classic = plan.metrics?.classic;
  const positionX = node => node.x + TREE_NODE_WIDTH / 2;
  const addMark = (control,anchor,point,subject = anchor,relationship = control.group.label) => {
    marks.push({ ...control,anchor:anchor.person.id, ...point,
      label:`${subject.person.display_name}さんの${relationship}の枝を${control.expanded ? '折り畳む' : '一段開く'}` });
  };
  for (const control of controls.filter(({ group }) => group.direction === 'down')) {
    const { group,expanded } = control;
    const parents = group.anchors.map(id => nodes.get(id)).filter(Boolean);
    const { children } = group.family;
    const junctions = plan.childJunctions.filter(junction => junction.parentIds.every(id => group.anchors.includes(id))
      && children.some(id => junction.childIds.has(id)));
    junctions.sort((a,b) => b.parentIds.length-a.parentIds.length);
    const junction = junctions.find(item => !usedJunctions.has(item));
    const anchor = parents.find(node => node.person.id === centerId)
      || (junction && nodes.get(junction.parentIds[0])) || parents[0];
    if (junction) {
      usedJunctions.add(junction);
      const onlyChild = junction.childIds.size === 1 && nodes.get(junction.childIds.values().next().value);
      if (classic) {
        const couple = junction.parentIds.length === 2;
        const { originX,originY,y } = junction;
        const parentCaption = anchor.y+anchor.visibleCaptionHeight;
        const cap = couple ? Math.max(originY+12,Math.min(originY+classicBranchGap,y-6)) : parentCaption+classicBranchGap;
        addMark(control,anchor,{ x:originX,y:cap,onJunction:true },
          !expanded && onlyChild ? onlyChild : anchor,!expanded && onlyChild ? 'きょうだい' : group.label);
      } else if (!expanded && onlyChild) {
        const { x,y,trunkTop } = junction;
        addMark(control,anchor,{ x,y,siblingStem:{ trunkTop } },onlyChild,'きょうだい');
      } else addMark(control,anchor,{ x:junction.x,y:junction.y,onJunction:true });
      continue;
    }
    const x = positionX(anchor);
    const photoCaption = anchor.photoCaptionHeight;
    const offsetY = classic ? anchor.visibleCaptionHeight+classicBranchGap
      : photoCaption === undefined ? (plan.metrics?.stem ?? TREE_STEM_JOIN)+4 : photoCaption+photoBranchGap;
    const y = photoCaption === undefined ? Math.min(anchor.y+offsetY,plan.height-14) : anchor.y+offsetY;
    const captionClearance = photoCaption === undefined ? undefined : 2*photoBranchGap;
    const stagger = marks.filter(mark => mark.stub && mark.anchor === anchor.person.id).length;
    const offset = Math.ceil(stagger/2) * (stagger%2 ? 30 : -30);
    addMark(control,anchor,{ x:Math.max(12,Math.min(plan.width-12,x+offset)),y,stub:true,nearParent:classic,captionClearance });
  }
  for (const control of controls.filter(({ group }) => group.direction !== 'down')) {
    const { group } = control;
    const anchor = (group.anchors.includes(centerId) && nodes.get(centerId))
      || group.anchors.map(id => nodes.get(id)).find(Boolean);
    if (!anchor) continue;
    if (group.direction === 'up') {
      const x = positionX(anchor), y = anchor.y - (plan.metrics?.classic ? 12 : 14);
      addMark(control,anchor,{ x,y });
    } else {
      addMark(control,anchor,{ x:anchor.x-8,y:anchor.y+(plan.metrics?.middle ?? 53) });
    }
  }
  return spaceMarks(marks,plan,anchorSideMarks(marks,nodes,centerId,plan.paths,plan.metrics?.classic));
}

