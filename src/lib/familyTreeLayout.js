import { spouseParentsOfChild } from './familyTreeModel.js';

// Keep unrecorded genders in place and preserve the order within each gender.
export function orderCoupleRow(items, personOf = item => item) {
  const known = items.filter(item => ['male','female'].includes(personOf(item)?.gender));
  const ordered = [...known.filter(item => personOf(item).gender === 'male'),
    ...known.filter(item => personOf(item).gender === 'female')];
  let index = 0;
  return items.map(item => ['male','female'].includes(personOf(item)?.gender) ? ordered[index++] : item);
}

// Improve the order only when doing so brings saved partners closer together.
function arrangePartners(members, marriages) {
  let row = orderCoupleRow(members);
  if (row.length < 3) return row;
  const ids = new Set(row.map(p => p.id));
  const edges = marriages.filter(r => ids.has(r.person_a_id) && ids.has(r.person_b_id));
  const initial = new Map(row.map((p,i)=>[p.id,i]));
  const cost = sequence => {
    const positions = new Map(sequence.map((p,i) => [p.id,i]));
    const displacement=sequence.reduce((sum,p,i)=>sum+Math.abs(initial.get(p.id)-i),0);
    return displacement/(row.length**2+1) + edges.reduce((sum,r) => sum + (positions.get(r.person_a_id)-positions.get(r.person_b_id))**2,0);
  };
  let score = cost(row);
  for (;;) {
    let best = row;
    for (let i=0;i<row.length;i++) for (let j=0;j<row.length;j++) {
      if (i===j) continue;
      const next = row.slice();
      next.splice(j,0,next.splice(i,1)[0]);
      const value = cost(next);
      if (value < score) { best = next; score = value; }
    }
    if (best === row) return row;
    row = best;
  }
}

export const TREE_NODE_WIDTH = 112;
export const TREE_NODE_HEIGHT = 158;
export const TREE_STEM_JOIN = 180;
const ROW_HEIGHT = 216;
const PERSON_GAP = 34;
const FAMILY_GAP = 56;

export function roundedTreePath(points) {
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let index = 1; index < points.length - 1; index++) {
    const previous = points[index - 1];
    const corner = points[index];
    const next = points[index + 1];
    const before = Math.hypot(corner.x - previous.x, corner.y - previous.y);
    const after = Math.hypot(next.x - corner.x, next.y - corner.y);
    if (!before || !after) continue;
    const radius = Math.min(6, before / 2, after / 2);
    path += ` L ${corner.x - (corner.x - previous.x) * radius / before} ${corner.y - (corner.y - previous.y) * radius / before}`;
    path += ` Q ${corner.x} ${corner.y} ${corner.x + (next.x - corner.x) * radius / after} ${corner.y + (next.y - corner.y) * radius / after}`;
  }
  return `${path} L ${points.at(-1).x} ${points.at(-1).y}`;
}

// Route a non-adjacent couple below the intervening portraits. Its child
// junction sits in the first gap, clear of the intervening person's trunk.
export function coupleRoutes(nodes, relations) {
  const routes = new Map();
  const laneCounts = new Map();
  for (const link of relations.filter(r => r.relation_type === 'spouse')) {
    const a = nodes.get(link.person_a_id), b = nodes.get(link.person_b_id);
    if (!a || !b || a.row !== b.row) continue;
    const [left,right] = a.x < b.x ? [a,b] : [b,a];
    const row = [...nodes.values()].filter(n => n.row === left.row);
    const between = row.filter(n => n.x > left.x && n.x < right.x).sort((a,b) => a.x-b.x);
    const x1 = left.x+left.radius, x2 = right.x-right.radius;
    if (x1 >= x2) continue;
    let x = (x1+x2)/2, y = left.middle;
    let d = `M ${x1} ${y} H ${x} V ${right.middle} H ${x2}`;
    if (between.length) {
      const lane = laneCounts.get(left.row) || 0;
      laneCounts.set(left.row,lane+1);
      y = Math.max(...row.map(n => n.bottom))+10+lane*8;
      x = (x1+between[0].x-between[0].radius)/2;
      const start = x1+12, end = x2-12;
      d = roundedTreePath([{x:x1,y:left.middle},{x:start,y:left.middle},{x:start,y},
        {x:end,y},{x:end,y:right.middle},{x:x2,y:right.middle}]);
    }
    const key = [link.person_a_id,link.person_b_id].sort().join(':');
    routes.set(key,{ id:link.id,kind:'spouse',d,x,y,detour:Boolean(between.length) });
  }
  return routes;
}

