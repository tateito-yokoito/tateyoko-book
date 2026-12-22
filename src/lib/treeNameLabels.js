import { TREE_NODE_WIDTH } from "./familyTreeLayout.js";

// Use explicit fields only. A display name may be a nickname or a mononym.
export function treeNameLabels(plan, centerId, mode, maiden) {
  const people = new Map(plan.nodes.map(({ person }) => [person.id,person]));
  const links = new Map();
  const namesakes = new Map();
  const positions = new Map(plan.nodes.map(n=>[n.person.id,n]));
  for (const p of people.values()) {
    links.set(p.id,[]);
    if (!p.given_name) continue;
    if (!namesakes.has(p.given_name)) namesakes.set(p.given_name,[]);
    namesakes.get(p.given_name).push(p.id);
  }
  function connect(a,b) {
    const family = people.get(a)?.family_name;
    if (!family || family !== people.get(b)?.family_name) return;
    links.get(a).push(b);
    links.get(b).push(a);
  }
  for (const { parentIds,childIds } of plan.childJunctions) {
    for (const parent of parentIds) for (const child of childIds) connect(parent,child);
  }
  for (const [a,b] of plan.partnerPairs || []) connect(a,b);
  // Anchor each visible same-surname branch once, starting at the focus.
  const anchors = new Set(), branch = new Map();
  for (const id of [centerId,...people.keys()]) {
    if (!people.has(id) || branch.has(id)) continue;
    anchors.add(id);
    const queue = [id];
    branch.set(id,id);
    for (const key of queue) for (const next of links.get(key)) {
      if (!branch.has(next)) { branch.set(next,id); queue.push(next); }
    }
  }
  // Use layout units, independent of zoom, page size or screen pixels.
  // Without reliable geometry retain the surname for ambiguous pairs.
  const stride = plan.metrics?.personGap + TREE_NODE_WIDTH;
  function ambiguous(id, other) {
    if (id === other) return false;
    const a=positions.get(id), b=positions.get(other);
    if (!Number.isFinite(a.generation) || !Number.isFinite(b.generation)) return true;
    if (Math.abs(a.generation-b.generation)>=2) return false;
    if (branch.get(id)===branch.get(other)) return true;
    return !Number.isFinite(stride) || !Number.isFinite(a.x) || !Number.isFinite(b.x)
      || Math.abs(a.x-b.x) < 5*stride;
  }
  const result = new Map();
  for (const p of people.values()) {
    const full = p.display_name || [p.family_name,p.given_name].filter(Boolean).join(' ');
    const short = mode === 'given' || (mode === 'auto' && !anchors.has(p.id) && !namesakes.get(p.given_name)?.some(id=>ambiguous(p.id,id)));
    const label = short && p.given_name && p.family_name ? p.given_name : full;
    const old = maiden && p.maiden_name?.trim();
    result.set(p.id,old && old !== p.family_name && !label.includes('（'+old+'）') ? label+'（'+old+'）' : label);
  }
  return result;
}
