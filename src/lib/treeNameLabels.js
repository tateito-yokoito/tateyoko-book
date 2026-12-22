// Use explicit fields only. A display name may be a nickname or a mononym.
export function treeNameLabels(plan, centerId, mode, maiden) {
  const people = new Map(plan.nodes.map(({ person }) => [person.id,person]));
  const links = new Map();
  const counts = new Map();
  for (const p of people.values()) {
    links.set(p.id,[]);
    if (p.given_name) counts.set(p.given_name,(counts.get(p.given_name) || 0)+1);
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
  const anchors = new Set(), visited = new Set();
  for (const id of [centerId,...people.keys()]) {
    if (!people.has(id) || visited.has(id)) continue;
    anchors.add(id);
    const queue = [id];
    visited.add(id);
    for (const key of queue) for (const next of links.get(key)) {
      if (!visited.has(next)) { visited.add(next); queue.push(next); }
    }
  }
  const result = new Map();
  for (const p of people.values()) {
    const full = p.display_name || [p.family_name,p.given_name].filter(Boolean).join(' ');
    const short = mode === 'given' || (mode === 'auto' && !anchors.has(p.id) && counts.get(p.given_name) === 1);
    const label = short && p.given_name && p.family_name ? p.given_name : full;
    const old = maiden && p.maiden_name?.trim();
    result.set(p.id,old && old !== p.family_name && !label.includes('（'+old+'）') ? label+'（'+old+'）' : label);
  }
  return result;
}