// A single, deterministic geometry plan drives the full view and its A4 print.
// Only saved parent-child and spouse links can produce lines.
export function layoutWholeFamily(people, relations) {
  if (!people.length) return { width:0, height:0, nodes:[], paths:[] };
  const known = new Set(people.map(person => person.id));
  const order = new Map(people.map((person, index) => [person.id, index]));
  const parent = new Map(people.map(person => [person.id, person.id]));
  const root = id => {
    let current = id;
    while (parent.get(current) !== current) current = parent.get(current);
    return current;
  };
  for (const link of relations.filter(row => row.relation_type === 'spouse')) {
    if (known.has(link.person_a_id) && known.has(link.person_b_id))
      parent.set(root(link.person_b_id), root(link.person_a_id));
  }
  const groups = new Map();
  people.forEach(person => {
    const id = root(person.id);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(person);
  });
  const marriages = relations.filter(r => r.relation_type === 'spouse');
  for (const [id,members] of groups) groups.set(id, arrangePartners(members, marriages));
  const parents = relations.filter(row => row.relation_type === 'parent_child'
    && known.has(row.person_a_id) && known.has(row.person_b_id));
  const groupEdges = new Map([...groups].map(([id]) => [id, new Set()]));
  parents.forEach(link => {
    const a = root(link.person_a_id); const b = root(link.person_b_id);
    if (a !== b) groupEdges.get(a).add(b);
  });
  const level = new Map([...groups].map(([id]) => [id, 0]));
  const indegree = new Map([...groups].map(([id]) => [id, 0]));
  groupEdges.forEach(targets => targets.forEach(id => indegree.set(id, indegree.get(id) + 1)));
  const queue = [...groups.keys()].filter(id => indegree.get(id) === 0);
  for (const id of queue) for (const target of groupEdges.get(id)) {
    level.set(target, Math.max(level.get(target), level.get(id) + 1));
    indegree.set(target, indegree.get(target) - 1);
    if (indegree.get(target) === 0) queue.push(target);
  }
  // Invalid old cycles remain visible rather than disappearing from the chart.
  const rows = new Map();
  groups.forEach((_members, id) => {
    const index = level.get(id);
    if (!rows.has(index)) rows.set(index, []);
    rows.get(index).push(id);
  });
  const nodes = [];
  const placed = new Map();
  const stride = TREE_NODE_WIDTH + PERSON_GAP;
  for (const [generation,ids] of [...rows].sort(([a],[b]) => a-b)) {
    const blocks = ids.map(id => {
      const members = groups.get(id);
      const targets = [];
      members.forEach((p,i) => {
        const xs = parents.filter(r => r.person_b_id===p.id && placed.has(r.person_a_id))
          .map(r => placed.get(r.person_a_id).x);
        if (xs.length) targets.push(xs.reduce((a,b)=>a+b,0)/xs.length-i*stride);
      });
      return {members, width:members.length*stride-PERSON_GAP,
        ideal:targets.length ? targets.reduce((a,b)=>a+b,0)/targets.length : Infinity};
    }).sort((a,b) => a.ideal-b.ideal || order.get(a.members[0].id)-order.get(b.members[0].id));
    // Pool overlapping blocks and distribute the displacement on both sides
    // of their parents. Siblings with the same anchor stay together.
    const pools = [];
    let offset = 0;
    for (const block of blocks) {
      block.offset = offset;
      const ideal = Number.isFinite(block.ideal) ? block.ideal : Math.max(offset,(pools.at(-1)?.shift || 0)+offset);
      pools.push({start:block,end:block,count:1,shift:ideal-offset});
      while (pools.length>1 && pools.at(-2).shift>pools.at(-1).shift) {
        const b=pools.pop(), a=pools.pop(), count=a.count+b.count;
        pools.push({start:a.start,end:b.end,count,shift:(a.shift*a.count+b.shift*b.count)/count});
      }
      // Children of neighboring couples can sit directly below each midpoint.
      // Reserve the larger gap only between independent root families.
      offset += block.width + (generation === 0 ? FAMILY_GAP : PERSON_GAP);
    }
    let poolIndex=0;
    for (const block of blocks) {
      block.members.forEach((person,i) => {
        const node={person,x:block.offset+pools[poolIndex].shift+i*stride,y:24+generation*ROW_HEIGHT,generation};
        nodes.push(node); placed.set(person.id,node);
      });
      if(block===pools[poolIndex].end)poolIndex++;
    }
  }
  const minX=Math.min(...nodes.map(n=>n.x)), maxX=Math.max(...nodes.map(n=>n.x));
  const width=maxX-minX+TREE_NODE_WIDTH+48;
  for (const n of nodes) n.x+=24-minX;
  const height=Math.max(...nodes.map(n=>n.y))+TREE_NODE_HEIGHT+24;
  const byId = new Map(nodes.map(node => [node.person.id, node]));
  const mid = node => node.x + TREE_NODE_WIDTH / 2;
  const avatarMid = node => node.y + 53;
  const avatarBottom = node => node.y + TREE_NODE_HEIGHT;
  const nameTop = node => node.y + 6;
  const paths = [];
  const ports = new Map(nodes.map(n => [n.person.id,{x:mid(n),middle:avatarMid(n),
    bottom:avatarBottom(n),radius:46,row:n.generation}]));
  const routes = coupleRoutes(ports, relations);
  paths.push(...routes.values());
  const branches = new Map();
  parents.forEach(link => {
    const couple = spouseParentsOfChild(relations, link.person_b_id);
    const pair = couple && couple.every(id => byId.has(id)) ? [...couple].sort() : null;
    const key = `${pair ? `couple:${pair.join(':')}` : `parent:${link.person_a_id}`}|${byId.get(link.person_b_id)?.generation}`;
    if (!branches.has(key)) branches.set(key, { parentIds:pair || [link.person_a_id], childIds:new Set() });
    branches.get(key).childIds.add(link.person_b_id);
  });
  const byGeneration = new Map();
  for (const key of branches.keys()) {
    const gen=key.split('|').at(-1);
    if (!byGeneration.has(gen)) byGeneration.set(gen,[]);
    byGeneration.get(gen).push(key);
  }
  branches.forEach(({ parentIds, childIds }, key) => {
    const upper = parentIds.map(id => byId.get(id)).filter(Boolean);
    const lower = [...childIds].map(id => byId.get(id)).filter(Boolean);
    if (!upper.length || !lower.length) return;
    const route = parentIds.length === 2 && routes.get(parentIds.join(':'));
    const originX = route ? route.x : mid(upper[0]);
    // The short segment below a person's caption starts at its rendered
    // height (including wrapped names and labels) and meets this SVG trunk.
    if (!route) upper[0].directParentStem = true;
    const originY = route ? route.y : upper[0].y + TREE_STEM_JOIN;
    const laneKeys = byGeneration.get(key.split('|').at(-1));
    const junctionY = Math.min(...lower.map(nameTop)) - 12 - 26*(laneKeys.indexOf(key)+1)/(laneKeys.length+1);
    // A parent can be several ranks away when the other parent has a
    // longer ancestry. Route outside intermediate rows in that case.
    const adjacent = lower[0].generation === upper[0].generation + 1;
    const laneFraction = (laneKeys.indexOf(key)+1)/(laneKeys.length+1);
    const sideX = originX < width/2 ? 4+16*laneFraction : width-4-16*laneFraction;
    const departureY = Math.max(originY, avatarBottom(upper[0]))+8+8*laneFraction;
    const trunk = adjacent && junctionY > originY
      ? `M ${originX} ${originY} V ${junctionY}`
      : `M ${originX} ${originY} V ${departureY} H ${sideX} V ${Math.max(2,junctionY)}`;
    const branchOrigin = adjacent && junctionY > originY ? originX : sideX;
    const branchY = Math.max(2,junctionY);
    const childPort = child => {
      if(route) return mid(child);
      const incoming=parents.filter(r=>r.person_b_id===child.person.id).sort((a,b)=>byId.get(a.person_a_id).x-byId.get(b.person_a_id).x);
      const index=incoming.findIndex(r=>r.person_a_id===parentIds[0]);
      return mid(child)+(index-(incoming.length-1)/2)*Math.min(10,60/incoming.length);
    };
    const xs = lower.map(childPort);
    paths.push({ id:`trunk:${key}`, kind:'parent_child', d:trunk });
    if (Math.min(branchOrigin, ...xs) !== Math.max(branchOrigin, ...xs))
      paths.push({ id:`branch:${key}`, kind:'parent_child',
        d:`M ${Math.min(branchOrigin, ...xs)} ${branchY} H ${Math.max(branchOrigin, ...xs)}` });
    lower.forEach(child => paths.push({ id:`child:${key}:${child.person.id}`, kind:'parent_child',
      d:`M ${childPort(child)} ${branchY} V ${nameTop(child)}` }));
  });
  return { width, height, nodes, paths };
}
