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
function arrangePartners(members, marriages, sharedPairs) {
  let row = orderCoupleRow(members);
  if (row.length < 3) return row;
  const ids = new Set(row.map(p => p.id));
  const edges = marriages.filter(r => ids.has(r.person_a_id) && ids.has(r.person_b_id));
  const priorities = edges.map(r => sharedPairs.has(pairKey(r.person_a_id,r.person_b_id)) ? 8 : isPast(r) ? 1 : 4);
  const initial = new Map(row.map((p,i)=>[p.id,i]));
  const cost = sequence => {
    const positions = new Map(sequence.map((p,i) => [p.id,i]));
    const displacement=sequence.reduce((sum,p,i)=>sum+Math.abs(initial.get(p.id)-i),0);
    return displacement/(row.length**2+1) + edges.reduce((sum,r,i) => sum + priorities[i] * (positions.get(r.person_a_id)-positions.get(r.person_b_id))**2,0);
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
export const TREE_NODE_HEIGHT = 178;
export const TREE_STEM_JOIN = 196;
const ROW_HEIGHT = 232;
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

const pairKey = (a,b) => [a,b].sort().join(':');
const isDivorced = link => link.spouse_end_reason === 'divorced'
  || (!link.spouse_end_reason && ['元配偶者','元パートナー'].includes(link.kind));
const isPast = link => isDivorced(link) || link.spouse_end_reason === 'widowed';

// Allocate a separate overhead lane and portrait port for each distant pair.
// Both ends enter from above at matching angles whenever the port is free.
export function coupleRoutes(nodes, relations) {
  const routes = new Map();
  const portUses = new Map();
  const lanes = new Map();
  const gapUses = new Map();
  const marriages=relations.filter(r=>r.relation_type==='spouse');
  for (const link of marriages) {
    const a = nodes.get(link.person_a_id), b = nodes.get(link.person_b_id);
    if (!a || !b || a.row !== b.row) continue;
    const [left,right] = a.x < b.x ? [a,b] : [b,a];
    const interior = [...nodes.values()].filter(n => n.row===left.row && n.x>left.x && n.x<right.x)
      .sort((u,v)=>u.x-v.x);
    let x=(left.x+right.x)/2, y=left.middle;
    let d=`M ${left.x+left.radius} ${y} H ${right.x-right.radius}`;
    if (interior.length) {
      const lane=lanes.get(left.row)||0;
      lanes.set(left.row,lane+1);
      y=left.middle-72-lane*14;
      const port=(node,side)=>{
        const key=node.x+':'+node.row+':'+side;
        const used=portUses.get(key)||0;
        portUses.set(key,used+1);
        const dx=side*node.radius*0.62/(1+used*0.45);
        return {x:node.x+dx,y:node.middle-Math.sqrt(node.radius**2-dx**2)};
      };
      const start=port(left,1), end=port(right,-1);
      d=roundedTreePath([start,{x:start.x,y},{x:end.x,y},end]);
      // Drop the trunk through a gap, never through an intervening portrait.
      const row=[left,...interior,right];
      const gaps=row.slice(1).map((n,i)=>(n.x+row[i].x)/2);
      const degree=id=>relations.filter(r=>r.relation_type==='spouse' && (r.person_a_id===id || r.person_b_id===id)).length;
      const preferred=degree(link.person_a_id)<degree(link.person_b_id)?a:
        degree(link.person_a_id)>degree(link.person_b_id)?b:null;
      const desired=preferred?.x ?? x;
      // Count other marriage spans below this lane before choosing where
      // to descend. A clear gap takes priority over the shortest route.
      const crossings=gap=>marriages.filter(other=>{
        if(other===link)return false;
        const u=nodes.get(other.person_a_id), v=nodes.get(other.person_b_id);
        if(!u || !v || u.row!==left.row || v.row!==left.row)return false;
        if(gap<=Math.min(u.x,v.x) || gap>=Math.max(u.x,v.x))return false;
        const adjacent=!rowPeople.some(n=>n.x>Math.min(u.x,v.x) && n.x<Math.max(u.x,v.x));
        return adjacent || routes.has(pairKey(other.person_a_id,other.person_b_id));
      }).length;
      const rowPeople=[...nodes.values()].filter(n=>n.row===left.row);
      const gap=gaps.map(v=>({v,count:crossings(v)})).sort((a,b)=>
        a.count-b.count || Math.abs(a.v-desired)-Math.abs(b.v-desired))[0].v;
      const gapKey=left.row+':'+gap;
      const use=gapUses.get(gapKey)||0;
      gapUses.set(gapKey,use+1);
      // Keep the exact midpoint available for an adjacent marriage.
      x=gap+(use%2 ? -1 : 1)*(8+12*(1-1/(1+Math.floor(use/2))));
    }
    routes.set(pairKey(link.person_a_id,link.person_b_id),
      {id:link.id,kind:'spouse',past:isDivorced(link),endReason:link.spouse_end_reason || null,d,x,y,detour:!!interior.length});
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
  const childPairs = new Map();
  for (const child of people) {
    const pair=spouseParentsOfChild(relations,child.id);
    if (pair) childPairs.set(child.id,pairKey(...pair));
  }
  const sharedPairs=new Set(childPairs.values());
  for (const [id,members] of groups) groups.set(id, arrangePartners(members, marriages, sharedPairs));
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
  const soloParents=new Set(parents.filter(r=>!childPairs.has(r.person_b_id)).map(r=>r.person_a_id));
  const degrees=new Map();
  for(const link of marriages) for(const id of [link.person_a_id,link.person_b_id])
    degrees.set(id,(degrees.get(id)||0)+1);
  const anchors=new Map();
  const topClearance=new Map();
  let rowY=24;
  for (const [generation,ids] of [...rows].sort(([a],[b]) => a-b)) {
    const blocks = ids.map(id => {
      const members = groups.get(id);
      const baseStride=TREE_NODE_WIDTH+PERSON_GAP;
      // Widen only the interval where two child anchors need room:
      // one at the couple midpoint and one beneath a parent.
      const offsets=[0];
      for (let i=1;i<members.length;i++) {
        const left=members[i-1].id, right=members[i].id;
        const needsRoom=(degrees.get(left)>=3 || degrees.get(right)>=3)
          && sharedPairs.has(pairKey(left,right)) && (soloParents.has(left)||soloParents.has(right));
        offsets.push(offsets[i-1]+baseStride*(needsRoom?2:1));
      }
      const targets = [];
      members.forEach((p,i) => {
        const xs = parents.filter(r => r.person_b_id===p.id && placed.has(r.person_a_id))
          .map(r => placed.get(r.person_a_id).x);
        if (xs.length) {
          const target=anchors.get(childPairs.get(p.id)) ?? xs.reduce((a,b)=>a+b,0)/xs.length;
          targets.push(target-offsets[i]);
        }
      });
      return {members,offsets,width:offsets.at(-1)+TREE_NODE_WIDTH,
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
    const rowNodes=[];
    let poolIndex=0;
    for (const block of blocks) {
      block.members.forEach((person,i) => {
        const node={person,x:block.offset+pools[poolIndex].shift+block.offsets[i],y:rowY,generation};
        rowNodes.push(node); nodes.push(node); placed.set(person.id,node);
      });
      if(block===pools[poolIndex].end)poolIndex++;
    }
    const rowPorts=new Map(rowNodes.map(n=>[n.person.id,{x:n.x,middle:0,radius:46,row:generation}]));
    const rowRoutes=coupleRoutes(rowPorts,marriages);
    let clearance=0;
    for (const [key,route] of rowRoutes) {
      anchors.set(key,route.x);
      if(route.detour) clearance=Math.max(clearance,-route.y-53+12);
    }
    for(const n of rowNodes)n.y+=clearance;
    topClearance.set(generation,clearance);
    rowY+=clearance+ROW_HEIGHT;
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
    const junctionY = Math.min(...lower.map(nameTop)) - topClearance.get(lower[0].generation) - 12 - 26*(laneKeys.indexOf(key)+1)/(laneKeys.length+1);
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
    paths.push({ id:`trunk:${key}`, kind:'parent_child', d:trunk,
      junction:route?.detour ? {x:originX,y:originY} : null });
    if (Math.min(branchOrigin, ...xs) !== Math.max(branchOrigin, ...xs))
      paths.push({ id:`branch:${key}`, kind:'parent_child',
        d:`M ${Math.min(branchOrigin, ...xs)} ${branchY} H ${Math.max(branchOrigin, ...xs)}` });
    lower.forEach(child => paths.push({ id:`child:${key}:${child.person.id}`, kind:'parent_child',
      d:`M ${childPort(child)} ${branchY} V ${nameTop(child)}` }));
  });
  return { width, height, nodes, paths };
}
