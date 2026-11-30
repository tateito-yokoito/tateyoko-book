import { familyTreeScope } from './familyTreeModel.js';

export function createFamilyTreeBranches(people, relations) {
  const known = new Set(people.map(person => person.id));
  const edges = relations.filter(row => known.has(row.person_a_id) && known.has(row.person_b_id)
    && ['parent_child','spouse'].includes(row.relation_type));
  const incoming = new Map(people.map(person => [person.id,[]]));
  const outgoing = new Map(people.map(person => [person.id,[]]));
  const marriages = new Map(people.map(person => [person.id,[]]));
  const adjacent = new Map(people.map(person => [person.id,[]]));
  const other = (edge,id) => edge.person_a_id === id ? edge.person_b_id : edge.person_a_id;
  for (const edge of edges) {
    const { person_a_id:a,person_b_id:b } = edge;
    adjacent.get(a).push(edge);
    adjacent.get(b).push(edge);
    if (edge.relation_type === 'spouse') {
      marriages.get(a).push(edge);
      marriages.get(b).push(edge);
    } else {
      incoming.get(b).push(edge);
      outgoing.get(a).push(edge);
    }
  }

  const byPerson = new Map(), byKey = new Map();
  for (const { id } of people) {
    const groups = [];
    const add = (type,label,targets,links,connectors = [],cut = links) => {
      if (!targets.length) return;
      const group = { key:`${id}/${type}`, anchor:id, label, targets:[...new Set(targets)], connectors, links, cut };
      groups.push(group);
      byKey.set(group.key,group);
    };
    const parents = incoming.get(id);
    const partners = new Set(marriages.get(id).map(edge => other(edge,id)));
    const children = outgoing.get(id);
    const childIds = children.map(edge => edge.person_b_id);
    add('parents','親',parents.map(edge => edge.person_a_id),parents);
    const siblingLinks = parents.flatMap(edge => outgoing.get(edge.person_a_id).filter(link => link.person_b_id !== id));
    const siblingParents = new Set(siblingLinks.map(edge => edge.person_a_id));
    add('siblings','きょうだい',siblingLinks.map(edge => edge.person_b_id),
      [...parents.filter(edge => siblingParents.has(edge.person_a_id)),...siblingLinks], [...siblingParents], siblingLinks);
    add('partners','配偶者・パートナー',[...partners],marriages.get(id));
    const sharedChildLinks = childIds.flatMap(child => incoming.get(child).filter(edge => partners.has(edge.person_a_id)));
    add('children','子ども',childIds,children,[],[...children,...sharedChildLinks]);
    byPerson.set(id,groups);
  }

  const walk = (start,blocked) => {
    const visited = new Set(start);
    for (const id of visited) for (const edge of adjacent.get(id) || []) {
      if (!blocked.has(edge)) visited.add(other(edge,id));
    }
    return visited;
  };
  const components = [];
  const assigned = new Set();
  for (const id of known) {
    if (assigned.has(id)) continue;
    const component = walk([id],new Set());
    components.push(component);
    for (const member of component) assigned.add(member);
  }

  const resolve = (mode,center,changes,base = familyTreeScope(mode,center,people,edges)) => {
    const opened = [], closed = [];
    for (const [key,state] of Object.entries(changes)) {
      const group = byKey.get(key);
      if (group) (state === 'open' ? opened : closed).push(group);
    }
    if (mode === 'whole') {
      if (!closed.length) return known;
      const roots = components.map(group => group.has(center) ? center : group.values().next().value);
      const back = new Map(roots.map(id => [id,null]));
      for (const id of back.keys()) for (const edge of adjacent.get(id)) {
        const next = other(edge,id);
        if (!back.has(next)) back.set(next,edge);
      }
      const blocked = new Set();
      for (const group of closed) {
        // Keep this person's route to the component's center. Other folds
        // can still hide the person if their own branch is no longer visible.
        const route = new Set();
        for (let id = group.anchor, edge; (edge = back.get(id)); id = other(edge,id)) route.add(edge);
        for (const edge of group.cut) if (!route.has(edge)) blocked.add(edge);
      }
      for (const edge of opened.flatMap(group => group.links)) blocked.delete(edge);
      return walk(roots,blocked);
    }
    const visible = new Set(base.people.map(person => person.id));
    const pending = new Set(opened);
    for (const id of visible) for (const group of byPerson.get(id) || []) {
      if (!pending.delete(group)) continue;
      for (const next of [...group.connectors,...group.targets]) visible.add(next);
    }
    return visible;
  };

  return { byPerson, resolve, scope:visible => ({ people:people.filter(person => visible.has(person.id)),
    relations:edges.filter(row => visible.has(row.person_a_id) && visible.has(row.person_b_id)) }) };
}
