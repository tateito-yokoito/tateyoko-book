import { TREE_NODE_HEIGHT, TREE_NODE_WIDTH, TREE_STEM_JOIN } from './familyTreeLayout.js';

function spaceMarks(marks,plan,zoom) {
  // The touch areas stay 44 CSS px even as the board scales. Check the
  // distance in screen pixels and let the small dotted guides move first.
  const gap = 48 / zoom;
  const step = Math.min(20,12 / zoom);
  const inkRadius = 10 * Math.min(1,Math.sqrt(zoom)) / zoom;
  const occupied = [];
  const distance = ({ x,y }) => occupied.reduce((minimum,other) =>
    Math.min(minimum,Math.hypot(other.x-x,other.y-y)),gap);
  const clearOfPeople = ({ x,y }) => !plan.nodes.some(node => x > node.x-inkRadius
    && x < node.x+TREE_NODE_WIDTH+inkRadius && y > node.y-inkRadius && y < node.y+TREE_NODE_HEIGHT+inkRadius);
  const order = mark => mark.group.direction === 'up' ? 0 : mark.guide || mark.stub ? 2 : 1;
  for (const mark of marks.slice().sort((a,b) => order(a)-order(b))) {
    const initial = { x:mark.x,y:mark.y };
    let clearance = distance(initial);
    if (clearance < gap) {
      let best = initial;
      let move = Infinity;
      for (const dy of [0,-1,-2,1,-3,2,-4]) for (const dx of [0,-1,1,-2,2,-3,3,-4,4,-5,5]) {
        if (!dx && !dy) continue;
        const point = { x:mark.x+dx*step,y:mark.y+dy*step };
        if (point.x < 10 || point.x > plan.width-10 || point.y < 8 || point.y > plan.height-8) continue;
        if (mark.guide && Math.abs(point.x-mark.guide.x)<14) continue;
        // The folded marker must not sit on top of the existing horizontal
        // segment connecting the child on the opposite side of its guide.
        if (mark.guide && Math.abs(point.y-mark.guide.y)<10
          && (point.x-mark.guide.x)*(mark.x-mark.guide.x)<0) continue;
        if (!clearOfPeople(point)) continue;
        const nextClearance = distance(point);
        const nextMove = Math.hypot(dx,dy*1.2);
        if (nextClearance > clearance || nextClearance === clearance && nextMove < move) {
          best = point;
          clearance = nextClearance;
          move = nextMove;
        }
      }
      if (best !== initial) Object.assign(mark,best,{ guide:mark.guide || initial,stub:false });
    }
    occupied.push(mark);
  }
  return marks;
}

export function familyTreeBranchMarks(plan,controls,centerId,zoom) {
  const nodes = new Map(plan.nodes.map(node => [node.person.id,node]));
  const marks = [];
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
    const junction = junctions.find(({ x,y }) => !marks.some(mark => mark.x === x && mark.y === y));
    const anchor = parents.find(node => node.person.id === centerId)
      || (junction && nodes.get(junction.parentIds[0])) || parents[0];
    if (junction) {
      const onlyChild = junction.childIds.size === 1 && nodes.get(junction.childIds.values().next().value);
      if (!expanded && onlyChild) {
        // Indicate the hidden sibling with a short branch off the line to
        // the visible child, away from that child's own parent control.
        const { x,y } = junction;
        const offset = positionX(onlyChild) > x + 1 ? -54 : 54;
        const end = x + offset;
        const markX = end >= 16 && end <= plan.width-16 ? end : x - offset;
        addMark(control,anchor,{ x:markX,y,guide:{ x,y } },onlyChild,'きょうだい');
      } else addMark(control,anchor,{ x:junction.x,y:junction.y });
      continue;
    }
    const x = positionX(anchor);
    const y = Math.min(anchor.y + TREE_STEM_JOIN + 4,plan.height-14);
    const stagger = marks.filter(mark => mark.stub && mark.anchor === anchor.person.id).length;
    const offset = Math.ceil(stagger/2) * (stagger%2 ? 30 : -30);
    addMark(control,anchor,{ x:Math.max(12,Math.min(plan.width-12,x+offset)),y,stub:true });
  }
  for (const control of controls.filter(({ group }) => group.direction !== 'down')) {
    const { group } = control;
    const anchor = (group.anchors.includes(centerId) && nodes.get(centerId))
      || group.anchors.map(id => nodes.get(id)).find(Boolean);
    if (!anchor) continue;
    if (group.direction === 'up') {
      const x = positionX(anchor), y = anchor.y - 14;
      addMark(control,anchor,{ x,y });
    } else {
      addMark(control,anchor,{ x:anchor.x-2,y:anchor.y+53 });
    }
  }
  return spaceMarks(marks,plan,zoom);
}

