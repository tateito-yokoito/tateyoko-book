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
  // Reserve the parent stem before placing upward controls. Moving on
  // the same axis keeps the target unambiguous even in a dense tree.
  const rails = plan.paths.filter(path => path.id.startsWith('branch:')).map(path => {
    const [,x,y] = path.d.split(' ').map(Number);
    const end=Number(path.d.split(' ').at(-1));
    return { x,y,end };
  });
  const nearRail = (x,y) => rails.some(line => x >= line.x-14 && x <= line.end+14 && Math.abs(line.y-y)<17);
  const stems = plan.paths.filter(p => p.id.startsWith('child:') || p.id.startsWith('trunk:'))
    .map(p => p.d.split(' ')).filter(parts => parts[3]==='V')
    .map(parts => ({ x:+parts[1], from:+parts[2], to:+parts.at(-1) }));
  const nearForeignStem = (x,y) => stems.some(s => Math.abs(x-s.x)>1 && Math.abs(x-s.x)<18
    && y>s.from-15 && y<s.to+15);
  for (const mark of marks) {
    if (!mark.onJunction || classic || mark.stemTop == null) continue;
    for (let y=mark.y-28; y>=mark.stemTop+23; y-=6) {
      if (!nearRail(mark.x,y) && !nearForeignStem(mark.x,y) && marks.every(other => mark===other || Math.hypot(mark.x-other.x,y-other.y)>40)) {
        mark.y=y;
        break;
      }
    }
  }
  const occupied = [...sideMarks,...marks.filter(m => m.onJunction || m.captionClearance !== undefined),
    ...anchorSiblingMarks(marks,plan.nodes,plan.metrics?.height ?? TREE_NODE_HEIGHT,classic)];
  for (const mark of marks) {
    if (mark.group.direction !== 'up') continue;
    const limit = Math.max(12,mark.y-(classic ? 14 : 54));
    let best = -Infinity;
    const preferred = mark.y;
    if (mark.expanded) {
      const stem = plan.childJunctions.find(j => j.childIds.has(mark.anchor)
        && j.parentIds.some(id => mark.group.targets.includes(id)) && Math.abs(j.x-mark.x)<=14);
      if (stem) mark.x=stem.x;
    }
    for (let y=preferred;y>=limit;y-=3) {
      if (!clearOfPeople({ x:mark.x,y },plan.nodes,10,plan.metrics?.height ?? TREE_NODE_HEIGHT)) continue;
      const score = Math.min(gap,56,clearanceAt({x:mark.x,y},occupied,gap))
        - (nearRail(mark.x,y) || nearForeignStem(mark.x,y) ? 70 : 0) - (preferred-y)*.3;
      if (score > best) { best=score; mark.y=y; }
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
      } else addMark(control,anchor,{ x:junction.x,y:junction.y,onJunction:true,stemTop:junction.trunkTop });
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

