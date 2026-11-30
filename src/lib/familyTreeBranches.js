import { familyTreeScope } from './familyTreeModel.js';

const stateOf = change => typeof change === 'string' ? change : change?.state;
const isExpanded = change => ['open','reopened'].includes(stateOf(change));
const targetsOf = (group,change) => change?.targets ?? group.targets;

function foldedChanges(changes,group) {
  const next = { ...changes };
  if (stateOf(next[group.key]) === 'reopened') next[group.key] = 'closed';
  else delete next[group.key];
  return next;
}

export function createFamilyTreeBranches(people, relations) {
  const known = new Set(people.map(person => person.id));
  const edges = relations.filter(row => known.has(row.person_a_id) && known.has(row.person_b_id)
    && ['parent_child','spouse'].includes(row.relation_type));
  const incoming = new Map(people.map(person => [person.id,[]]));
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
    }
  }

  const families = new Map();
  for (const { id } of people) {
    const links = incoming.get(id);
    if (!links.length) continue;
    const parents = [...new Set(links.map(edge => edge.person_a_id))].sort();
    const key = JSON.stringify(parents);
    if (!families.has(key)) families.set(key,{ parents,children:[],links:[] });
    const family = families.get(key);
    family.children.push(id);
    family.links.push(...links);
  }

  const byPerson = new Map(people.map(person => [person.id,[]]));
  const byKey = new Map();
  const add = group => {
    byKey.set(group.key,group);
    for (const id of group.anchors) byPerson.get(id).push(group);
  };
  for (const [key,family] of families) {
    const { parents,children,links } = family;
    add({ key:`up:${key}`, direction:'up', label:'親', anchors:children, targets:parents, links, family });
    add({ key:`down:${key}`, direction:'down', label:'子ども', anchors:parents, targets:children, links, family });
  }
  for (const [id,links] of marriages) {
    if (!links.length) continue;
    add({ key:`side:${id}`, direction:'side', label:'配偶者・パートナー', anchors:[id],
      targets:[...new Set(links.map(link => other(link,id)))], links });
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
      if (!group) continue;
      if (isExpanded(state)) opened.push(group);
      if (['closed','reopened'].includes(stateOf(state))) closed.push(group);
    }
    let visible = new Set(base.people.map(person => person.id));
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
        // Keep the route to the people from whom this branch can be reopened.
        const route = new Set();
        for (const anchor of group.anchors) {
          for (let id = anchor, edge; (edge = back.get(id)); id = other(edge,id)) route.add(edge);
        }
        for (const edge of group.links) if (!route.has(edge)) blocked.add(edge);
      }
      visible = walk(roots,blocked);
    }
    // An explicit expansion reveals only the next group of people. A
    // reopened whole-tree branch keeps its cut so deeper rows stay folded.
    const pending = new Set(opened);
    for (const id of visible) for (const group of byPerson.get(id) || []) {
      if (!pending.delete(group)) continue;
      for (const next of targetsOf(group,changes[group.key])) {
        if (group.targets.includes(next)) visible.add(next);
      }
    }
    return visible;
  };

  const controls = (mode,center,changes,visible,base) => {
    const coParents = new Map();
    for (const { parents,children } of families.values()) {
      if (!children.some(id => visible.has(id))) continue;
      for (const parent of parents.filter(id => visible.has(id))) {
        if (!coParents.has(parent)) coParents.set(parent,new Set());
        for (const id of parents) if (!visible.has(id)) coParents.get(parent).add(id);
      }
    }
    const reachable = [...byKey.values()].filter(group => group.anchors.some(id => visible.has(id)));
    const owners = new Map();
    for (const group of reachable) {
      for (const id of group.targets) {
        if (visible.has(id)) continue;
        // If a child's other parent is the visible parent's partner, put the
        // control with that parent. A child without visible parents opens them together.
        const priority = group.direction === 'up' ? (group.targets.some(parent => visible.has(parent)) ? 2 : 0)
          : group.direction === 'down' ? 3 : coParents.get(group.anchors[0])?.has(id) ? 1 : 4;
        if (!owners.has(id) || owners.get(id).priority > priority) owners.set(id,{ group,priority });
      }
    }
    const assigned = new Map();
    for (const [id,{ group }] of owners) {
      if (!assigned.has(group)) assigned.set(group,[]);
      assigned.get(group).push(id);
    }
    return reachable.flatMap(group => {
      if (assigned.has(group)) return [{ group,expanded:false,targets:assigned.get(group) }];
      if (!isExpanded(changes[group.key])) return [];
      const folded = resolve(mode,center,foldedChanges(changes,group),base);
      return folded.size < visible.size ? [{ group,expanded:true }] : [];
    });
  };

  const toggle = (changes,{ group,expanded,targets }) => {
    if (expanded) return foldedChanges(changes,group);
    const current = changes[group.key];
    const retained = isExpanded(current) ? targetsOf(group,current) : [];
    const state = ['closed','reopened'].includes(stateOf(current)) ? 'reopened' : 'open';
    return { ...changes,[group.key]:{ state,targets:[...new Set([...retained,...targets])] } };
  };

  const prune = (changes,visible) => {
    const next = { ...changes };
    for (const [key,change] of Object.entries(changes)) {
      const group = byKey.get(key);
      if (!isExpanded(change) || !group || group.anchors.some(id => visible.has(id))) continue;
      if (stateOf(change) === 'reopened') next[key] = 'closed';
      else delete next[key];
    }
    return next;
  };

  return { byPerson, controls,toggle,prune,resolve, scope:visible => ({ people:people.filter(person => visible.has(person.id)),
    relations:edges.filter(row => visible.has(row.person_a_id) && visible.has(row.person_b_id)) }) };
}
