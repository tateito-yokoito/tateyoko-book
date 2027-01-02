import { railJumps,jumpPath } from './treeCrossings.js';
import { personTreeLifeCaption } from './personAge.js';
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
function arrangePartners(members, marriages, sharedPairs, preferCurrent) {
  let row = orderCoupleRow(members);
  if (row.length < 3) return row;
  const ids = new Set(row.map(p => p.id));
  const edges = marriages.filter(r => ids.has(r.person_a_id) && ids.has(r.person_b_id));
  const priorities = edges.map(r => preferCurrent ? (isPast(r) ? 1 : 32) : sharedPairs.has(pairKey(r.person_a_id,r.person_b_id)) ? 8 : isPast(r) ? 1 : 4);
  const adjacencyPenalty = 1 + priorities.reduce((sum,weight) => sum + weight*row.length**2,0);
  const initial = new Map(row.map((p,i)=>[p.id,i]));
  const cost = sequence => {
    const positions = new Map(sequence.map((p,i) => [p.id,i]));
    if (edges.some(edge => {
      const a = sequence[positions.get(edge.person_a_id)], b = sequence[positions.get(edge.person_b_id)];
      if (preferCurrent && isPast(edge)) return false;
      if (a.gender === 'male' && b.gender === 'female') return positions.get(a.id) < positions.get(b.id);
      if (a.gender === 'female' && b.gender === 'male') return positions.get(b.id) < positions.get(a.id);
      return false;
    })) return Infinity;
    const displacement=sequence.reduce((sum,p,i)=>sum+Math.abs(initial.get(p.id)-i),0);
    return displacement/(row.length**2+1) + edges.reduce((sum,edge,i) => {
      const distance = Math.abs(positions.get(edge.person_a_id)-positions.get(edge.person_b_id));
      const splitCurrentPair = preferCurrent && !isPast(edge) && distance > 1;
      return sum + priorities[i]*distance**2 + (splitCurrentPair ? adjacencyPenalty : 0);
    },0);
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
export const TREE_SPOUSE_RAIL_WIDTH = 5;
const ROW_HEIGHT = 232;
const PERSON_GAP = 34;
const FAMILY_GAP = 56;
const PARENT_LANE_GAP = 16;
const MIXED_PARENT_GAP = 22;

function parentLaneGap(a,b) {
  const mixed = (a.kind === 'adoptive' && b.kind === 'biological')
    || (a.kind === 'biological' && b.kind === 'adoptive');
  return mixed && a.children.some(child => b.childIds.has(child.node.person.id)) ? MIXED_PARENT_GAP : PARENT_LANE_GAP;
}
const CLASSIC_CHILD_STEM = 20;
const CLASSIC_PARENT_STEM = 12;
const ANCESTOR_COLUMN_GAP = FAMILY_GAP + 24;
const ANCESTOR_ALIGNMENT_WEIGHT = 64;

export function familyTreeMetrics(style, spacing) {
  const classic = style === 'classic';
  const scale = [85,90,100].includes(spacing) ? spacing/100 : classic ? .85 : 1;
  return {
    classic, rowHeight:Math.round((classic ? 116 : ROW_HEIGHT)*scale),
    height:classic ? 76 : TREE_NODE_HEIGHT,
    middle:classic ? 13 : 53,
    radius:classic ? 53 : 46,
    stem:classic ? 81 : scale===.85 ? 182 : scale===.9 ? 188 : TREE_STEM_JOIN,
    personGap:classic ? 16 : PERSON_GAP,
    familyGap:classic ? 35 : FAMILY_GAP,
    columnGap:classic ? 52 : ANCESTOR_COLUMN_GAP,
  };
}

// Six full-width characters plus the surname separator fit with the compact name style.
function compactClassicName(name) {
  return Array.from((name || '').replace(/\s/g,'')).length === 6;
}

// Allow extra row height when a name or a date needs more than one line.
function classicCaptionHeight(person, settings, compactName) {
  const { birth,death,age } = personTreeLifeCaption(person,settings);
  const nameLength = Array.from((person.display_name || '').replace(/\s/g,'')).length;
  const nameLines = compactName ? 1 : Math.max(1,Math.ceil(nameLength/5));
  const dateLines = date => Math.ceil(Array.from(date).reduce((width,char) =>
    width + (/^[\u0020-\u007e]$/.test(char) ? .65 : 1),0)/8);
  return nameLines*24 + (person.maiden_name ? 24 : 0) + (dateLines(birth)+dateLines(death ? '没 '+death : ''))*14 + (age ? 16 : 0);
}

// Match the photo card's portrait row, two-line name, and optional life dates.
function photoCaptionHeight(person, settings) {
  const { birth,death,age } = personTreeLifeCaption(person,settings);
  const textWidth = text => Array.from(text).reduce((width,char) =>
    width + (/^[\u0020-\u007e]$/.test(char) ? .65 : 1),0);
  const nameHeight = person.maiden_name || textWidth(person.display_name || '') > 6 ? 40 : 24;
  const dateHeight = text => Math.ceil(textWidth(text)/11)*14;
  return 106 + nameHeight + dateHeight(birth) + dateHeight(death ? '没 '+death : '') + (age ? 16 : 0);
}

function separateParentLanes(forks) {
  // Only branches whose horizontal spans overlap need separate lanes.
  const used = [];
  for (const fork of forks) {
    const { left,right,generation,minY,maxY } = fork;
    if (right > left && minY <= maxY) {
      const nearby = used.filter(other => other.generation === generation && other.right > other.left
        && left < other.right+4 && right > other.left-4);
      const candidates = [fork.y,...nearby.flatMap(other => [other.y-parentLaneGap(fork,other),other.y+parentLaneGap(fork,other)])];
      const nearest = candidates.filter(y => y >= minY && y <= maxY
        && nearby.every(other => Math.abs(other.y-y) >= parentLaneGap(fork,other)-.001))
        .sort((a,b) => Math.abs(a-fork.y)-Math.abs(b-fork.y))[0];
      if (nearest !== undefined) fork.y = nearest;
    }
    used.push(fork);
  }
}

function alignParentLanes(forks) {
  const rows = new Map();
  for (const fork of forks) {
    if (!rows.has(fork.generation)) rows.set(fork.generation,[]);
    rows.get(fork.generation).push(fork);
  }
  for (const row of rows.values()) {
    const earliest = Math.max(...row.map(fork => fork.minY));
    const latest = Math.min(...row.map(fork => fork.maxY));
    if (earliest <= latest) {
      const aligned = Math.min(latest,Math.max(earliest,row[0].preferredY));
      for (const fork of row) fork.y = fork.preferredY = aligned;
    }
    // Horizontal spans are fixed while we try different heights. Do not
    // rebuild vertical segment arrays for every candidate on a wide row.
    const crosses = (x,top,bottom,rail,y) => x>rail.left+3 && x<rail.right-3
      && y>Math.min(top,bottom)+3 && y<Math.max(top,bottom)-3;
    const cost = (fork,y,neighbors) => {
      let crossings = 0, overlaps = 0;
      for (const other of neighbors) {
        if (fork.left < other.right+4 && fork.right > other.left-4
          && fork.right > fork.left && other.right > other.left && Math.abs(y-other.y)<parentLaneGap(fork,other)-.001) overlaps++;
        if (crosses(fork.x,fork.trunkTop,y,other,other.y)) crossings++;
        if (crosses(other.x,other.trunkTop,other.y,fork,y)) crossings++;
        for (const child of fork.children) if (crosses(child.x,y,child.top,other,other.y)) crossings++;
        for (const child of other.children) if (crosses(child.x,other.y,child.top,fork,y)) crossings++;
      }
      return [overlaps,crossings,Math.abs(y-fork.preferredY)];
    };
    const better = (a,b) => a.some((value,index) => value < b[index] && a.slice(0,index).every((v,i) => v===b[i]));
    for (let pass=0;pass<2;pass++) for (const fork of row) {
      if (fork.minY > fork.maxY || fork.left === fork.right) continue;
      const choices = [fork.y,fork.preferredY,fork.minY,fork.maxY,
        ...row.flatMap(other => [other.y,other.y-parentLaneGap(fork,other),other.y+parentLaneGap(fork,other)])];
      const neighbors = row.filter(other => other!==fork && fork.left<=other.right+4 && fork.right>=other.left-4);
      let best = cost(fork,fork.y,neighbors);
      for (const y of new Set(choices)) {
        if (best.every(value=>value===0)) break;
        if (y < fork.minY || y > fork.maxY) continue;
        const score = cost(fork,y,neighbors);
        if (better(score,best)) { fork.y = y; best = score; }
      }
    }
  }
}

function parentChildEntry(fork,child,forks,classic) {
  const { x,mid,top } = child;
  const foreignTrunks = forks.filter(other => other !== fork
    && Math.min(other.trunkTop,other.y) < top && Math.max(other.trunkTop,other.y) >= fork.y-2);
  const near = classic ? 10 : 6;
  if (!foreignTrunks.some(other => Math.abs(other.x-x)<near)) return x;
  // Keep the child's line off another family's vertical trunk. A nearby
  // port on the same portrait preserves who the line connects to.
  const away = x > fork.x ? 1 : -1;
  const offsets = [away*18,-away*18,away*26,-away*26];
  return offsets.map(offset => x+offset).find(entry => Math.abs(entry-mid)<=(classic ? 38 : 30)
    && foreignTrunks.every(other => Math.abs(other.x-entry)>=(classic ? 15 : 12))
    && forks.every(other => other === fork || other.children.every(port =>
      port.node !== child.node || Math.abs((port.entry ?? port.x)-entry)>=(classic ? 15 : 8)))) ?? x;
}

// A straight stem consists of two segments. Do not put their shared endpoint
// on another family's rail: the bridge router only sees segment interiors.
export function separateStemJoints(forks) {
  for (const f of forks) {
    if (f.children.length!==1 || Math.abs(f.children[0].entry-f.x)>.001) continue;
    const levels=forks.filter(g=>g!==f && g.left<f.x+3 && g.right>f.x-3 && g.right>g.left)
      .map(g=>g.y);
    if (!levels.some(y=>Math.abs(f.y-y)<10)) continue;
    const choices=levels.flatMap(y=>[y-12,y+12]).filter(y=>y>=f.trunkTop+10 &&
      y<=f.children[0].top-10 && levels.every(level=>Math.abs(level-y)>=10));
    if (choices.length) f.y=choices.sort((a,b)=>Math.abs(a-f.y)-Math.abs(b-f.y))[0];
  }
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
      const segment = { key,parentage,vertical,at,from,to,end:b,crossings:[] };
      for (const line of segments) {
        if (line.key === key || line.vertical === vertical || line.at <= from+3 || line.at >= to-3
          || at <= line.from+3 || at >= line.to-3) continue;
        if (vertical) line.crossings.push(segment);
        else segment.crossings.push(line);
      }
      segments.push(segment);
      lines.push(segment);
    }
    paths.push({ id,kind:'parent_child',parentage,d,points,lines,...(junction !== undefined && { junction }) });
  };
  const finish = () => {
    // Only rails immediately above the jump can constrain its height.
    const rails=segments.filter(l=>!l.vertical).map(l=>({y:l.at,x1:l.from,x2:l.to}));
    return paths.map(({ points,lines,...path }) => {
    if (!lines.some(line => line.crossings.length)) return path;
    const bridges = [];
    let d = `M ${points[0].x} ${points[0].y}`;
    let previous = points[0];
    for (const line of lines) {
      const { at:y,end,from,to,crossings } = line;
      if (!line.vertical) {
        const dir = end.x > previous.x ? 1 : -1;
        const jumps=railJumps(y,from,to,crossings.map(c=>({x:c.at,half:c.parentage==='adoptive'?2.25:0})),
          rails.filter(r=>r.y<y && y-r.y<8/.64),8);
        for(const jump of dir===1?jumps:jumps.reverse()){
          const arc=jumpPath(jump,y,dir);
          d+=' H '+(jump.x-dir*jump.radius)+' '+arc.slice(arc.indexOf('A'));
          bridges.push({d:arc,gap:arc});
        }
        d+=' H '+end.x;
      } else d+=' V '+end.y;
      previous = end;
    }
    return { ...path,d,bridges };
    });
  };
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
const isDivorced = link => ['divorced','separated'].includes(link.spouse_end_reason)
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
    const rail = { left:left.x+left.radius,right:right.x-right.radius };
    let d=`M ${rail.left} ${y} H ${rail.right}`;
    let rails;
    if (interior.length) {
      const lane=lanes.get(left.row)||0;
      lanes.set(left.row,lane+1);
      y=left.middle-(left.classic ? 31 : 72)-lane*14;
      const port=(node,side)=>{
        const key=node.x+':'+node.row+':'+side;
        if (node.classic) return { x:node.x+side*(22-lane%3*5),y:node.middle-12 };
        const used=portUses.get(key)||0;
        portUses.set(key,used+1);
        const dx=side*node.radius*0.62/(1+used*0.45);
        return {x:node.x+dx,y:node.middle-Math.sqrt(node.radius**2-dx**2)};
      };
      const start=port(left,1), end=port(right,-1);
      const around = offset => roundedTreePath([{x:start.x-offset,y:start.y},
        {x:start.x-offset,y:y-offset},{x:end.x+offset,y:y-offset},{x:end.x+offset,y:end.y}]);
      d=around(0);
      rails=[-2,2].map(around);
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
      {id:link.id,kind:'spouse',past:isDivorced(link),endReason:link.spouse_end_reason || null,d,rails,x,y,detour:!!interior.length,rail:interior.length ? undefined : rail});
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

function alignParentBranches(blocks, pairs, reverse) {
  const positions = new Map(blocks.map((block, index) => [block.id, index]));
  for (const [left, right] of pairs) {
    const a = positions.get(left), b = positions.get(right);
    if (a === undefined || b === undefined) continue;
    if (reverse ? a > b : a <= b || blocks[a].column || blocks[b].column) continue;
    // Preserve the order when both branches already connect to older
    // generations at distinct anchors. Otherwise a swap crosses those lines.
    if (!reverse && Number.isFinite(blocks[a].ideal) && Number.isFinite(blocks[b].ideal)
      && blocks[a].ideal !== blocks[b].ideal) continue;
    [blocks[b], blocks[a]] = [blocks[a], blocks[b]];
    positions.set(left, b);
    positions.set(right, a);
  }
}

// Order ancestral branches through recorded parent links. A shared ancestor
// keeps one node and receives the midpoint of its routes through the tree.
export function ancestorBranchOrder(people, relations, centerId) {
  const parentIds = new Map(people.map(person => [person.id, []]));
  const genders = new Map(people.map(person => [person.id, person.gender]));
  for (const link of relations) {
    if (link.relation_type === 'parent_child' && parentIds.has(link.person_a_id)) {
      parentIds.get(link.person_b_id)?.push(link.person_a_id);
    }
  }
  const positions = new Map();
  const ancestry = new Set();
  const visit = (id, left, right) => {
    if (ancestry.has(id)) return;
    const rank = (left + right) / 2;
    const previous = positions.get(id);
    if (previous && rank >= previous.min && rank <= previous.max) return;
    positions.set(id, { min: Math.min(previous?.min ?? rank, rank), max: Math.max(previous?.max ?? rank, rank) });
    ancestry.add(id);
    const parents = [...new Set(parentIds.get(id))];
    if (parents.length === 2 && genders.get(parents[0]) === 'male' && genders.get(parents[1]) === 'female') {
      parents.reverse();
    }
    const stride = (right - left) / parents.length;
    parents.forEach((parent, index) => visit(parent, left + index * stride, left + (index + 1) * stride));
    ancestry.delete(id);
  };
  if (parentIds.has(centerId)) visit(centerId, 0, 1);
  return new Map([...positions].map(([id, { min, max }]) => [id, (min + max) / 2]));
}

// Reserve the full horizontal span of each exclusive ancestral branch.
// Align a single continuing line to the person it passes through. Shared
// branches are left to the general layout so no ancestor gets duplicated.
function ancestorColumns(centerId, root, blocks, linksByChild, levels, gap, partnerIds) {
  if (!blocks.has(root(centerId))) return new Map();
  const origin = root(centerId);
  const incoming = new Map();
  const owners = new Map();
  for (const [id,block] of blocks) {
    if (block.rank === undefined) continue;
    const branches = new Map();
    for (const [index,person] of block.members.entries()) {
      if (id === origin && person.id !== centerId && !partnerIds.has(person.id)) continue;
      for (const link of linksByChild.get(person.id)) {
        const parent = root(link.person_a_id);
        if (levels.get(parent) >= levels.get(id) || blocks.get(parent).rank === undefined) continue;
        if (!branches.has(parent)) branches.set(parent,new Set());
        branches.get(parent).add(block.offsets[index]+TREE_NODE_WIDTH/2);
        if (!owners.has(parent)) owners.set(parent,new Set());
        owners.get(parent).add(id);
      }
    }
    incoming.set(id,branches);
  }

  const result = new Map();
  const span = (id, inheritedPivot) => {
    const block = blocks.get(id);
    const branches = [...(incoming.get(id) || [])].filter(([parent]) => owners.get(parent).size === 1)
      .map(([parent,ports]) => ({ id:parent, target:[...ports].reduce((sum,x) => sum+x,0)/ports.size,
        isPartnerBranch:id === origin && partnerIds.size > 0 && !ports.has(centerOffset) }))
      .sort((a,b) => a.target-b.target || blocks.get(a.id).rank-blocks.get(b.id).rank);
    const tied = branches.length && branches.every(branch => branch.target===branches[0].target);
    const pivot = tied ? branches[0].target : branches.length ? block.width/2
      : Math.min(block.width-TREE_NODE_WIDTH/2,Math.max(TREE_NODE_WIDTH/2,inheritedPivot));
    const children = [];
    for (const branch of branches) {
      const child = span(branch.id,branch.target);
      child.isPartnerBranch = branch.isPartnerBranch;
      const desired = branch.target-pivot;
      let leftLimit = -Infinity;
      for (const previous of children) {
        if (child.isPartnerBranch || previous.isPartnerBranch) {
          // A shorter partner branch can fit beside the main family without
          // reserving space for older generations that it never reaches.
          for (const [generation,{ left }] of child.rows) {
            const occupied = previous.rows.get(generation);
            if (occupied) leftLimit = Math.max(leftLimit,previous.x+occupied.right+gap-left);
          }
        } else {
          leftLimit = Math.max(leftLimit,previous.x+previous.right+gap-child.left);
        }
      }
      child.x = Math.max(desired,leftLimit);
      children.push(child);
    }
    if (children.length > 1) {
      const first = children[0], last = children.at(-1);
      const shift = (branches[0].target+branches.at(-1).target)/2-pivot
        -(first.x+first.left+last.x+last.right)/2;
      for (const child of children) child.x += shift;
    }
    const rows = new Map([[levels.get(id),{ left:-pivot,right:block.width-pivot }]]);
    for (const child of children) for (const [generation,bounds] of child.rows) {
      const row = rows.get(generation);
      rows.set(generation,{ left:Math.min(row?.left ?? Infinity,child.x+bounds.left),
        right:Math.max(row?.right ?? -Infinity,child.x+bounds.right) });
    }
    return { id,pivot,children,rows,left:Math.min(...[...rows.values()].map(row => row.left)),
      right:Math.max(...[...rows.values()].map(row => row.right)) };
  };
  const place = (branch,x) => {
    result.set(branch.id,x-branch.pivot);
    for (const child of branch.children) place(child,x+child.x);
  };
  const center = blocks.get(origin);
  const centerOffset = center.offsets[center.members.findIndex(person => person.id===centerId)]+TREE_NODE_WIDTH/2;
  place(span(origin,centerOffset),0);
  return result;
}

// Order siblings from youngest to oldest across the row. Use the person
// in each family, including when that person moves with a spouse.
function orderKnownSiblings(blocks) {
  const families = new Map();
  for (const block of blocks) for (const [person,family] of block.siblingFamilies) {
    if (!families.has(family)) families.set(family,[]);
    families.get(family).push({person,block});
  }
  const compare = (a,b) => {
    for (const field of ['birth_year','birth_month','birth_day']) {
      const first = Number(a[field]), second = Number(b[field]);
      if (!first || !second) return 0;
      if (first !== second) return first-second;
    }
    return 0;
  };
  const before = new Map(blocks.map(block => [block,new Set()]));
  for (const siblings of families.values()) {
    for (const older of siblings) {
      for (const younger of siblings) {
        if (younger === older || older.block === younger.block) continue;
        if (compare(older.person,younger.person)<0) before.get(older.block).add(younger.block);
      }
    }
  }
  const neighbors = new Map(blocks.map(block => [block,new Set(before.get(block))]));
  for (const [block,predecessors] of before) {
    for (const younger of predecessors) neighbors.get(younger).add(block);
  }
  const visited = new Set();
  for (const block of blocks.slice()) {
    if (visited.has(block) || !neighbors.get(block).size) continue;
    const related = new Set([block]);
    for (const member of related) for (const other of neighbors.get(member)) related.add(other);
    for (const member of related) visited.add(member);
    const slots = blocks.flatMap((member,index) => related.has(member) ? [index] : []);
    const remaining = new Set(slots.map(index => blocks[index]));
    for (const index of slots) {
      // Use only related slots. Unrelated and undated people keep their places.
      const next = [...remaining].find(member => [...before.get(member)].every(other => !remaining.has(other)));
      // Opposite sibling orders can be impossible when two sibling pairs marry.
      // In that case preserve the remaining spouse blocks and their relative order.
      const placed = next ?? remaining.values().next().value;
      blocks[index] = placed;
      remaining.delete(placed);
    }
  }
}

function groupInterleavedSiblings(blocks) {
  const familySpans = order => {
    const spans = new Map();
    order.forEach((block,index) => {
      for (const family of block.families) {
        const span = spans.get(family);
        spans.set(family,span ? [span[0],index] : [index,index]);
      }
    });
    return [...spans.values()].filter(([first,last]) => first < last);
  };
  const interleavings = order => {
    const spans = familySpans(order);
    return spans.reduce((count,[left,right]) => count + spans.filter(([start,end]) =>
      left < start && start < right && right < end).length,0);
  };
  let count = interleavings(blocks);
  if (!count) return;
  for (const person of blocks.slice()) {
    if (!count) break;
    if (person.column || person.members.length!==1 || !person.family) continue;
    const index = blocks.indexOf(person);
    const siblings = blocks.filter(block => block.families.has(person.family));
    const siblingIndex = siblings.indexOf(person);
    for (const [sibling,after] of [[siblings[siblingIndex-1],1],[siblings[siblingIndex+1],0]]) {
      if (!sibling) continue;
      const candidate = blocks.filter(block => block !== person);
      const destination = candidate.indexOf(sibling)+after;
      if (destination === index || candidate.slice(Math.min(index,destination),Math.max(index,destination))
        .some(block => block.column)) continue;
      candidate.splice(destination,0,person);
      const crossings = interleavings(candidate);
      if (crossings >= count) continue;
      blocks.splice(0,blocks.length,...candidate);
      count = crossings;
      break;
    }
  }
}

// Place the relatives of each partner outside that couple, preserving the
// existing order within each family and the slots of unrelated people.
function separateCouplesSiblings(blocks, currentCouples, side) {
  let changed = false;
  for (const couple of blocks.slice()) {
    if (couple.members.length !== 2 || couple.families.size !== 2
      || !currentCouples.has(pairKey(...couple.members.map(person => person.id)))) continue;
    const [leftFamily,rightFamily] = couple.families;
    const left = side === 'right' ? [] : blocks.filter(block => !block.column && block.family === leftFamily);
    const right = side === 'left' ? [] : blocks.filter(block => !block.column && block.family === rightFamily);
    if ((side !== 'right' && !left.length) || (side !== 'left' && !right.length)) continue;
    const ordered = [...left,couple,...right];
    const moved = new Set(ordered);
    const indices = blocks.flatMap((block,index) => moved.has(block) ? [index] : []);
    const span = blocks.slice(indices[0],indices.at(-1)+1);
    if (span.some(block => !moved.has(block) && (block.column
      || (left.length && block.families.has(leftFamily)) || (right.length && block.families.has(rightFamily))))) continue;
    if (indices.every((index,i) => blocks[index] === ordered[i])) continue;
    indices.forEach((index,i) => { blocks[index] = ordered[i]; });
    changed = true;
  }
  return changed;
}

// Two siblings can surround an independent couple without any paths crossing.
// Slide only intact, parentless blocks past a run of single siblings. Couples
// with links on both sides and children with adoption links stay anchored.
export function siblingGaps(blocks, move=false) {
  let gaps=0;
  const single=(b,f)=>b?.members.length===1 && b.family===f;
  for(let i=1;i<blocks.length-1;i++){
    if(blocks[i].families.size) continue;
    let j=i+1;
    while(j<blocks.length && !blocks[j].families.size) j++;
    if(j===blocks.length) break;
    const left=blocks[i-1],right=blocks[j];
    const family=left.siblingFamilies.get(left.members.at(-1));
    if(family && family===right.siblingFamilies.get(right.members[0])
        && JSON.parse(family).every(([,kind])=>kind==='biological')
        && (single(left,family)||single(right,family))){
      gaps+=j-i;
      if(move){
        let dest;
        if(single(left,family)){
          dest=i-1;
          while(dest>0 && single(blocks[dest-1],family)) dest--;
        }else{
          dest=j+1;
          while(dest<blocks.length && single(blocks[dest],family)) dest++;
          dest-=j-i;
        }
        const unrelated=blocks.splice(i,j-i);
        blocks.splice(dest,0,...unrelated);
      }
    }
    i=j-1;
  }
  return gaps;
}

const bridgeCount = plan => plan.paths.reduce((count,path) => count+(path.bridges?.length || 0),0);

// A whole tree has one geography. The selected person is the viewport
// target, not a reason to reorder older generations on every click.
export function familyGenerationLevels(people,relations,selfId,centerId) {
  if (!people.length) return new Map();
  const levels=buildTree(people,relations,{centerId:selfId || people[0].id,levelsOnly:true},true,new Map(),null);
  const offset=levels.get(centerId) || 0;
  for(const [id,value] of levels) levels.set(id,value-offset);
  return levels;
}

export function layoutTreeOverview(people, relations, { selfId,style,spacing,era,life,printGap } = {}) {
  const incoming = new Map(people.map(p => [p.id,new Set()]));
  for (const r of relations) {
    if (r.relation_type==='parent_child' && incoming.has(r.person_a_id))
      incoming.get(r.person_b_id)?.add(r.person_a_id);
  }
  // Bound the work even in large families. Try the owner and up to two
  // independent parent groups where several branches must be routed.
  const anchors = new Set([incoming.has(selfId) ? selfId : people[0]?.id]);
  const seen = new Set();
  for (const [id,parents] of [...incoming].sort((a,b) => b[1].size-a[1].size)) {
    if (people.length >= 120 || parents.size < 2 || anchors.size >= 3) break;
    const key = JSON.stringify([...parents].sort());
    if (seen.has(key)) continue;
    seen.add(key);
    anchors.add(id);
  }
  let best, score;
  for (const centerId of anchors) {
    const plan = layoutWholeFamily(people,relations,{ centerId,layoutMode:'whole',style,spacing,era,life,printGap,
      branchOrder:ancestorBranchOrder(people,relations,centerId) });
    const rank = [plan.paths.filter(p => p.detour && !p.past).length,bridgeCount(plan),
      plan.shortBends || 0,plan.width];
    if (!best || rank.some((value,i) => value<score[i] && rank.slice(0,i).every((n,j)=>n===score[j]))) {
      best=plan;
      score=rank;
    }
    if (!score[0] && !score[1] && !score[2]) break;
  }
  return best;
}

export function centerTreeOverview(plan,centerId) {
  const level = plan.nodes.find(n => n.person.id===centerId)?.generation;
  if (!level) return plan;
  return { ...plan,nodes:plan.nodes.map(n => ({ ...n,generation:n.generation-level })) };
}

// A single, deterministic geometry plan drives the screen and A4 print.
// Rank complete partner units from their children's positions. A shared
// ancestor has one slot, even when reached via several children or adoptions.
function familyOrders(plan,relations,mode) {
  const blocks=new Map(),rows=new Map(),xx=new Map(plan.nodes.map(n=>[n.person.id,n.x]));
  for(const node of plan.nodes) {
    const id=node.person.id;
    const unit={ids:[id],children:new Set(),row:node.generation,x:node.x};
    blocks.set(id,unit);
  }
  for(const [a,b] of plan.partnerPairs){
    const u=blocks.get(a),v=blocks.get(b);
    if(!u||!v||u===v||u.row!==v.row)continue;
    u.ids.push(...v.ids);
    u.x=Math.min(u.x,v.x);
    for(const id of v.ids) blocks.set(id,u);
  }
  const incoming=new Map();
  for(const r of relations) {
    if(r.relation_type!=='parent_child')continue;
    const u=blocks.get(r.person_a_id),child=r.person_b_id;
    if(!u || !blocks.has(child) || u.row>=blocks.get(child).row)continue;
    u.children.add(child);
    if(!incoming.has(child))incoming.set(child,new Set());
    incoming.get(child).add(u);
  }
  for(const u of new Set(blocks.values())){
    if(!rows.has(u.row))rows.set(u.row,[]);
    rows.get(u.row).push(u);
  }
  const swaps=[null];
  for(const parents of incoming.values())if(parents.size===2){
    const [a,b]=parents;
    if(a.row===b.row && swaps.length<5)swaps.push([a,b]);
  }
  const trials=[];
  for(const swap of swaps) for(const side of [0,1,-1]){
    if(!swap && mode==='whole')continue;
    const rank=new Map();
    const moving=new Set(swap||[]);
    for(const [,row] of [...rows].sort(([a],[b])=>b-a)){
      const ordered=row.slice().sort((a,b)=>a.x-b.x);
      const slots=[],units=[];
      for(const [i,u] of ordered.entries()){
        const xs=[...u.children].map(id=>rank.get(id)).filter(Number.isFinite);
        if(!xs.length)continue;
        const min=Math.min(...xs),max=Math.max(...xs);
        if(mode==='whole' && ![...u.children].some(id=>moving.has(blocks.get(id))))continue;
        moving.add(u);
        slots.push(i);
        units.push({u,score:(min+max+side*(max-min))/2});
      }
      units.sort((a,b)=>a.score-b.score);
      slots.forEach((i,j)=>ordered[i]=units[j].u);
      if(swap && ordered.includes(swap[0])){
        const [i,j]=swap.map(u=>ordered.indexOf(u));
        [ordered[i],ordered[j]]=[ordered[j],ordered[i]];
      }
      let j=0;
      for(const u of ordered)for(const id of u.ids.sort((a,b)=>xx.get(a)-xx.get(b)))rank.set(id,j++);
    }
    trials.push(rank);
  }
  return trials;
}

// Move the married ends of two sibling groups together, then re-rank their
// ancestors bottom-up. Never separate an existing partnership or duplicate a person.
function* branchAlternatives(plan) {
  const links=plan.drawingJunctions, byChild=new Map(), mate=new Map();
  const ids=plan.nodes.slice().sort((a,b)=>a.x-b.x).map(n=>n.person.id);
  for(const [a,b] of plan.partnerPairs){
    mate.set(a,mate.has(a)?null:b);
    mate.set(b,mate.has(b)?null:a);
  }
  for(const j of links)for(const id of j.childIds)byChild.set(id,byChild.has(id)?null:j);
  let budget=8;
  for(const [a,b] of plan.partnerPairs){
    const A=byChild.get(a),B=byChild.get(b);
    if(!A||!B||A===B||A.childIds.size+B.childIds.size<3)continue;
    const group=j=>ids.filter(id=>j.childIds.has(id)||j.childIds.has(mate.get(id)));
    for(const [u,v,L,R] of [[a,b,A,B],[b,a,B,A]]){
      const left=group(L),right=group(R);
      const order=[...left.filter(id=>id!==u&&id!==v),u,v,...right.filter(id=>id!==u&&id!==v)];
      if(new Set(order).size!==order.length)continue;
      const row=plan.nodes.filter(n=>n.generation===plan.nodes.find(p=>p.person.id===u).generation).sort((x,y)=>x.x-y.x);
      const start=row.findIndex(n=>order.includes(n.person.id));
      if(!row.slice(start,start+order.length).every(n=>order.includes(n.person.id)) ||
         order.some(id=>mate.has(id)&&(!mate.get(id)||!order.includes(mate.get(id)))))continue;
      const x=new Map(plan.nodes.map(n=>[n.person.id,n.x]));
      order.forEach((id,i)=>x.set(id,row[start+i].x));
      yield {x,above:row[0].generation};
      if(!--budget)return;
    }
  }
}

// Least-squares fit to child centres with minimum separation. Pool conflicting
// neighbours instead of pushing every subsequent family to one side.
function fitBranches(plan,mode,alternative) {
  const minimum=TREE_NODE_WIDTH+22;
  const x=alternative?.x??new Map(plan.nodes.map(n=>[n.person.id,n.x]));
  const mate=new Map(),up=new Map(),down=new Map();
  for(const [a,b] of plan.partnerPairs){
    if(mate.has(a)||mate.has(b))return null;
    mate.set(a,b);mate.set(b,a);
  }
  for(const j of plan.drawingJunctions){
    for(const id of j.childIds)up.set(id,j);
    for(const id of j.parentIds)down.set(id,down.has(id)?null:j);
  }
  const stride=TREE_NODE_WIDTH+plan.metrics.personGap;
  const rows=new Map();
  for(const n of plan.nodes){
    if(!rows.has(n.generation))rows.set(n.generation,[]);
    rows.get(n.generation).push(n.person.id);
  }
  for(const [g,row] of [...rows].sort(([a],[b])=>b-a)){
    if(g>=(alternative?.above??0))continue;
    const units=[];
    row.sort((a,b)=>x.get(a)-x.get(b));
    for(let i=0;i<row.length;i++){
      const a=row[i],b=mate.get(a);
      if(b && row[++i]!==b)return null;
      const j=down.get(a);
      const targets=j?[...j.childIds].map(id=>x.get(id)): [];
      const width=b?Math.max(minimum,Math.min(TREE_NODE_WIDTH+FAMILY_GAP,x.get(b)-x.get(a))):0;
      let center=b?(x.get(a)+x.get(b))/2:x.get(a);
      if(targets.length && (!b||j===down.get(b))){
        const target=(Math.min(...targets)+Math.max(...targets))/2;
        if(j.singleEntry!=null)center=target+j.singleEntry-plan.nodes.find(n=>j.childIds.has(n.person.id)).x-TREE_NODE_WIDTH/2;
        else if(targets.length===1||alternative)center=target;
        else center+=.25*(target-center);
      }
      units.push({a,b,width,center,weight:targets.length===1?4:1});
    }
    if(alternative&&g<alternative.above){
      // Retain satellite siblings alongside the unit carrying their descendants.
      const score=u=>{
        if(down.has(u.a))return u.center;
        const anchor=units.find(v=>down.has(v.a)&&up.has(u.a)&&[v.a,v.b].some(id=>up.get(id)===up.get(u.a)));
        return anchor?.center??u.center;
      };
      units.sort((a,b)=>score(a)-score(b));
    }
    const pools=[];
    let offset=0,prev;
    for(const u of units){
      const sibling=prev&&up.get(u.a)&&up.get(u.a)===up.get(prev.b||prev.a);
      if(prev){
        const a=down.get(prev.a),b=down.get(u.a);
        const inLaws=a?.childIds.size===1&&b?.childIds.size===1&&b.childIds.has(mate.get([...a.childIds][0]));
        offset+=prev.width+(sibling?stride:inLaws?Math.max(minimum,Math.min(178,Math.abs(u.center-prev.center)+66-(prev.width+u.width)/2)):stride+22);
      }
      u.offset=offset;
      prev=u;
      const p={sum:(u.center-offset-u.width/2)*u.weight,w:u.weight,items:[u]};
      while(pools.length && pools.at(-1).sum/pools.at(-1).w>p.sum/p.w){
        const q=pools.pop();p.sum+=q.sum;p.w+=q.w;p.items.push(...q.items);
      }
      pools.push(p);
    }
    let floor=-Infinity;
    for(const p of pools){
      const anchor=p.items.find(v=>down.get(v.a)?.singleEntry!=null)??p.items.find(v=>v.weight===4);
      for(const u of p.items.slice().reverse()){
        const left=Math.max(floor,(anchor?anchor.center-anchor.width/2-anchor.offset:p.sum/p.w)+u.offset);
        floor=left+u.width+minimum;
        x.set(u.a,left);
        if(u.b)x.set(u.b,left+u.width);
      }
    }
    for(const u of units.slice().sort((a,b)=>Number(down.get(b.a)?.singleEntry!=null)-Number(down.get(a.a)?.singleEntry!=null))){
      if(u.weight!==4)continue;
      const i=units.indexOf(u),last=units[i-1],next=units[i+1];
      const left=u.center-u.width/2;
      if((last&&left-x.get(last.b||last.a)<minimum-.001)||(next&&x.get(next.a)-left-u.width<minimum-.001)){
        const delta=x.get(u.a)-left;
        if(Math.abs(delta)>=65||Math.abs(delta)<.001)continue;
        const shift=Math.sign(delta)*66-delta;
        if(shift>0&&next&&x.get(next.a)-x.get(u.b||u.a)-shift<minimum)continue;
        if(shift<0&&last&&x.get(u.a)-x.get(last.b||last.a)+shift<minimum)continue;
        x.set(u.a,x.get(u.a)+shift);if(u.b)x.set(u.b,x.get(u.b)+shift);
        continue;
      }
      x.set(u.a,left);if(u.b)x.set(u.b,left+u.width);
    }
    // Revisit outside columns after neighbours have settled.
    for(const direction of [1,-1])for(let i=direction===1?units.length-1:0;units[i];i-=direction){
      const u=units[i];
      if(u.b||u.weight!==4)continue;
      const left=units[i-1],right=units[i+1];
      if((!left||u.center-x.get(left.b||left.a)>=minimum)&&(!right||x.get(right.a)-u.center>=minimum))x.set(u.a,u.center);
    }
  }
  // In the ancestor view, when a couple has two independent single-parent
  // columns, use their free margin to line up both stems as a pair.
  if(mode==='lineage')for(const row of rows.values()){
    row.sort((a,b)=>x.get(a)-x.get(b));
    for(const [i,a] of row.entries()){
      const b=mate.get(a);
      if(!b||row[i+1]!==b)continue;
      const parents=[up.get(a),up.get(b)];
      if(!parents.every(j=>j?.parentIds.length===1&&j.childIds.size===1))continue;
      const [left,right]=parents.map(j=>x.get(j.parentIds[0]));
      if(right-left<minimum||right-left>180)continue;
      if((i&&left-x.get(row[i-1])<minimum)||(row[i+2]&&x.get(row[i+2])-right<minimum))continue;
      x.set(a,left);x.set(b,right);
    }
  }
  return x;
}

function losesStraightChain(base,trial) {
  const childByParent=new Map();
  for(const j of base.drawingJunctions)if(j.parentIds.length===1 && j.childIds.size===1 && Math.abs(j.right-j.left)<.001)
    childByParent.set(j.parentIds[0],[...j.childIds][0]);
  const positions=new Map(trial.nodes.map(n=>[n.person.id,n.x]));
  return [...childByParent].some(([a,b])=>Math.abs(positions.get(a)-positions.get(b))>.001);
}

// Keep a clear strip over a couple whose family starts below the neighbouring
// families. Join only single-child columns, leaving sibling rails flexible.
function separatedColumns(plan,clearance) {
  const minimum=TREE_NODE_WIDTH+22;
  const rows=new Map(),byId=new Map(),mates=new Map(),incoming=new Map();
  for(const [a,b] of plan.partnerPairs){
    for(const [id,other] of [[a,b],[b,a]])mates.set(id,mates.has(id)?null:other);
  }
  for(const j of plan.drawingJunctions)for(const id of j.childIds){
    incoming.set(id,incoming.has(id)?null:j);
  }
  for(const n of plan.nodes){
    if(!rows.has(n.generation))rows.set(n.generation,[]);
    rows.get(n.generation).push(n);
  }
  const levels=[...rows.keys()].sort((a,b)=>a-b);
  const units=[];
  for(const level of levels){
    const row=rows.get(level).sort((a,b)=>a.x-b.x),groups=[];
    for(let i=0;i<row.length;i++){
      const n=row[i],id=n.person.id;
      const next=row[i+1];
      const paired=next&&mates.get(id)===next.person.id&&mates.get(next.person.id)===id;
      const end=paired?row[++i]:n;
      const u={level,ids:paired?[id,end.person.id]:[id],x:(n.x+end.x)/2,half:(end.x-n.x)/2,children:[]};
      groups.push(u);units.push(u);
      for(const key of u.ids)byId.set(key,u);
    }
    rows.set(level,groups);
  }
  const offset=(u,id)=>u.ids[0]===id?-u.half:u.half;
  const sole=id=>{
    const j=incoming.get(id);
    if(!j||j.childIds.size!==1||j.kind==='adoptive'||j.adopted?.has(id))return null;
    const u=byId.get(j.parentIds[0]);
    return u && u.ids.length===j.parentIds.length&&j.parentIds.every(p=>byId.get(p)===u)?u:null;
  };
  for(const u of units)for(const id of u.ids){
    const parent=sole(id);
    if(!parent||parent.level+1!==u.level)continue;
    // A lone descendant keeps the midpoint even if both parents have two parents.
    const crowded=u.ids.length===2&&u.ids.every(key=>sole(key)?.ids.length===2)&&
      rows.get(u.level+1)?.length===1;
    const mixed=u.ids.some(key=>incoming.get(key)===null);
    if((mixed||crowded)&&Math.abs(parent.x-(u.x+offset(u,id)))>=.01)continue;
    parent.children.push(id);
  }
  // Upstream families need space for both inner names. Make that allowance
  // before fastening the two single-child stems to the marriage below.
  for(const u of units){
    if(u.ids.length!==2)continue;
    const [left,right]=u.ids.map(sole);
    if(!left||!right||left===right||left.x>=right.x||left.level!==right.level)continue;
    const required=left.half+right.half+minimum;
    if(required<=minimum*1.75)u.half=Math.max(u.half,required/2);
    const row=rows.get(u.level);
    // A couple at the edge can use the empty ends of a long sibling rail.
    if((row.at(-1)===u&&left.x>u.x+u.half)||(row[0]===u&&right.x<u.x-u.half)){
      u.x=(left.x+right.x)/2;
      u.half=Math.max(u.half,Math.min(minimum*.92,(right.x-left.x)/2));
    }
  }
  for(const u of units.slice().reverse()){
    const child=u.children.length===1&&u.children[0],below=child&&byId.get(child);
    // Consecutive couples already stacked in the same two columns move together.
    const stacked=below&&u.ids.length===2&&below.ids.length===2&&
      Math.abs(u.x-below.x)<.001&&Math.abs(u.half-below.half)<.001;
    const follow=below&&(u.ids.length===1||u.ids.every(id=>!incoming.has(id)));
    u.root=stacked||follow?below.root:u;
    u.dx=stacked?below.dx:follow?below.dx+offset(below,child):0;
  }
  const fixed=new Set();
  for(const j of plan.drawingJunctions)if(j.singleEntry!=null&&Math.abs(j.originX-j.singleEntry)<.01){
    for(const id of [...j.parentIds,...j.childIds])fixed.add(byId.get(id).root);
  }
  const rules=[];
  function separate(a,b,gap){
    const distance=a.dx-b.dx+a.half+b.half+gap;
    if(a.root===b.root)return distance<.001;
    rules.push({l:a.root,r:b.root,distance});
    return true;
  }
  for(const [level,row] of rows){
    for(let i=1;i<row.length;i++)if(!separate(row[i-1],row[i],minimum))return null;
    const above=rows.get(level-1);
    if(!above)continue;
    for(const u of row){
      if(u.ids.length!==2||u.ids.some(id=>incoming.has(id)))continue;
      for(const v of above){
        const child=v.children.length===1?byId.get(v.children[0]):null;
        const left=(child??v).x<u.x;
        if(!separate(left?v:u,left?u:v,clearance))return null;
      }
    }
  }
  // Project onto the separation constraints. Incompatible orders (including
  // intertwined ancestors) retain the previously routed plan.
  for(let pass=0;pass<100;pass++){
    let error=0;
    for(const {l,r,distance} of rules){
      const gap=l.x+distance-r.x;
      if(gap<=.00001)continue;
      error=Math.max(error,gap);
      if(fixed.has(l)&&fixed.has(r))return null;
      if(fixed.has(l))r.x+=gap;
      else if(fixed.has(r))l.x-=gap;
      else {l.x-=gap/2;r.x+=gap/2;}
    }
    if(error<.0001)break;
    if(pass===99)return null;
  }
  // If a free column remains slightly off axis, slide its entire chain.
  const move=(root,dx)=>{
    if(fixed.has(root)||rules.some(({l,r,distance})=>
      (l===root||r===root)&&l.x+distance+(l===root?dx:-dx)>r.x+.001))return false;
    root.x+=dx;
    return true;
  };
  for(const j of [...plan.drawingJunctions].sort((a,b)=>a.y-b.y)){
    if(j.childIds.size!==1)continue;
    const id=[...j.childIds][0],parent=sole(id),child=byId.get(id);
    if(!parent||parent.root===child.root)continue;
    const dx=parent.root.x+parent.dx-child.root.x-child.dx-offset(child,id);
    if(child.ids.length===1&&rows.get(child.level).length===1&&child.root===child)move(child,dx);
    else if(Math.abs(dx)>.001&&Math.abs(dx)<65&&!move(parent.root,-dx))move(child.root,dx);
  }
  const refined=new Map();
  for(const u of units)for(const id of u.ids)
    refined.set(id,u.root.x+u.dx+offset(u,id));
  return refined;
}

export function layoutWholeFamily(people, relations, options = {}) {
  // Large charts still route every link (including adoptive paths and
  // collisions), but skip the iterative cosmetic alternatives.
  if (people.length >= 120) {
    const {placement,siblingGapCount,...result}=buildTree(people,relations,options,true,new Map(),{side:'both'});
    return result;
  }
  const candidate = preferCurrent => {
    let placement = {side:'both'};
    let best = buildTree(people,relations,options,preferCurrent,new Map(),placement);
    if (best.reorderedFamilies) {
      const original = buildTree(people,relations,options,preferCurrent,new Map(),null);
      if (bridgeCount(original) < bridgeCount(best)) {
        best = original;
        placement = null;
      }
    }
    if (options.layoutMode) {
      // Use the same alternatives in each view. A tie keeps the existing order.
      let crossings = bridgeCount(best);
      for (const candidate of [{side:'left'},{side:'right'},
        {side:'both',boundary:true},{side:'left',boundary:true},{side:'right',boundary:true}]) {
        if (!crossings) break;
        const next = buildTree(people,relations,options,preferCurrent,new Map(),candidate);
        const count = bridgeCount(next);
        if (next.reorderedFamilies && count < crossings) {
          best = next;
          placement = candidate;
          crossings = count;
        }
      }
      if (crossings) {
        const rows = new Set(best.paths.filter(path => path.bridges?.length)
          .map(path => Number(path.id.match(/\|(-?\d+)(?=:|$)/)?.[1])-1));
        // A married child can have older siblings on the far side of the
        // couple. Try flipping the two independent parent branches above
        // that row while keeping the couple and sibling order below.
        const next = buildTree(people,relations,options,preferCurrent,new Map(),{...placement,reverseRows:rows});
        if (bridgeCount(next) < crossings) { best = next; placement={...placement,reverseRows:rows}; }
      }
    }
    if (options.layoutMode==='whole') {
      const compact=buildTree(people,relations,options,preferCurrent,new Map(),{...placement,compact:true});
      if (bridgeCount(compact)<=bridgeCount(best) && compact.shortBends<=best.shortBends) best=compact;
      // Route again before accepting a reordering or narrowing the whitespace.
      // Fallback to the old layout if it creates new bends or crossings.
      const balanced=buildTree(people,relations,options,preferCurrent,new Map(),
        {...placement,compact:true,balance:true});
      if (balanced.shortBends<=best.shortBends && (bridgeCount(balanced)<bridgeCount(best)
        || (bridgeCount(balanced)===bridgeCount(best) && balanced.width<best.width))) best=balanced;
    }
    if (['lineage','whole'].includes(options.layoutMode) && bridgeCount(best)) {
      const seen=new Set();
      const baseline=best;
      for(const order of familyOrders(best,relations,options.layoutMode)){
        const signature=baseline.nodes.map(n=>order.get(n.person.id)).join(',');
        if(seen.has(signature))continue;
        seen.add(signature);
        let refined;
        if(options.layoutMode==='whole'){
          refined=new Map();
          for(const level of new Set(baseline.nodes.map(n=>n.generation))){
            const row=baseline.nodes.filter(n=>n.generation===level).sort((a,b)=>a.x-b.x);
            const slots=row.map(n=>n.x);
            row.sort((a,b)=>order.get(a.person.id)-order.get(b.person.id));
            row.forEach((n,i)=>refined.set(n.person.id,slots[i]));
          }
        }
        const trial=buildTree(people,relations,options,preferCurrent,new Map(),{...baseline.placement,order,refined});

        if(trial.siblingGapCount<=best.siblingGapCount+bridgeCount(best)-bridgeCount(trial) && bridgeCount(trial)<bridgeCount(best) && trial.shortBends<=best.shortBends
          && closeRails(trial).length<=closeRails(best).length && trial.width<=best.width*1.03
          && trial.paths.filter(p=>p.detour&&!p.past).length<=best.paths.filter(p=>p.detour&&!p.past).length)best=trial;
      }
    }
    if(best.siblingGapCount){
      const joined=buildTree(people,relations,options,preferCurrent,new Map(),
        {...best.placement,joinSiblings:true});
      const detours=p=>p.paths.filter(path=>path.detour && !path.past).length;
      if(joined.siblingGapCount<best.siblingGapCount && bridgeCount(joined)<=bridgeCount(best)
        && joined.shortBends<=best.shortBends && detours(joined)<=detours(best)) best=joined;
    }
    if (options.layoutMode) {
      const detours=p=>p.paths.filter(path=>path.detour && !path.past).length;
      for (let pass=0;pass<4;pass++) {
        const close=closeRails(best);
        let shift;
        for (const pair of close) {
          shift=railShift(best,pair);
          if (shift) break;
        }
        if (!shift) break;
        const shifts=[...(best.placement?.shifts??[]),shift];
        const next=buildTree(people,relations,options,preferCurrent,new Map(),{...best.placement,shifts});
        if (closeRails(next).length>=close.length || bridgeCount(next)>bridgeCount(best)
          || next.shortBends>best.shortBends || detours(next)>detours(best) || next.width>best.width+.01) break;
        best=next;
      }
    }
    if (options.layoutMode==='whole' && best.nodes.length>1) {
      const target=refineKinSpacing(best);
      const detours=p=>p.paths.filter(path=>path.detour && !path.past).length;
      for (const fraction of target ? [1,.5,.25] : []) {
        const refined=new Map(best.nodes.map(n=>[n.person.id,n.x+fraction*(target.get(n.person.id)-n.x)]));
        const next=buildTree(people,relations,options,preferCurrent,new Map(),{...best.placement,refined});
        if (bridgeCount(next)<=bridgeCount(best) && next.shortBends<=best.shortBends
          && closeRails(next).length<=closeRails(best).length && next.width<=best.width+.001
          && detours(next)<=detours(best)) {best=next;break;}
      }
    }
    // Use slack only after the original routing has passed its safety checks.
    if (options.layoutMode && !best.metrics.classic && best.nodes.length>1) {
      const refined=refineKinSpacing(best,true);
      if (refined) {
        const trial=buildTree(people,relations,options,preferCurrent,new Map(),{...best.placement,refined});
        const detours=p=>p.paths.filter(path=>path.detour && !path.past).length;
        if (bridgeCount(trial)<=bridgeCount(best) && trial.shortBends<=best.shortBends &&
            closeRails(trial).length<=closeRails(best).length && trial.width<=best.width*1.03 &&
            detours(trial)<=detours(best)) best=trial;
      }
    }
    // A single adoption should run straight from the middle of the union.
    // Slide the pair together only when both neighbouring gaps stay safe.
    if(options.layoutMode)for(const initial of best.drawingJunctions||[]){
      if(initial.singleEntry==null)continue;
      const j=best.drawingJunctions.find(v=>v.singleEntry!=null && v.childIds.has([...initial.childIds][0]) && v.parentIds.every(id=>initial.parentIds.includes(id)));
      if(!j)continue;
      if(j.singleEntry==null || j.parentIds.length!==2)continue;
      const dx=j.singleEntry-j.originX;
      if(Math.abs(dx)<.01 || Math.abs(dx)>TREE_NODE_WIDTH*1.5)continue;
      const pair=best.nodes.filter(n=>j.parentIds.includes(n.person.id));
      const refined=new Map(best.nodes.map(n=>[n.person.id,n.x]));
      const row=best.nodes.filter(n=>n.generation===pair[0].generation).sort((a,b)=>Math.sign(dx)*(a.x-b.x));
      const stride=TREE_NODE_WIDTH+best.metrics.personGap;
      let shift=0;
      for(const [i,n] of row.entries()){
        if(pair.includes(n))shift=dx;
        else if(i && shift){
          const prev=row[i-1];
          const partners=best.partnerPairs.some(ids=>ids.includes(n.person.id)&&ids.includes(prev.person.id));
          if(!partners)shift=Math.sign(dx)*Math.max(0,Math.abs(shift)-Math.max(0,Math.abs(n.x-prev.x)-stride));
        }
        refined.set(n.person.id,n.x+shift);
      }
      const trial=buildTree(people,relations,options,preferCurrent,new Map(),{...best.placement,refined});
      if(bridgeCount(trial)<=bridgeCount(best) && closeRails(trial).length<=closeRails(best).length
        && trial.shortBends<=best.shortBends && trial.width<=best.width*1.02)best=trial;
    }
    if(['whole','lineage'].includes(options.layoutMode) && !best.metrics.classic && best.metrics.personGap<54 && best.nodes.length>2){
      const base=best;
      const cost=p=>p.drawingJunctions.reduce((s,j)=>s+j.right-j.left,0)+p.width*.4;
      for(const alt of [null,...(bridgeCount(base)?branchAlternatives(base):[])]){
        const refined=fitBranches(base,options.layoutMode,alt);
        if(!refined)continue;
        const t=buildTree(people,relations,options,preferCurrent,new Map(),{...base.placement,refined});
        const detours=p=>p.paths.filter(l=>l.detour&&!l.past).length;
        if((bridgeCount(t)===bridgeCount(best)&&losesStraightChain(best,t))||bridgeCount(t)>bridgeCount(best)||t.shortBends>best.shortBends+Math.min(1,bridgeCount(best)-bridgeCount(t))||t.width>base.width*1.035||
           closeRails(t).length>closeRails(best).length||detours(t)>detours(best))continue;
        if(bridgeCount(t)<bridgeCount(best)||t.shortBends<best.shortBends||cost(t)<cost(best))best=t;
      }
    }
    if(['whole','lineage'].includes(options.layoutMode)&&!best.metrics.classic&&best.metrics.personGap<54&&best.nodes.length>2){
      const bends=p=>p.drawingJunctions.filter(j=>j.childIds.size===1 && j.right-j.left>5).length;
      for(const gap of [120,88,60]){
        const refined=separatedColumns(best,gap);
        if(!refined)continue;
        const t=buildTree(people,relations,options,preferCurrent,new Map(),{...best.placement,refined});
        const detours=p=>p.paths.filter(l=>l.detour&&!l.past).length;
        if(bends(t)>bends(best)||bridgeCount(t)>bridgeCount(best)||t.shortBends>best.shortBends||t.width>best.width*1.16||
           closeRails(t).length>closeRails(best).length||detours(t)>detours(best))continue;
        best=t;break;
      }
    }
    const {placement:usedPlacement,siblingGapCount,...result}=best;
    return result;
  };
  const preferred = candidate(Boolean(options.layoutMode));
  if (!preferred.reorderedPartners) return preferred;
  const alternative = candidate(false);
  const currentIds = new Set(relations.filter(link => link.relation_type === 'spouse' && !isPast(link))
    .map(link => link.id));
  const detours = plan => plan.paths.filter(path => path.detour && currentIds.has(path.id)).length;
  const difference = detours(preferred)-detours(alternative);
  if (difference) return difference < 0 ? preferred : alternative;
  return bridgeCount(preferred) <= bridgeCount(alternative) ? preferred : alternative;
}

// Two unrelated rails can almost touch even when the crossing count is zero.
// Measure the final ports, including the outside strokes of adopted children.
export function closeRails(plan) {
  const stride=TREE_NODE_WIDTH+plan.metrics.personGap;
  const pairs=[];
  const rails=plan.drawingJunctions;
  for (const a of rails) for (const b of rails) {
    if (a===b || Math.abs(a.y-b.y)>=PARENT_LANE_GAP || a.right>b.left) continue;
    if (b.left-a.right>=stride/4 || a.parentIds.some(id=>b.parentIds.includes(id))) continue;
    if ([...a.childIds].some(id=>b.childIds.has(id))) continue;
    pairs.push({a,b,gap:b.left-a.right});
  }
  return pairs.sort((u,v)=>u.gap-v.gap);
}

// Align one spouse with their parents. Only translate a closed descendant
// group: a second incoming lineage could pull another branch out of place.
export function railShift(plan,{a,b}) {
  const stride=TREE_NODE_WIDTH+plan.metrics.personGap;
  const nodes=new Map(plan.nodes.map(n=>[n.person.id,n]));
  const center=id=>nodes.get(id).x+TREE_NODE_WIDTH/2;
  for (const [l,r] of plan.partnerPairs) {
    const [left,right]=center(l)<center(r)?[l,r]:[r,l];
    if (!a.childIds.has(left) || !b.childIds.has(right) ||
        center(left)<Math.max(...[...a.childIds].map(center)) || center(right)>Math.min(...[...b.childIds].map(center))) continue;
    const ids=new Set([left,right]);
    for (const id of ids) {
      for (const j of plan.childJunctions) {
        if (j.parentIds.includes(id)) for (const child of j.childIds) ids.add(child);
      }
    }
    if (plan.partnerPairs.some(([u,v])=>ids.has(u)!==ids.has(v))) continue;
    if (plan.childJunctions.some(j=>[...j.childIds].some(c=>ids.has(c) &&
      (j.kind==='adoptive' || (c===left ? j!==a : c===right ? j!==b : !j.parentIds.every(p=>ids.has(p))))))) continue;
    const targets=[[right,b],[left,a]].sort(([u,r],[v,s])=>
      Math.abs(r.originX-center(u))-Math.abs(s.originX-center(v)));
    for (const [id,rail] of targets) {
      const dx=rail.originX-center(id);
      if (Math.abs(dx)<.01 || Math.abs(dx)>stride*2 || rail.originX!==rail.x) continue;
      const clear=plan.nodes.every(n=>!ids.has(n.person.id) || plan.nodes.every(m=>
        m.y!==n.y || ids.has(m.person.id) ||
        (m.x>n.x ? m.x-n.x-dx : n.x+dx-m.x)>=stride-.001));
      if (clear) return {ids,dx};
    }
  }
}

// Optimize only horizontal coordinates, in units of one person. Project each
// trial back onto the original row order and straight parent/child stems.
export function refineKinSpacing(plan,balance=false) {
  const stride=TREE_NODE_WIDTH+plan.metrics.personGap;
  const people=new Map(plan.nodes.map(n=>[n.person.id,{id:n.person.id,row:n.y,x:n.x/stride,start:n.x/stride}]));
  const get=id=>people.get(id);
  const order=(a,b)=>a.start-b.start;
  const rows=new Map();
  for (const p of people.values()) {
    if (!rows.has(p.row)) rows.set(p.row,[]);
    rows.get(p.row).push(p);
  }
  const goals=[],limits=[];
  const couples=new Set(plan.partnerPairs.flatMap(([a,b])=>[get(a),get(b)]));
  const siblings=plan.drawingJunctions.map(j=>new Set(j.childIds));
  function pitch(a,b) {
    if (couples.has(a) && plan.partnerPairs.some(pair=>pair.includes(a.id)&&pair.includes(b.id))) return 1;
    return siblings.some(set=>set.has(a.id)&&set.has(b.id)) ? 1.09 : 1.35;
  }
  // Each term is a signed distance between two points or midpoints.
  function add(nodes,weights,target,strength,hard=false) {
    const norm=weights.reduce((s,w)=>s+w*w,0);
    (hard?limits:goals).push({nodes,weights,target,strength,norm});
  }
  const width=(plan.width-TREE_NODE_WIDTH-48)/stride;
  const lo=24/stride;
  for (const row of rows.values()) {
    row.sort(order);
    // A fully packed run with a marriage joining two sibling groups already
    // reads as a single rhythmic row. Keep that exact pitch across the join.
    const packed=balance && row.length>=4 && row.every((p,i)=>!i ||
      (Math.abs(p.start-row[i-1].start-1)<.00001 && pitch(row[i-1],p)<1.3));
    for (let i=1;i<row.length;i++) {
      const a=row[i-1], b=row[i];
      if (packed) {b.packed=true;add([a,b],[-1,1],1,1,true);continue;}
      add([a,b],[-1,1],1,0,true);
      if (balance && b.start-a.start<1.55) add([a,b],[-1,1],pitch(a,b),.84);
    }
  }
  for (const [u,v] of plan.partnerPairs) {
    const [a,b]=[get(u),get(v)].sort(order);
    if (a.row===b.row && rows.get(a.row).indexOf(b)===rows.get(a.row).indexOf(a)+1)
      add([a,b],[-1,1],1,1,b.start-a.start<=1.001);
  }
  for (const j of plan.drawingJunctions) {
    const parents=j.parentIds.map(get), kids=[...j.childIds].map(get).sort(order);
    if (!kids.length || kids.some(c=>c.row!==kids[0].row)) continue;
    const weights=parents.map(()=>1/parents.length);
    const origin=parents.reduce((s,p)=>s+p.start/parents.length,0);
    const aligned=kids.find(k=>Math.abs(k.start-origin)<.001);
    if (!aligned && Math.abs(origin-(kids[0].start+kids.at(-1).start)/2)<.001) add([...parents,kids[0],kids.at(-1)],[...weights,-.5,-.5],0,1,true);
    if (aligned) add([...parents,aligned],[...weights,-1],0,1,true);
    if (balance && kids.length===1 && !aligned) add([...parents,kids[0]],[...weights,-1],0,.9);
    if (kids.length>1) {
      add([...parents,kids[0],kids.at(-1)],[...weights,-.5,-.5],0,balance ? .55 : .22);
      for (let i=1;i<kids.length;i++) {
        const steps=rows.get(kids[i].row).indexOf(kids[i])-rows.get(kids[i].row).indexOf(kids[i-1]);
        add([kids[i-1],kids[i]],[-1,1],balance && steps===1?1.09:steps,.65,!balance && kids[i].start-kids[i-1].start<=steps+.001);
      }
    }
  }
  function project(terms,rate) {
    let worst=0;
    for (const {nodes,weights,target,strength,norm} of terms) {
      let error=-target;
      for (let i=0;i<nodes.length;i++) error+=weights[i]*nodes[i].x;
      if (!strength && error>=0) continue;
      worst=Math.max(worst,Math.abs(error));
      const delta=rate*error*(strength||1)/norm;
      for (let i=0;i<nodes.length;i++) nodes[i].x-=weights[i]*delta;
    }
    return worst;
  }
  for (let step=0;step<700;step++) {
    if (step<25) project(goals,.32);
    for (const p of people.values()) p.x=Math.max(lo,p.start-2,Math.min(lo+width*(balance?1.025:1),p.start+2,p.x));
    if (project(limits,1)<1e-9 && step>=25) break;
  }
  // Reject a trial if tightly packed rows prevented convergence.
  for (const row of rows.values()) {
    if (row.some((p,i)=>!Number.isFinite(p.x) || (i && (p.x-row[i-1].x<1-1e-6 || (p.packed && Math.abs(p.x-row[i-1].x-1)>1e-7))))) return null;
  }
  return new Map([...people].map(([id,p])=>[id,Math.round(p.x*stride*10000)/10000]));
}

function buildTree(people, relations, options, preferCurrent, rowPadding, placement) {
  const { centerId, generations, layoutMode, style, spacing, era, allRelations } = options;
  let { branchOrder } = options;
  const metrics = familyTreeMetrics(style,spacing);
  if (style==='photo' && options.printGap) metrics.rowHeight+=options.printGap;
  if (layoutMode === 'whole' && people.length > 24) {
    metrics.columnGap = metrics.classic ? 48 : 56;
    metrics.personGap = metrics.classic ? 16 : 22;
  }
  if (options.life?.showUnion!==false && relations.some(r=>r.union_order_a || r.union_order_b)) {
    metrics.personGap=Math.max(metrics.personGap,54);
    metrics.familyGap=Math.max(metrics.familyGap,64);
    metrics.columnGap=Math.max(metrics.columnGap,72);
  }
  const { classic, rowHeight, height:nodeHeight, middle, radius, stem, personGap, familyGap, columnGap } = metrics;
  if (!people.length) return { width:0, height:0, nodes:[], paths:[], childJunctions:[], adoptiveRoutes:[], metrics };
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
  const linksByChild = new Map(people.map(person => [person.id, []]));
  for (const link of parents) linksByChild.get(link.person_b_id).push(link);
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
    const pairs = spouseParentPairs(linksByChild.get(child.id),marriages)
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
  let reorderedPartners = false;
  for (const [id,members] of groups) {
    const ordered = arrangePartners(members,marriages,sharedPairs,preferCurrent);
    if (preferCurrent && members.length>2) {
      const old = arrangePartners(members,marriages,sharedPairs,false);
      reorderedPartners ||= ordered.some((person,index) => person!==old[index]);
    }
    groups.set(id,ordered);
  }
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
  if (options.levelsOnly) return new Map(people.map(p => [p.id,level.get(root(p.id))]));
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
  const classicRowBottoms = new Map();
  const partnerIds = new Set();
  if (['lineage','whole'].includes(layoutMode) && branchOrder && known.has(centerId)) {
    for (const link of marriages) {
      if (link.person_a_id === centerId) partnerIds.add(link.person_b_id);
      if (link.person_b_id === centerId) partnerIds.add(link.person_a_id);
    }
    if (partnerIds.size) {
      const members = groups.get(root(centerId));
      const centerIndex = members.findIndex(person => person.id === centerId);
      branchOrder = new Map(branchOrder);
      members.forEach((partner,index) => {
        if (!partnerIds.has(partner.id)) return;
        for (const [id,rank] of ancestorBranchOrder(people,parents,partner.id)) {
          if (!branchOrder.has(id)) branchOrder.set(id,rank+2*(index-centerIndex));
        }
      });
    }
  }
  const familyBlocks = new Map([...groups].map(([id,members]) => {
    const baseStride=TREE_NODE_WIDTH+personGap;
    // Widen only the interval where two child anchors need room:
    // one at the couple midpoint and one beneath a parent.
    const offsets=[0];
    for (let i=1;i<members.length;i++) {
      const left=members[i-1].id, right=members[i].id;
      const needsRoom=(degrees.get(left)>=3 || degrees.get(right)>=3)
        && sharedPairs.has(pairKey(left,right)) && (soloParents.has(left)||soloParents.has(right));
      offsets.push(offsets[i-1]+baseStride*(needsRoom?2:1));
    }
    const ranked = members.map(person => branchOrder?.get(person.id)).filter(Number.isFinite);
    const heirs = members.filter(person => linksByChild.get(person.id).length);
    const siblingFamilies = new Map(heirs.map(person => [person,JSON.stringify(linksByChild.get(person.id)
      .map(link => [link.person_a_id,parentageKind(link)]).sort())]));
    const families = new Set(siblingFamilies.values());
    return [id,{id,members,offsets,width:offsets.at(-1)+TREE_NODE_WIDTH,families,siblingFamilies,
      rank:ranked.length ? ranked.reduce((sum, rank) => sum + rank, 0)/ranked.length : undefined,
      family:heirs.length===1 ? families.values().next().value : null}];
  }));
  const columns = branchOrder && layoutMode !== 'focus'
    ? ancestorColumns(centerId,root,familyBlocks,linksByChild,level,columnGap,partnerIds) : new Map();
  const currentCouples = new Set(marriages.filter(link => !isPast(link)).map(link => pairKey(link.person_a_id,link.person_b_id)));
  let reorderedFamilies = false, siblingGapCount=0;
  let rowY=24;
  let previousGeneration = null;
  for (const [generation,ids] of [...rows].sort(([a],[b]) => a-b)) {
    if (previousGeneration !== null) rowY += Math.max(0,generation-previousGeneration-1)*rowHeight;
    previousGeneration = generation;
    rowY += rowPadding.get(generation) || 0;
    const blocks = ids.map(id => {
      const block = familyBlocks.get(id);
      const { members, offsets } = block;
      const targets = [];
      members.forEach((p,i) => {
        const xs = linksByChild.get(p.id).filter(r => placed.has(r.person_a_id))
          .map(r => placed.get(r.person_a_id).x);
        if (xs.length) {
          const target=anchors.get(childPairs.get(p.id)) ?? xs.reduce((a,b)=>a+b,0)/xs.length;
          targets.push(target-offsets[i]);
        }
      });
      return { ...block, column:columns.has(id),
        ideal:columns.get(id) ?? (targets.length ? targets.reduce((a,b)=>a+b,0)/targets.length : Infinity) };
    }).sort((a,b) => a.ideal-b.ideal || order.get(a.members[0].id)-order.get(b.members[0].id));
    const reverseBranches = placement?.reverseRows?.has(generation);
    if (!reverseBranches) alignParentBranches(blocks,branchPairs,false);
    if (layoutMode) {
      if (!blocks.some(block => block.column) && layoutMode !== 'focus' && generation < (level.get(root(centerId)) ?? 0)) {
        const ancestrySlots = blocks.flatMap((block,index) => block.rank === undefined ? [] : [index]);
        const ranked = ancestrySlots.map(index => blocks[index]).sort((a,b) => a.rank-b.rank);
        ancestrySlots.forEach((index,i) => { blocks[index] = ranked[i]; });
      }
      if (reverseBranches) alignParentBranches(blocks,branchPairs,true);
      groupInterleavedSiblings(blocks);
      if (placement?.side && !placement.boundary && separateCouplesSiblings(blocks,currentCouples,placement.side)) reorderedFamilies = true;
      orderKnownSiblings(blocks);
      // Only keep this alternative if rerouting actually removes a crossing.
      if (placement?.boundary && separateCouplesSiblings(blocks,currentCouples,placement.side)) reorderedFamilies = true;
      // A married sibling can enclose another whole family between
      // themselves and their siblings. Bring the pair to the near edge.
      if (placement?.compact) {
        for (const [i,b] of blocks.entries()) {
          if (b.members.length!==2) continue;
          const family=b.siblingFamilies.get(b.members[1]);
          if (!family) continue;
          const j=blocks.findIndex((v,k)=>k>i && v.families.has(family));
          if (j<=i+1 || blocks.slice(i+1,j).some(v=>[...v.families].some(f=>b.families.has(f)))) continue;
          blocks.splice(i,1);
          blocks.splice(j-1,0,b);
        }
      }
    }
    if(layoutMode && placement?.joinSiblings) siblingGaps(blocks,true);
    if(placement?.order){
      const ranks=placement.order;

      const ordered=blocks.slice().sort((a,b)=>ranks.get(a.members[0].id)-ranks.get(b.members[0].id));
      if(layoutMode==='lineage'){
        const loose=ordered.filter(b=>!b.column && b.rank!==undefined);
        for(const b of loose){
          const next=ordered.slice(ordered.indexOf(b)+1).find(v=>v.column);
          blocks.splice(blocks.indexOf(b),1);
          blocks.splice(next?blocks.indexOf(next):blocks.length,0,b);
          if(next)b.ideal=next.ideal;
        }
      }else blocks.splice(0,blocks.length,...ordered);
    }
    if(layoutMode)siblingGapCount+=siblingGaps(blocks);
    // Pool overlapping blocks and distribute the displacement on both sides
    // of their parents. Siblings with the same anchor stay together.
    const pools = [];
    let offset = 0;
    for (const [index, block] of blocks.entries()) {
      block.offset = offset;
      const ideal = Number.isFinite(block.ideal) ? block.ideal : Math.max(offset,(pools.at(-1)?.shift || 0)+offset);
      pools.push({start:block,end:block,count:block.column ? ANCESTOR_ALIGNMENT_WEIGHT : 1,shift:ideal-offset});
      while (pools.length>1 && pools.at(-2).shift>pools.at(-1).shift) {
        const b=pools.pop(), a=pools.pop(), count=a.count+b.count;
        pools.push({start:a.start,end:b.end,count,shift:(a.shift*a.count+b.shift*b.count)/count});
      }
      // Children of neighboring couples can sit directly below each midpoint.
      // Reserve the larger gap only between independent root families.
      const next = blocks[index+1];
      const sameFamily = block.family && block.family === next?.family;
      const gap = !layoutMode ? (rowY === 24 ? FAMILY_GAP : PERSON_GAP)
        : sameFamily ? personGap : layoutMode === 'focus' ? familyGap : columnGap;
      offset += block.width + gap;
    }
    const rowNodes=[];
    let poolIndex=0;
    for (const block of blocks) {
      block.members.forEach((person,i) => {
        const node={person,x:block.offset+pools[poolIndex].shift+block.offsets[i],y:rowY,generation};
        if (classic) {
          node.compactName = compactClassicName(person.display_name);
          node.visibleCaptionHeight = classicCaptionHeight(person,options.life ?? {era},node.compactName);
          node.captionHeight = Math.max(nodeHeight,node.visibleCaptionHeight);
          node.stem = node.captionHeight+5;
        } else if (layoutMode) {
          node.photoCaptionHeight = photoCaptionHeight(person,options.life ?? {era});
          if (options.life && node.photoCaptionHeight > nodeHeight) {
            node.captionHeight = node.photoCaptionHeight;
            node.stem = node.captionHeight+12;
          }
        }
        rowNodes.push(node); nodes.push(node); placed.set(person.id,node);
      });
      if(block===pools[poolIndex].end)poolIndex++;
    }
    const rowPorts=new Map(rowNodes.map(n=>[n.person.id,{x:n.x,middle:0,radius,classic,row:generation}]));
    const rowRoutes=coupleRoutes(rowPorts,marriages);
    let clearance=0;
    for (const [key,route] of rowRoutes) {
      anchors.set(key,route.x);
      // Partner lines on the name row leave little room for a label above them.
      const labelSpace = route.endReason === 'widowed' || metrics.personGap>=54 ? 18 : 0;
      if (route.detour) clearance = Math.max(clearance,-route.y-middle+12+labelSpace);
      else if (classic) clearance = Math.max(clearance,labelSpace);
    }
    for(const n of rowNodes)n.y+=clearance;
    topClearance.set(generation,clearance);
    const tallest = Math.max(...rowNodes.map(node => node.captionHeight ?? nodeHeight));
    if (classic || tallest>nodeHeight) classicRowBottoms.set(generation,rowY+clearance+tallest);
    const needsStemRoom = layoutMode && rowNodes.some(node => soloParents.has(node.person.id));
    const classicClearance = needsStemRoom ? 5+CLASSIC_PARENT_STEM+CLASSIC_CHILD_STEM : 23;
    rowY += clearance+(classic ? Math.max(rowHeight,tallest+classicClearance) : rowHeight+tallest-nodeHeight);
  }
  function alignBlocks(row,blocks,stride) {
    for (const direction of [-1,1]) for (const {index,end,target} of direction<0?blocks:blocks.slice().reverse()) {
      const delta=target-(row[index].x+row[end].x)/2;
      if (delta*direction<=.001) continue;
      if ((index && row[index].x+delta<row[index-1].x+stride-.001)
        || (row[end+1] && row[end].x+delta>row[end+1].x-stride+.001)) continue;
      for (let k=index;k<=end;k++) row[k].x+=delta;
    }
  }
  const ancestorRows = [];
  // Work back from children to parents. Translate only an intact couple or
  // a lone parent within the available gap, without reordering the row.
  if (layoutMode) {
    const rows = new Map();
    const offspring = new Map();
    for (const node of nodes) {
      if (!rows.has(node.generation)) rows.set(node.generation,[]);
      rows.get(node.generation).push(node);
    }
    for (const { person_a_id:a,person_b_id:b } of parents) {
      if (!offspring.has(a)) offspring.set(a,new Set());
      offspring.get(a).add(b);
    }
    for (const row of [...rows.values()].reverse()) {
      const done = new Set();
      for (const [index,node] of row.entries()) {
        const id = node.person.id;
        const members = groups.get(root(id));
        if (columns.has(root(id)) || done.has(root(id)) || members.length > 2) continue;
        done.add(root(id));
        const children = offspring.get(id);
        if (!children?.size || members.some(p => offspring.get(p.id)?.size !== children.size
          || [...children].some(c => !offspring.get(p.id).has(c)))) continue;
        const end = index+members.length-1;
        if (root(row[end]?.person.id) !== root(id)) continue;
        const childXs = [...children].map(c => placed.get(c).x);
        const delta = (Math.min(...childXs)+Math.max(...childXs)-node.x-row[end].x)/2;
        if (Math.abs(delta) > (children.size === 1 ? 96 : 60)) continue;
        const stride = TREE_NODE_WIDTH+personGap;
        if ((index && node.x+delta < row[index-1].x+stride)
          || (row[end+1] && row[end].x+delta > row[end+1].x-stride)) continue;
        for (let i=index;i<=end;i++) row[i].x+=delta;
      }
    }
    // Align individual ends of a marriage, not just the couple midpoint.
    // Moving the spouses apart a little can straighten two independent
    // lineages where translating the entire couple would straighten neither.
    if (layoutMode === 'whole') for (const row of rows.values()) {
      for (const [i,node] of row.entries()) {
        const id = node.person.id;
        const inputs = linksByChild.get(id);
        if (!inputs.length || inputs.length>2) continue;
        const pair = groupedParentLinks.get(id).get(inputs[0].person_a_id);
        if (inputs.length===2 && !pair) continue;
        const sources = inputs.map(r => placed.get(r.person_a_id));
        if (sources.some(n => !n || n.generation!==node.generation-1
          || offspring.get(n.person.id)?.size!==1)) continue;
        const target = (sources[0].x+sources.at(-1).x)/2;
        if (Math.abs(node.x-target)>108 || node.x===target) continue;
        const gap = TREE_NODE_WIDTH+personGap;
        if ((i && row[i-1].x+gap>target) || (row[i+1] && row[i+1].x-gap<target)) continue;
        node.x=target;
      }
    }
    // Work upwards so moving a couple also moves their ancestors. Keep
    // sibling order and the couple's internal spacing intact. Release
    // the column constraint once the child rows have been placed.
    if (layoutMode==='whole') for (const row of [...rows.values()].reverse()) {
      const stride=TREE_NODE_WIDTH+personGap;
      if (placement?.balance) {
        // Match independent parent pairs to the order of married children.
        const source=new Map();
        for (let i=0;i<row.length-1;i++){
          const id=row[i].person.id, next=row[i+1].person.id;
          const c=offspring.get(id);
          if(root(id)!==root(next)||groups.get(root(id)).length!==2||c?.size!==1
            ||offspring.get(next)?.size!==1||!offspring.get(next).has([...c][0])) continue;
          const child=placed.get([...c][0]);
          if(child.generation!==row[i].generation+1)continue;
          const family=root(child.person.id);
          const other=source.get(family);
          if(other && groups.get(family).length===2 && child.x<other.child.x && !linksByChild.get(id).length && !linksByChild.get(next).length
            && linksByChild.get(other.child.person.id).length>2) {
            const k=other.index;
            const moving=row.splice(i,2);
            const x=Math.max(row[k].x,child.x-1.6*stride);
            const delta=x-row[k].x+stride*2;
            for(let j=k;j<i;j++)row[j].x+=delta;
            for(let j=i;j<row.length;j++)row[j].x=Math.max(row[j].x,row[j-1].x+stride);
            moving[0].x=x; moving[1].x=x+stride;
            row.splice(k,0,...moving);
            source.clear();
          } else source.set(family,{index:i,child});
        }
      }
      if (placement?.compact) {
        // Keep connected sibling runs close to the marriage that has
        // descendants. Never drag another couple through a generation.
        const adjacent=(a,b)=> {
          const family=familyBlocks.get(root(a.person.id)).siblingFamilies.get(a.person);
          return family && family===familyBlocks.get(root(b.person.id)).siblingFamilies.get(b.person);
        };
        for (const dir of [-1,1]) {
          for (let i=dir<0?row.length-2:1;row[i];i+=dir) {
            const n=row[i], neighbor=row[i-dir];
            if (groups.get(root(n.person.id)).length!==1 || offspring.has(n.person.id)
              || !adjacent(n,neighbor)) continue;
            if (dir*(n.x-neighbor.x)>stride) n.x=neighbor.x+dir*stride;
          }
        }
      }
      const blocks=[];
      for (const [index,node] of row.entries()) {
        const id=node.person.id;
        const members=groups.get(root(id));
        if (members.length>2 || (index && root(row[index-1].person.id)===root(id))) continue;
        const children=offspring.get(id);
        if (!children?.size || members.some(p=>offspring.get(p.id)?.size!==children.size
            || [...children].some(c=>!offspring.get(p.id).has(c)))) continue;
        const end=index+members.length-1;
        if (!row[end] || root(row[end].person.id)!==root(id)) continue;
        const targets=[...children].map(c=>placed.get(c));
        if (targets.some(n=>n.generation!==node.generation+1)) continue;
        const xs=targets.map(n=>n.x);
        const target=(Math.min(...xs)+Math.max(...xs))/2;
        if (targets.length===1 && linksByChild.get(targets[0].person.id).length>members.length) continue;
        blocks.push({index,end,target,onlyChild:targets.length===1 ? targets[0] : null});
      }
      // Independent ancestors follow their children. Repack each
      // contiguous run within its original footprint, keeping couples intact.
      if (placement?.compact) {
        let run=[];
        const flush=()=>{
          if (run.length<2) return;
          let index=run[0].index,x=row[index].x;
          const gaps=run.map((b,i)=>i ? row[b.index].x-row[run[i-1].end].x : 0);
          const sorted=run.map(b=>({target:b.target,onlyChild:b.onlyChild,nodes:row.slice(b.index,b.end+1)}))
            .sort((a,b)=>a.target-b.target);
          for (const [i,group] of sorted.entries()) {
            x+=gaps[i];
            const shift=x-group.nodes[0].x;
            run[i].index=index;
            run[i].target=group.target;
            run[i].onlyChild=group.onlyChild;
            for (const n of group.nodes) {
              n.x+=shift;
              row[index++]=n;
              x=n.x;
            }
            run[i].end=index-1;
          }
        };
        for (const b of blocks) {
          if (row.slice(b.index,b.end+1).some(n=>linksByChild.get(n.person.id).length)) continue;
          if (run.length && run.at(-1).end+1!==b.index) {flush();run=[];}
          run.push(b);
        }
        flush();
      }
      alignBlocks(row,blocks,stride);
      if (placement?.balance) ancestorRows.push({row,blocks});
    }
  }
  if (placement?.balance && layoutMode==='whole') {
    // Find a shared empty column above the point where the branches join.
    // Translate the descendants by half as much to preserve their centering.
    const stride=TREE_NODE_WIDTH+personGap;
    const generations=[...new Set(nodes.map(n=>n.generation))];
    const sorted=nodes.slice().sort((a,b)=>a.x-b.x);
    let best;
    for(const g of generations) {
      const upper=sorted.filter(n=>n.generation<=g);
      const lower=sorted.filter(n=>n.generation>g);
      for(let i=1;i<upper.length;i++) {
        const l=upper[i-1].x,r=upper[i].x,gap=r-l;
        if(gap<=stride*3 || gap<=(best?.gap??0) || lower[0]?.x<l-4*stride || lower.at(-1)?.x>r+4*stride)continue;
        best={gap,g,r};
      }
    }
    if(best){
      const shift=best.gap-stride*1.45;
      for(const n of nodes) n.x-=n.generation>best.g ? shift/2 : n.x>=best.r?shift:0;
      // The two sides and their descendants moved by different amounts.
      // Re-anchor single-child stems bottom-up, including the ancestors
      // above the seam, while preserving row order and minimum spacing.
      for (const {row,blocks} of ancestorRows) {
        const singles=blocks.filter(b=>b.onlyChild);
        for (const b of singles) b.target=b.onlyChild.x;
        alignBlocks(row,singles,stride);
      }
    }
  }
  for (const shift of placement?.shifts??[]) {
    for (const n of nodes) if (shift.ids.has(n.person.id)) n.x+=shift.dx;
  }
  if (placement?.refined) for (const n of nodes) n.x=placement.refined.get(n.person.id);
  const minX=Math.min(...nodes.map(n=>n.x)), maxX=Math.max(...nodes.map(n=>n.x));
  const width=maxX-minX+TREE_NODE_WIDTH+48;
  for (const n of nodes) n.x+=24-minX;
  const height=Math.max(...nodes.map(n=>n.y+(n.captionHeight ?? nodeHeight)))+24;
  const byId = new Map(nodes.map(node => [node.person.id, node]));
  const mid = node => node.x + TREE_NODE_WIDTH / 2;
  const avatarMid = node => node.y + middle;
  const avatarBottom = node => node.y + (node.captionHeight ?? nodeHeight);
  const nameTop = node => node.y + (classic ? 0 : 6);
  const paths = [];
  const ports = new Map(nodes.map(n => [n.person.id,{x:mid(n),middle:avatarMid(n),
    bottom:avatarBottom(n),radius,classic,row:n.generation}]));
  const routes = coupleRoutes(ports, marriages);
  paths.push(...routes.values());
  for (const link of marriages) {
    const a = byId.get(link.person_a_id), b = byId.get(link.person_b_id);
    if (a.generation === b.generation) continue;
    const right = (mid(a)+mid(b))/2 >= width/2;
    const edge = right ? width-3 : 3;
    const port = node => ({x:mid(node)+(right?34:-34),y:avatarMid(node)-(classic ? 14 : 31)});
    const start = port(a), end = port(b);
    paths.push({ id:link.id,kind:'spouse',past:isDivorced(link),endReason:link.spouse_end_reason || null,
      x:edge+(right?-24:24),y:(start.y+end.y)/2,
      d:roundedTreePath([start,{x:start.x,y:a.y-12},{x:edge,y:a.y-12},
        {x:edge,y:b.y-12},{x:end.x,y:b.y-12},end]) });
  }
  const foldedPairsByChild = new Map();
  if (allRelations) {
    const hiddenMarriages = allRelations.filter(link => link.relation_type === 'spouse'
      && known.has(link.person_a_id) !== known.has(link.person_b_id));
    const fullParentsByChild = new Map();
    for (const link of allRelations) {
      if (link.relation_type !== 'parent_child' || !known.has(link.person_b_id)) continue;
      if (!fullParentsByChild.has(link.person_b_id)) fullParentsByChild.set(link.person_b_id, []);
      fullParentsByChild.get(link.person_b_id).push(link);
    }
    for (const [child,links] of fullParentsByChild) {
      const pairs = new Map();
      for (const {ids} of spouseParentPairs(links,hiddenMarriages)) {
        const [visible,hidden] = known.has(ids[0]) ? ids : [...ids].reverse();
        pairs.set(visible,hidden);
      }
      foldedPairsByChild.set(child,pairs);
    }
  }
  const branches = new Map();
  const childJunctions = [];
  const incomingBranches = new Map();
  parents.forEach(link => {
    const pair = groupedParentLinks.get(link.person_b_id).get(link.person_a_id);
    const kind = parentageKind(link);
    const hidden = foldedPairsByChild.get(link.person_b_id)?.get(link.person_a_id);
    const base = pair ? `couple:${pair.join(':')}` : hidden
      ? `parent:${link.person_a_id}:with:${hidden}` : `parent:${link.person_a_id}`;
    const key = `${base}${kind === 'biological' ? '' : ':'+kind}|${byId.get(link.person_b_id)?.generation}`;
    if (!branches.has(key)) branches.set(key, { parentIds:pair || [link.person_a_id], childIds:new Set(), kind });
    branches.get(key).childIds.add(link.person_b_id);
    if (!incomingBranches.has(link.person_b_id)) incomingBranches.set(link.person_b_id,new Set());
    incomingBranches.get(link.person_b_id).add(key);
  });
  // Share only the exact same parent group, including a folded spouse.
  // The kind belongs to the child leg, not to the sibling rail.
  for (const [key,branch] of branches) {
    if (branch.kind!=='adoptive') continue;
    const common=key.replace(/:adoptive(?=\|[^|]+$)/,'');
    const family=branches.get(common);
    if (!family || family.kind!=='biological') continue;
    family.adopted=branch.childIds;
    for (const child of branch.childIds) {
      family.childIds.add(child);
      const keys=incomingBranches.get(child);
      keys.delete(key);
      keys.add(common);
    }
    branches.delete(key);
  }
  const legKind=(key,id)=>branches.get(key).adopted?.has(id) ? 'adoptive' : branches.get(key).kind;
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
  const soloBranches = new Map();
  branches.forEach(({parentIds},key) => {
    if (parentIds.length !== 1) return;
    const id = parentIds[0];
    if (!soloBranches.has(id)) soloBranches.set(id, []);
    soloBranches.get(id).push(key);
  });
  const sharedRails = new Map();
  for (const [key,branch] of branches) {
    const rail = routes.get(branch.parentIds.join(':'));
    if (!rail?.rail || branch.parentIds.length !== 2) continue;
    if (!sharedRails.has(rail)) sharedRails.set(rail,[]);
    const targets = [...branch.childIds].map(id => mid(byId.get(id)));
    sharedRails.get(rail).push({ key, target:(Math.min(...targets)+Math.max(...targets))/2 });
  }
  const exits = new Map();
  for (const [route,list] of sharedRails) {
    if (list.length < 2) continue;
    const spacing = Math.min(MIXED_PARENT_GAP,Math.max(0,route.rail.right-route.rail.left-4)/(list.length-1));
    list.sort((a,b) => a.target-b.target).forEach(({key},i) =>
      exits.set(key,route.x+(i-(list.length-1)/2)*spacing));
  }
  const forks = [];
  branches.forEach(({ parentIds, childIds, kind }, key) => {
    const upper = parentIds.map(id => byId.get(id)).filter(Boolean);
    const lower = [...childIds].map(id => byId.get(id)).filter(Boolean);
    if (!upper.length || !lower.length) return;
    const route = parentIds.length === 2 && routes.get(parentIds.join(':'));
    const siblings = soloBranches.get(parentIds[0]);
    const distinctStems = !route && parentIds.length === 1 && siblings.length > 1;
    const offset = distinctStems ? (siblings.indexOf(key)-(siblings.length-1)/2) * Math.min(18,64/(siblings.length-1)) : 0;
    let originX = route ? (exits.get(key) ?? route.x) : mid(upper[0])+offset;
    // The short segment below a person's caption starts at its rendered
    // height (including wrapped names and labels) and meets this SVG trunk.
    if (!route && !distinctStems && upper[0].directParentStem !== 'standard') {
      upper[0].directParentStem = 'standard';
    }
    const originY = route ? route.y : distinctStems ? avatarBottom(upper[0])
      : upper[0].y + (upper[0].stem ?? stem);
    const laneKeys = byGeneration.get(key.split('|').at(-1));
    const rowTop = lower[0].y - topClearance.get(lower[0].generation);
    const standardJunction = Math.min(...lower.map(nameTop)) - topClearance.get(lower[0].generation)
      - 12 - 26*(laneKeys.indexOf(key)+1)/(laneKeys.length+1);
    const junctionY = (classic || rowHeight < ROW_HEIGHT) && lower[0].generation === upper[0].generation+1
      ? Math.max(standardJunction,Math.min(rowTop-8,originY+6)) : standardJunction;
    // A parent can be several ranks away when the other parent has a
    // longer ancestry. Route outside intermediate rows in that case.
    const adjacent = lower[0].generation === upper[0].generation + 1;
    const laneFraction = (laneKeys.indexOf(key)+1)/(laneKeys.length+1);
    const sideX = originX < width/2 ? 4+16*laneFraction : width-4-16*laneFraction;
    const departureY = Math.max(originY, avatarBottom(upper[0]))+8+8*laneFraction;
    const direct = adjacent && junctionY > originY;
    // A mixed parentage child has two distinct ports. For small offsets
    // let the single-child stem leave the marriage rail above its own port.
    if (layoutMode && direct && route?.rail && lower.length === 1 && !exits.has(key)) {
      const incoming = incomingBranches.get(lower[0].person.id);
      if (incoming.length === 2 && incoming.some(id => legKind(id,lower[0].person.id) === 'biological')
        && incoming.some(id => legKind(id,lower[0].person.id) === 'adoptive')) {
        const target = mid(lower[0])+(incoming.indexOf(key)-.5)*MIXED_PARENT_GAP;
        if (kind!=='adoptive' && target >= route.rail.left+6 && target <= route.rail.right-6) originX = target;
      }
    }
    const x = direct ? originX : sideX;
    const trunkTop = direct ? originY : departureY;
    const childPort = child => {
      const incoming=incomingBranches.get(child.person.id);
      const index=incoming.indexOf(key);
      const mixed = incoming.some(id => legKind(id,child.person.id) === 'adoptive')
        && incoming.some(id => legKind(id,child.person.id) === 'biological');
      const spacing = mixed ? Math.min(MIXED_PARENT_GAP,60/(incoming.length-1))
        : classic ? Math.min(24,84/(incoming.length-1 || 1)) : Math.min(10,60/incoming.length);
      if (layoutMode && !classic && incoming.length === 1 && lower.length === 1
        && direct && Math.abs(originX-mid(child)) <= 24) return originX;
      return mid(child)+(index-(incoming.length-1)/2)*spacing;
    };
    const children = lower.map(node => ({ node,x:childPort(node),mid:mid(node),top:nameTop(node) }));
    const xs = children.map(child => child.x);
    const minY = Math.max(2,(classicRowBottoms.get(lower[0].generation-1) ?? rowTop-rowHeight-(rowPadding.get(lower[0].generation) || 0)+nodeHeight)+4,
      direct ? originY+(layoutMode && classic ? CLASSIC_PARENT_STEM : 8) : 0);
    const maxY = layoutMode && classic ? Math.min(rowTop-10,nameTop(lower[0])-CLASSIC_CHILD_STEM) : rowTop-10;
    const preferredY = Math.max(minY,Math.min(maxY,rowTop-(classic ? 24 : 30)));
    const y = layoutMode && minY <= maxY ? preferredY : Math.max(2,junctionY);
    forks.push({ key,parentIds,childIds,kind,route,children,direct,originX,originY,trunkTop,x,y,preferredY,
      generation:lower[0].generation,left:Math.min(x,...xs),right:Math.max(x,...xs),minY,maxY });
  });
  if (layoutMode) alignParentLanes(forks.some(f => f.kind==='adoptive')
    ? [...forks].sort((a,b) => (b.right-b.left)-(a.right-a.left)) : forks);
  else separateParentLanes(forks);
  for (const fork of forks) for (const child of fork.children) child.entry = parentChildEntry(fork,child,forks,classic);
  // The child port may have moved away from a foreign trunk. Allocate
  // against the final span, including both strokes of an adoption.
  for (const fork of forks) {
    const xs = fork.children.map(child => child.entry);
    fork.left = Math.min(fork.x,...xs);
    fork.right = Math.max(fork.x,...xs);
  }
  separateParentLanes(forks);
  if (!rowPadding.size) {
    const occupied = [];
    const laneCounts=new Map();
    for (const fork of forks) {
      const xs = fork.children.map(child => child.entry);
      const left = Math.min(fork.x,...xs), right = Math.max(fork.x,...xs);
      if (left === right) continue;
      if (occupied.some(other => other.generation === fork.generation && left < other.right+4
        && right > other.left-4 && Math.abs(other.y-fork.y) < parentLaneGap(fork,other)-.001)) {
        // Parallel families share a lane. Reserve height for overlapping spans only.
        if (!laneCounts.has(fork.generation)) {
          const spans=forks.filter(f=>f.generation===fork.generation && f.left!==f.right);
          const count=classic ? forks.filter(f=>f.generation===fork.generation).length :
          Math.max(2,...spans.map(a=>spans.filter(b=>b.left<=a.left && b.right+4>a.left).length));
          laneCounts.set(fork.generation,count);
        }
        const count=laneCounts.get(fork.generation);
        const gap = forks.some(other => other.generation === fork.generation
          && parentLaneGap(fork,other) === MIXED_PARENT_GAP) ? MIXED_PARENT_GAP : PARENT_LANE_GAP;
        rowPadding.set(fork.generation, Math.max(rowPadding.get(fork.generation) || 0, gap*count));
      }
      occupied.push({ ...fork,left,right });
    }
    // Reserve extra space only where the distinct branches cannot fit.
    if (rowPadding.size) return buildTree(people,relations,options,preferCurrent,rowPadding,placement);
  }
  // With extra space, pack from the bottom so a tight cluster cannot
  // remain stuck in a local minimum with overlapping branches.
  const inside = (x,f) => x>f.left+3 && x<f.right-3;
  const aboveCost = (a,b) => Number(inside(b.x,a))+a.children.filter(c => inside(c.entry,b)).length;
  for (const generation of rowPadding.keys()) {
    const spans = forks.filter(f => f.generation === generation && f.left !== f.right);
    if (!spans.some((a,i) => spans.slice(i+1).some(b => a.left<b.right+4 && a.right>b.left-4
      && Math.abs(a.y-b.y)<parentLaneGap(a,b)-.001))) continue;
    // Insert every span at its least expensive level, bottom to top.
    const row = [];
    for (const fork of spans.sort((a,b) => a.left-b.left)) {
      let best = 0, score = 0, min = 0;
      for (const [i,other] of row.entries()) {
        score += aboveCost(fork,other)-aboveCost(other,fork);
        if (score <= min) { best=i+1; min=score; }
      }
      row.splice(best,0,fork);
    }
    for (const [i,fork] of row.entries()) {
      fork.y=Math.max(fork.minY,Math.min(fork.preferredY,...row.slice(0,i)
        .filter(p=>p.left<fork.right+4 && p.right>fork.left-4)
        .map(p=>p.y-parentLaneGap(p,fork))));
    }
  }
  // Exchange two occupied heights only if both spans still fit and the
  // total number of crossings falls. Do not change sibling order.
  if (forks.some(f => f.kind === 'adoptive')) {
    const intersect = (a,b) => a.left < b.right+4 && b.left<a.right+4;
    for (const generation of new Set(forks.map(f => f.generation))) {
      const row = forks.filter(f => f.generation === generation && f.left !== f.right);
      const cost = (a,b) => a.y < b.y ? aboveCost(a,b) : aboveCost(b,a);
      for (const [i,a] of row.entries()) for (const b of row.slice(i+1)) {
        if (!intersect(a,b) || a.y<b.minY || a.y>b.maxY || b.y<a.minY || b.y>a.maxY) continue;
        const nearby = row.filter(c => c!==a && c!==b && (intersect(a,c) || intersect(b,c)));
        if (nearby.some(c => (intersect(a,c) && Math.abs(b.y-c.y)<parentLaneGap(a,c))
          || (intersect(b,c) && Math.abs(a.y-c.y)<parentLaneGap(b,c)))) continue;
        const total = () => nearby.reduce((n,c)=>n+cost(a,c)+cost(b,c),cost(a,b));
        const before = total();
        [a.y,b.y]=[b.y,a.y];
        if (total()>=before) [a.y,b.y]=[b.y,a.y];
      }
    }
  }
  // A lane can move into free space even when no two branches can swap.
  if (layoutMode === 'whole' && forks.some(f => f.kind === 'adoptive')) {
    for (const a of forks) {
      if (a.left === a.right) continue;
      const peers = forks.filter(b => b !== a && b.generation === a.generation
        && b.left < a.right+4 && a.left < b.right+4 && b.left !== b.right);
      const cost = y => peers.reduce((sum,b) => sum+(y<b.y ? aboveCost(a,b) : aboveCost(b,a)),0);
      let best = cost(a.y);
      if (!best) continue;
      const choices = peers.flatMap(b => [b.y-parentLaneGap(a,b),b.y+parentLaneGap(a,b)]);
      for (const y of choices.sort((u,v) => Math.abs(u-a.preferredY)-Math.abs(v-a.preferredY))) {
        if (y<a.minY || y>a.maxY || peers.some(b=>Math.abs(y-b.y)<parentLaneGap(a,b)-.001)) continue;
        const score = cost(y);
        if (score<best) { best=score; a.y=y; }
      }
    }
  }
  separateStemJoints(forks);
  const parentLines = collectParentPaths();
  const drawingJunctions = [];
  const spouseStarts = new Map();
  for (const fork of forks) {
    const { key,parentIds,childIds,kind,originX,originY,trunkTop,direct,x,y,children,route } = fork;
    const junction={ parentIds,childIds,kind,x,y,trunkTop,originX,originY };
    const adopted=branches.get(key).adopted;
    // Extend the sibling rail to the outside of both independent strokes.
    const xs = children.flatMap(({node,entry}) => legKind(key,node.person.id)==='adoptive'
      ? [entry-2.25,entry+2.25] : [entry]);
    const left = Math.min(x,...xs), right = Math.max(x,...xs);
    Object.assign(junction,{left,right,adopted});
    drawingJunctions.push(junction);
    if (adopted) {
      childJunctions.push({ ...junction,childIds:new Set([...childIds].filter(id=>!adopted.has(id))) },
        { ...junction,kind:'adoptive',childIds:adopted });
    } else childJunctions.push(junction);
    const singleAdoption=direct && kind==='adoptive' && children.length===1;
    const stemKind=kind==='adoptive' && !singleAdoption ? 'standard' : kind;
    const trunk = direct ? `M ${originX} ${originY} V ${y}` : `M ${originX} ${originY} V ${trunkTop} H ${x} V ${y}`;
    const points = [{x:originX,y:originY},...(direct ? [] : [{x:originX,y:trunkTop},{x,y:trunkTop}]),{x,y}];
    if(singleAdoption){
      const {entry,mid:middle,top}=children[0];
      const end=entry===middle||classic ? top : Math.max(top,avatarMid(children[0].node)-Math.sqrt(radius**2-(entry-middle)**2));
      const bend=Math.abs(entry-x)>.01;
      const routePoints=[{x,y:originY},...(bend?[{x,y},{x:entry,y}]:[]),{x:entry,y:end}];
      const id='child:'+key+':'+children[0].node.person.id;
      junction.singleEntry=entry;
      parentLines.add(key,id,'M '+x+' '+originY+(bend?' V '+y+' H '+entry:'')+' V '+end,routePoints,undefined,'adoptive');
      if(route)spouseStarts.set(id,{x,y:originY});
      continue;
    }
    const trunkId = `trunk:${key}`;
    parentLines.add(key,trunkId,trunk,points,route?.detour ? {x:originX,y:originY} : null,stemKind);
    if (route && (direct ? y : trunkTop)-originY>TREE_SPOUSE_RAIL_WIDTH/2) {
      spouseStarts.set(trunkId,{ x:originX,y:originY });
    }
    if (!singleAdoption && left !== right) parentLines.add(key,`branch:${key}`,`M ${left} ${y} H ${right}`,[{x:left,y},{x:right,y}],undefined,stemKind);
    for (const { node,entry,mid:middle,top } of children) {
      const end = entry === middle || classic ? top : Math.max(top,avatarMid(node)-Math.sqrt(radius**2-(entry-middle)**2));
      const childId = `child:${key}:${node.person.id}`;
      parentLines.add(key,childId,`M ${entry} ${y} V ${end}`,[{x:entry,y},{x:entry,y:end}],undefined,legKind(key,node.person.id));
    }
  }
  const parentPaths = parentLines.finish().map(path => {
    const start = spouseStarts.get(path.id);
    if (!start) return path;
    const { x,y } = start;
    return { ...path, spouseD:`M ${x} ${y+TREE_SPOUSE_RAIL_WIDTH/2}` + path.d.slice(`M ${x} ${y}`.length) };
  });
  const byLink=new Map(marriages.map(r=>[r.id,r]));
  for (const path of paths) {
    const link=byLink.get(path.id);
    if (!link) continue;
    path.union=link;
    path.leftId=byId.get(link.person_a_id).x<byId.get(link.person_b_id).x?link.person_a_id:link.person_b_id;
  }
  paths.push(...parentPaths);
  const adoptiveRoutes = parentPaths.filter(path=>path.parentage==='adoptive');
  const shortBends = forks.filter(f => f.children.length===1
    && Math.abs(f.x-f.children[0].entry)>.001 && Math.abs(f.x-f.children[0].entry)<65).length;
  return { width, height, nodes, paths, childJunctions, drawingJunctions, shortBends, partnerPairs:marriages.map(r => [r.person_a_id,r.person_b_id]), adoptiveRoutes, metrics, reorderedPartners, reorderedFamilies, siblingGapCount, placement };
}
