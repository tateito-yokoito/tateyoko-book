import { parentageKind, spouseParentPairs } from './familyTreeModel.js';

// Keep unrecorded genders in place and preserve the order within each gender.
export function orderCoupleRow(items, personOf = item => item) {
  const known = items.filter(item => ['male','female'].includes(personOf(item)?.gender));
  const ordered = [...known.filter(item => personOf(item).gender === 'female'),
    ...known.filter(item => personOf(item).gender === 'male')];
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
    if (edges.some(edge => {
      const a = sequence[positions.get(edge.person_a_id)], b = sequence[positions.get(edge.person_b_id)];
      if (a.gender === 'male' && b.gender === 'female') return positions.get(a.id) < positions.get(b.id);
      if (a.gender === 'female' && b.gender === 'male') return positions.get(b.id) < positions.get(a.id);
      return false;
    })) return Infinity;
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
const PARENT_LANE_GAP = 16;

function separateParentLanes(forks) {
  // Only branches whose horizontal spans overlap need separate lanes.
  const used = [];
  for (const fork of forks) {
    const { left,right,generation,minY,maxY } = fork;
    if (right > left && minY <= maxY) {
      const nearby = used.filter(other => other.generation === generation && other.right > other.left
        && left < other.right+4 && right > other.left-4);
      const candidates = [fork.y,...nearby.flatMap(other => [other.y-PARENT_LANE_GAP,other.y+PARENT_LANE_GAP])];
      const nearest = candidates.filter(y => y >= minY && y <= maxY
        && nearby.every(other => Math.abs(other.y-y) >= PARENT_LANE_GAP-.001))
        .sort((a,b) => Math.abs(a-fork.y)-Math.abs(b-fork.y))[0];
      if (nearest !== undefined) fork.y = nearest;
    }
    used.push(fork);
  }
}

function parentChildEntry(fork,child,forks) {
  const { x,mid,top } = child;
  const foreignTrunks = forks.filter(other => other !== fork
    && Math.min(other.trunkTop,other.y) < top && Math.max(other.trunkTop,other.y) >= fork.y-2);
  if (!foreignTrunks.some(other => Math.abs(other.x-x)<6)) return x;
  // Keep the child's line off another family's vertical trunk. A nearby
  // port on the same portrait preserves who the line connects to.
  const away = x > fork.x ? 1 : -1;
  const offsets = [away*18,-away*18,away*26,-away*26];
  return offsets.map(offset => x+offset).find(entry => Math.abs(entry-mid)<=30
    && foreignTrunks.every(other => Math.abs(other.x-entry)>=12)
    && forks.every(other => other === fork || other.children.every(port =>
      port.node !== child.node || Math.abs((port.entry ?? port.x)-entry)>=8))) ?? x;
}

function collectParentPaths() {
  const paths = [], segments = [];
  const add = (key,id,d,points,junction,parentage) => {
    const lines = [];
    for (let i=1;i<points.length;i++) {
      const a = points[i-1], b = points[i];
      if (a.x === b.x && a.y === b.y) continue;
      const vertical = a.x === b.x;
      const at = vertical ? a.x : a.y;
      const from = Math.min(vertical ? a.y : a.x,vertical ? b.y : b.x);
      const to = Math.max(vertical ? a.y : a.x,vertical ? b.y : b.x);
      const segment = { key,vertical,at,from,to,end:b,crossings:[] };
      for (const line of segments) {
        if (line.key === key || line.vertical === vertical || line.at <= from+3 || line.at >= to-3
          || at <= line.from+3 || at >= line.to-3) continue;
        // Vertical lines go over horizontal lines, regardless of draw order.
        if (vertical) segment.crossings.push(line);
        else line.crossings.push(segment);
      }
      segments.push(segment);
      lines.push(segment);
    }
    paths.push({ id,kind:'parent_child',parentage,d,points,lines,...(junction !== undefined && { junction }) });
  };
  const finish = () => paths.map(({ points,lines,...path }) => {
    if (!lines.some(line => line.crossings.length)) return path;
    const bridges = [];
    let d = `M ${points[0].x} ${points[0].y}`;
    let previous = points[0];
    for (const line of lines) {
      const { at:x,end,from,to,crossings } = line;
      if (line.vertical) {
        const direction = end.y > previous.y ? 1 : -1;
        const ordered = [...new Map(crossings.map(crossing => [crossing.at,crossing])).values()]
          .sort((a,b) => (a.at-b.at)*direction);
        ordered.forEach(({ at:y,from:left,to:right },index) => {
          // A bridge must leave room to reach a nearby branch junction and
          // must not overlap the next bridge on the same line.
          const radius = Math.min(8,y-from-1,to-y-1,
            ...ordered.slice(Math.max(0,index-1),index+2).filter(other => other.at !== y)
              .map(other => Math.abs(y-other.at)*.4));
          const sides = [1,-1].map(side => {
            const nearest = segments.filter(other => other !== line && other.vertical
              && (other.at-x)*side > 0 && y >= other.from-radius && y <= other.to+radius)
              .reduce((distance,other) => Math.min(distance,Math.abs(other.at-x)-3),8);
            return { side,width:Math.min(8,nearest,(side===1 ? right-x : x-left)-1) };
          });
          const { side,width } = sides[0].width >= sides[1].width ? sides[0] : sides[1];
          const bulge = Math.max(1.5,width);
          const start = y-radius*direction, finish = y+radius*direction;
          const arc = `A ${bulge} ${radius} 0 0 ${side===direction ? 1 : 0} ${x} ${finish}`;
          d += ` V ${start} ${arc}`;
          const tip = x+bulge*side;
          bridges.push({ d:`M ${x} ${start} ${arc}`,gap:`M ${tip-3.5} ${y} H ${tip+3.5}` });
        });
        d += ` V ${end.y}`;
      } else d += ` H ${end.x}`;
      previous = end;
    }
    return { ...path,d,bridges };
  });
  return { add,finish };
}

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

function centeredLevels(center, ids, edges, topological) {
  const incoming = new Map(ids.map(id => [id,[]]));
  edges.forEach((targets,id) => targets.forEach(target => incoming.get(target).push(id)));
  const levels = new Map([[center,0]]);
  for (const [links,step] of [[incoming,-1],[edges,1]]) {
    const seen = new Set([center]);
    for (const id of seen) for (const next of links.get(id)) {
      if (seen.has(next)) continue;
      seen.add(next);
      if (!levels.has(next)) levels.set(next,levels.get(id)+step);
    }
  }
  for (const [id,level] of levels) {
    for (const [neighbors,step] of [[incoming.get(id),-1],[edges.get(id),1]]) {
      for (const next of neighbors) if (!levels.has(next)) levels.set(next,level+step);
    }
  }
  // Keep parent links above children even when there is a second, longer path
  // to a person or marriage makes two otherwise independent lineages meet.
  ids.forEach(id => { if (!levels.has(id)) levels.set(id,0); });
  for (const id of topological) for (const next of edges.get(id)) {
    levels.set(next,Math.max(levels.get(next),levels.get(id)+1));
  }
  const origin = levels.get(center);
  return new Map([...levels].map(([id,level]) => [id,level-origin]));
}

// A branch shared by several different couples has no unique preferred side.
function parentBranchPairs(groups, parents, marriages, root, level, degrees) {
  const incoming = new Map();
  for (const link of parents) {
    const child = link.person_b_id;
    if (!incoming.has(child)) incoming.set(child, new Set());
    incoming.get(child).add(root(link.person_a_id));
  }

  const requests = new Map();
  const pairs = [];
  for (const link of marriages) {
    if (isPast(link) || degrees.get(link.person_a_id) !== 1 || degrees.get(link.person_b_id) !== 1) continue;
    const coupleId = root(link.person_a_id);
    const couple = groups.get(coupleId);
    if (couple.length !== 2 || root(link.person_b_id) !== coupleId) continue;
    const [leftParents, rightParents] = couple.map(person => incoming.get(person.id));
    if (leftParents?.size !== 1 || rightParents?.size !== 1) continue;
    const [left] = leftParents;
    const [right] = rightParents;
    if (left === right || level.get(left) !== level.get(right) || level.get(left) >= level.get(coupleId)
      || groups.get(left).length > 2 || groups.get(right).length > 2) continue;

    const key = JSON.stringify([left, right]);
    pairs.push([left, right, key]);
    for (const id of [left, right]) {
      if (!requests.has(id)) requests.set(id, new Set());
      requests.get(id).add(key);
    }
  }
  return pairs.filter(([left, right]) => requests.get(left).size === 1 && requests.get(right).size === 1);
}

function alignParentBranches(blocks, pairs) {
  const positions = new Map(blocks.map((block, index) => [block.id, index]));
  for (const [left, right] of pairs) {
    const a = positions.get(left), b = positions.get(right);
    if (a === undefined || b === undefined || a <= b) continue;
    // Preserve the order when both branches already connect to older
    // generations at distinct anchors. Otherwise a swap crosses those lines.
    if (Number.isFinite(blocks[a].ideal) && Number.isFinite(blocks[b].ideal)
      && blocks[a].ideal !== blocks[b].ideal) continue;
    [blocks[b], blocks[a]] = [blocks[a], blocks[b]];
    positions.set(left, b);
    positions.set(right, a);
  }
}

// A single, deterministic geometry plan drives the screen and A4 print.
export function layoutWholeFamily(people, relations, { centerId, generations } = {}) {
  if (!people.length) return { width:0, height:0, nodes:[], paths:[], childJunctions:[] };
  const known = new Set(people.map(person => person.id));
  const order = new Map(people.map((person, index) => [person.id, index]));
  const parent = new Map(people.map(person => [person.id, person.id]));
  const root = id => {
    let current = id;
    while (parent.get(current) !== current) current = parent.get(current);
    return current;
  };
  const parents = relations.filter(row => row.relation_type === 'parent_child'
    && known.has(row.person_a_id) && known.has(row.person_b_id));
  const marriages = relations.filter(row => row.relation_type === 'spouse'
    && known.has(row.person_a_id) && known.has(row.person_b_id));
  const connect = () => {
    const edges = new Map(people.map(person => [root(person.id),new Set()]));
    for (const link of parents) {
      const a = root(link.person_a_id), b = root(link.person_b_id);
      if (a !== b) edges.get(a).add(b);
    }
    return edges;
  };
  const precedes = (a,b,edges) => {
    const seen = new Set([a]);
    for (const id of seen) for (const next of edges.get(id)) {
      if (next === b) return true;
      seen.add(next);
    }
    return false;
  };
  for (const link of marriages) {
    const a = root(link.person_a_id), b = root(link.person_b_id);
    if (a === b) continue;
    if (generations && generations.get(link.person_a_id) !== generations.get(link.person_b_id)) continue;
    if (centerId && !generations) {
      const edges = connect();
      if (precedes(a,b,edges) || precedes(b,a,edges)) continue;
    }
    parent.set(b,a);
  }
  const groups = new Map();
  people.forEach(person => {
    const id = root(person.id);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(person);
  });
  const childPairs = new Map();
  const groupedParentLinks = new Map();
  const sharedPairs = new Set();
  for (const child of people) {
    const pairs = spouseParentPairs(parents.filter(link => link.person_b_id === child.id),marriages)
      .filter(({ids:[a,b]}) => root(a) === root(b));
    const placementPair = pairs.find(pair => pair.kind === 'biological') || pairs[0];
    if (placementPair) childPairs.set(child.id,pairKey(...placementPair.ids));
    const byParent = new Map();
    for (const pair of pairs) {
      sharedPairs.add(pairKey(...pair.ids));
      for (const id of pair.ids) byParent.set(id,pair.ids);
    }
    groupedParentLinks.set(child.id,byParent);
  }
  for (const [id,members] of groups) groups.set(id, arrangePartners(members, marriages, sharedPairs));
  const groupEdges = connect();
  let level = new Map([...groups].map(([id]) => [id, 0]));
  const indegree = new Map([...groups].map(([id]) => [id, 0]));
  groupEdges.forEach(targets => targets.forEach(id => indegree.set(id, indegree.get(id) + 1)));
  const queue = [...groups.keys()].filter(id => indegree.get(id) === 0);
  for (const id of queue) for (const target of groupEdges.get(id)) {
    level.set(target, Math.max(level.get(target), level.get(id) + 1));
    indegree.set(target, indegree.get(target) - 1);
    if (indegree.get(target) === 0) queue.push(target);
  }
  if (generations) level = new Map([...groups].map(([id]) => [id,generations.get(id) ?? level.get(id)]));
  else if (known.has(centerId)) level = centeredLevels(root(centerId),[...groups.keys()],groupEdges,queue);
  // Invalid old cycles remain visible rather than disappearing from the chart.
  const rows = new Map();
  groups.forEach((_members, id) => {
    const index = level.get(id);
    if (!rows.has(index)) rows.set(index, []);
    rows.get(index).push(id);
  });
  const nodes = [];
  const placed = new Map();
  const soloParents=new Set(parents.filter(r=>!groupedParentLinks.get(r.person_b_id).has(r.person_a_id)).map(r=>r.person_a_id));
  const degrees=new Map();
  for(const link of marriages) for(const id of [link.person_a_id,link.person_b_id])
    degrees.set(id,(degrees.get(id)||0)+1);
  const branchPairs = parentBranchPairs(groups, parents, marriages, root, level, degrees);
  const anchors=new Map();
  const topClearance=new Map();
  let rowY=24;
  let previousGeneration = null;
  for (const [generation,ids] of [...rows].sort(([a],[b]) => a-b)) {
    if (previousGeneration !== null) rowY += Math.max(0,generation-previousGeneration-1)*ROW_HEIGHT;
    previousGeneration = generation;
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
      return {id,members,offsets,width:offsets.at(-1)+TREE_NODE_WIDTH,
        ideal:targets.length ? targets.reduce((a,b)=>a+b,0)/targets.length : Infinity};
    }).sort((a,b) => a.ideal-b.ideal || order.get(a.members[0].id)-order.get(b.members[0].id));
    alignParentBranches(blocks, branchPairs);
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
      offset += block.width + (rowY === 24 ? FAMILY_GAP : PERSON_GAP);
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
  const routes = coupleRoutes(ports, marriages);
  paths.push(...routes.values());
  for (const link of marriages) {
    const a = byId.get(link.person_a_id), b = byId.get(link.person_b_id);
    if (a.generation === b.generation) continue;
    const right = (mid(a)+mid(b))/2 >= width/2;
    const edge = right ? width-3 : 3;
    const port = node => ({x:mid(node)+(right?34:-34),y:avatarMid(node)-31});
    const start = port(a), end = port(b);
    paths.push({ id:link.id,kind:'spouse',past:isDivorced(link),endReason:link.spouse_end_reason || null,
      x:edge+(right?-24:24),y:(start.y+end.y)/2,
      d:roundedTreePath([start,{x:start.x,y:a.y-12},{x:edge,y:a.y-12},
        {x:edge,y:b.y-12},{x:end.x,y:b.y-12},end]) });
  }
  const branches = new Map();
  const childJunctions = [];
  const incomingBranches = new Map();
  parents.forEach(link => {
    const pair = groupedParentLinks.get(link.person_b_id).get(link.person_a_id);
    const kind = parentageKind(link);
    const base = pair ? `couple:${pair.join(':')}` : `parent:${link.person_a_id}`;
    const key = `${base}${kind === 'biological' ? '' : ':'+kind}|${byId.get(link.person_b_id)?.generation}`;
    if (!branches.has(key)) branches.set(key, { parentIds:pair || [link.person_a_id], childIds:new Set(), kind });
    branches.get(key).childIds.add(link.person_b_id);
    if (!incomingBranches.has(link.person_b_id)) incomingBranches.set(link.person_b_id,new Set());
    incomingBranches.get(link.person_b_id).add(key);
  });
  const branchX = branchKey => {
    const {parentIds} = branches.get(branchKey);
    const route = parentIds.length === 2 && routes.get(parentIds.join(':'));
    return route ? route.x : mid(byId.get(parentIds[0]));
  };
  for (const [id,keys] of incomingBranches) {
    incomingBranches.set(id,[...keys].sort((a,b) => branchX(a)-branchX(b)));
  }
  const byGeneration = new Map();
  for (const key of branches.keys()) {
    const gen=key.split('|').at(-1);
    if (!byGeneration.has(gen)) byGeneration.set(gen,[]);
    byGeneration.get(gen).push(key);
  }
  const forks = [];
  branches.forEach(({ parentIds, childIds, kind }, key) => {
    const upper = parentIds.map(id => byId.get(id)).filter(Boolean);
    const lower = [...childIds].map(id => byId.get(id)).filter(Boolean);
    if (!upper.length || !lower.length) return;
    const route = parentIds.length === 2 && routes.get(parentIds.join(':'));
    const originX = route ? route.x : mid(upper[0]);
    // The short segment below a person's caption starts at its rendered
    // height (including wrapped names and labels) and meets this SVG trunk.
    if (!route && upper[0].directParentStem !== 'standard') {
      upper[0].directParentStem = kind === 'adoptive' ? 'adoptive' : 'standard';
    }
    const originY = route ? route.y : upper[0].y + TREE_STEM_JOIN;
    const laneKeys = byGeneration.get(key.split('|').at(-1));
    const junctionY = Math.min(...lower.map(nameTop)) - topClearance.get(lower[0].generation) - 12 - 26*(laneKeys.indexOf(key)+1)/(laneKeys.length+1);
    // A parent can be several ranks away when the other parent has a
    // longer ancestry. Route outside intermediate rows in that case.
    const adjacent = lower[0].generation === upper[0].generation + 1;
    const laneFraction = (laneKeys.indexOf(key)+1)/(laneKeys.length+1);
    const sideX = originX < width/2 ? 4+16*laneFraction : width-4-16*laneFraction;
    const departureY = Math.max(originY, avatarBottom(upper[0]))+8+8*laneFraction;
    const direct = adjacent && junctionY > originY;
    const x = direct ? originX : sideX;
    const trunkTop = direct ? originY : departureY;
    const rowTop = lower[0].y - topClearance.get(lower[0].generation);
    const childPort = child => {
      const incoming=incomingBranches.get(child.person.id);
      const index=incoming.indexOf(key);
      return mid(child)+(index-(incoming.length-1)/2)*Math.min(10,60/incoming.length);
    };
    const children = lower.map(node => ({ node,x:childPort(node),mid:mid(node),top:nameTop(node) }));
    const xs = children.map(child => child.x);
    forks.push({ key,parentIds,childIds,kind,route,children,direct,originX,originY,trunkTop,x,y:Math.max(2,junctionY),
      generation:lower[0].generation,left:Math.min(x,...xs),right:Math.max(x,...xs),
      minY:Math.max(2,rowTop-ROW_HEIGHT+TREE_NODE_HEIGHT+4,direct ? originY+8 : 0),maxY:rowTop-10 });
  });
  separateParentLanes(forks);
  for (const fork of forks) for (const child of fork.children) child.entry = parentChildEntry(fork,child,forks);
  const parentLines = collectParentPaths();
  for (const fork of forks) {
    const { key,parentIds,childIds,kind,originX,originY,trunkTop,direct,x,y,children,route } = fork;
    childJunctions.push({ parentIds,childIds,kind,x,y,trunkTop });
    const trunk = direct ? `M ${originX} ${originY} V ${y}` : `M ${originX} ${originY} V ${trunkTop} H ${x} V ${y}`;
    const points = [{x:originX,y:originY},...(direct ? [] : [{x:originX,y:trunkTop},{x,y:trunkTop}]),{x,y}];
    parentLines.add(key,`trunk:${key}`,trunk,points,route?.detour ? {x:originX,y:originY} : null,kind);
    const xs = children.map(child => child.entry);
    const left = Math.min(x,...xs), right = Math.max(x,...xs);
    if (left !== right) parentLines.add(key,`branch:${key}`,`M ${left} ${y} H ${right}`,[{x:left,y},{x:right,y}],undefined,kind);
    for (const { node,entry,x:initial,mid:middle,top } of children) {
      const end = entry === initial ? top : Math.max(top,avatarMid(node)-Math.sqrt(46**2-(entry-middle)**2));
      parentLines.add(key,`child:${key}:${node.person.id}`,`M ${entry} ${y} V ${end}`,[{x:entry,y},{x:entry,y:end}],undefined,kind);
    }
  }
  paths.push(...parentLines.finish());
  return { width, height, nodes, paths, childJunctions };
}
