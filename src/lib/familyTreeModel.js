export const spouseEndReasonLabels = { divorced:'離婚', widowed:'死別' };
export const familyTreeViews = [
  { id:'focus', label:'身近な家族' },
  { id:'lineage', label:'ご先祖をたどる', hint:'父方・母方の先祖' },
  { id:'whole', label:'家系図全体' },
];

// The visible tree is always relative to its center. Siblings are derived only
// from a parent-child link to a parent that is also linked to the center.
export function treeNeighbors(centerId, people, relations) {
  const byId = new Map(people.map(person => [person.id, person]));
  const related = (type, test, pick) => relations.filter(row => row.relation_type === type && test(row))
    .map(row => ({ relation: row, person: byId.get(pick(row)) })).filter(item => item.person);
  const parents = related('parent_child', row => row.person_b_id === centerId, row => row.person_a_id);
  const parentIds = new Set(parents.map(item => item.person.id));
  const spouses = related('spouse', row => row.person_a_id === centerId || row.person_b_id === centerId,
    row => row.person_a_id === centerId ? row.person_b_id : row.person_a_id);
  const children = related('parent_child', row => row.person_a_id === centerId, row => row.person_b_id);
  const alreadyShown = new Set([centerId, ...parentIds,
    ...spouses.map(item => item.person.id), ...children.map(item => item.person.id)]);
  const siblings = related('parent_child', row => parentIds.has(row.person_a_id)
    && row.person_b_id !== centerId, row => row.person_b_id)
    .filter(item => {
      if (alreadyShown.has(item.person.id)) return false;
      alreadyShown.add(item.person.id);
      return true;
    }).map(item => ({ person: item.person, relation: null }));
  const currentPartners = new Set(spouses.filter(({ relation }) => !relation.spouse_end_reason
    && !['元配偶者','元パートナー'].includes(relation.kind)).map(({ person }) => person.id));
  const partnerParents = related('parent_child', row => currentPartners.has(row.person_b_id), row => row.person_a_id)
    .filter(({ person }) => {
      if (alreadyShown.has(person.id)) return false;
      alreadyShown.add(person.id);
      return true;
    });
  return { parents, spouses, siblings, children, partnerParents };
}

export function familyTreeScope(mode, centerId, people, relations) {
  if (mode === 'whole') return { people, relations };
  const visible = new Set([centerId]);
  if (mode === 'lineage') {
    const allowed = new Set(people.map(person => person.id));
    const parents = new Map();
    for (const { relation_type, person_a_id:parent, person_b_id:child } of relations) {
      if (relation_type !== 'parent_child' || !allowed.has(parent) || !allowed.has(child)) continue;
      if (!parents.has(child)) parents.set(child,[]);
      parents.get(child).push(parent);
    }
    for (const person of visible) {
      for (const parent of parents.get(person) || []) visible.add(parent);
    }
  } else {
    for (const branch of Object.values(treeNeighbors(centerId,people,relations))) {
      for (const { person } of branch) visible.add(person.id);
    }
  }
  return { people:people.filter(person => visible.has(person.id)), relations:relations.filter(row =>
    visible.has(row.person_a_id) && visible.has(row.person_b_id)) };
}

// Keep the picker conservative: never propose an existing direct link, a
// parent-child cycle, or a spouse link between known close relatives. Unknown
// gender stays selectable; the UI must not guess missing profile details.
export function relationCandidates(person, people, relations, role) {
  if (!person || !role) return [];
  const parentLinks = relations.filter(row => row.relation_type === 'parent_child');
  const linked = new Set(relations.filter(row => row.person_a_id === person.id || row.person_b_id === person.id)
    .map(row => row.person_a_id === person.id ? row.person_b_id : row.person_a_id));
  const reach = (start, direction) => {
    const seen = new Set(); const queue = [start];
    for (const id of queue) for (const row of parentLinks) {
      const next = direction === 'down' && row.person_a_id === id ? row.person_b_id
        : direction === 'up' && row.person_b_id === id ? row.person_a_id : null;
      if (next && !seen.has(next)) { seen.add(next); queue.push(next); }
    }
    return seen;
  };
  const ancestors = reach(person.id,'up');
  const descendants = reach(person.id,'down');
  const directParents = new Set(parentLinks.filter(row => row.person_b_id === person.id)
    .map(row => row.person_a_id));
  const siblings = new Set(parentLinks.filter(row => directParents.has(row.person_a_id))
    .map(row => row.person_b_id));
  return people.filter(candidate => candidate.id !== person.id && !linked.has(candidate.id)
    && !siblings.has(candidate.id) && !ancestors.has(candidate.id)
    && !descendants.has(candidate.id)
    && (role !== 'father' || !candidate.gender || candidate.gender === 'male')
    && (role !== 'mother' || !candidate.gender || candidate.gender === 'female'));
}

// A shared child may branch from the couple line only when both parent links
// and the spouse link are explicitly saved. More complex parent sets keep
// their individual lines rather than suggesting a relationship visually.
export function spouseParentsOfChild(relations, childId) {
  const parents = [...new Set(relations.filter(row => row.relation_type === 'parent_child'
    && row.person_b_id === childId).map(row => row.person_a_id))];
  if (parents.length !== 2) return null;
  return relations.some(row => row.relation_type === 'spouse'
    && parents.includes(row.person_a_id) && parents.includes(row.person_b_id)) ? parents : null;
}

// Suggestions are derived from saved links. A suggestion is never a relation
// until the person explicitly answers yes and the relation insert succeeds.
export function familyRelationSuggestions(people, relations, decisions = []) {
  const byId = new Map(people.map(person => [person.id,person]));
  const parentsByChild = new Map();
  const spousePairs = new Set();
  relations.forEach(row => {
    if (row.relation_type === 'parent_child') {
      if (!parentsByChild.has(row.person_b_id)) parentsByChild.set(row.person_b_id, new Map());
      parentsByChild.get(row.person_b_id).set(row.person_a_id,row);
    } else if (row.relation_type === 'spouse') {
      spousePairs.add([row.person_a_id,row.person_b_id].sort().join(':'));
    }
  });
  const decisionByKey = new Map(decisions.map(row =>
    [`${row.kind}:${row.person_a_id}:${row.person_b_id}`,row.status]));
  const suggestions = new Map();
  // The last of the two links is the input that made this question possible.
  const triggeringInput = (first,second) => {
    const firstTime = first.created_at || '';
    const secondTime = second.created_at || '';
    if (firstTime !== secondTime) return firstTime > secondTime ? first.id : second.id;
    return String(first.id) > String(second.id) ? first.id : second.id;
  };
  const add = (kind,a,b,childId,sourceRelationId,anchorParentId = null) => {
    if (!byId.has(a) || !byId.has(b) || a === b) return;
    const key = `${kind}:${a}:${b}`;
    if (suggestions.has(key)) return;
    suggestions.set(key, { key,kind,person_a_id:a,person_b_id:b,child_id:childId,
      anchor_parent_id:anchorParentId,source_relation_id:sourceRelationId,
      status:decisionByKey.get(key) || null,personA:byId.get(a),personB:byId.get(b) });
  };
  parentsByChild.forEach((parents,childId) => {
    const list = [...parents.keys()].sort();
    for (let i=0;i<list.length;i++) for (let j=i+1;j<list.length;j++) {
      if (!spousePairs.has(`${list[i]}:${list[j]}`)) {
        const a=list[i], b=list[j];
        add('shared_child_spouse',a,b,childId,triggeringInput(parents.get(a),parents.get(b)));
      }
    }
  });
  const spouses = relations.filter(row => row.relation_type === 'spouse')
    .sort((a,b) => Number(Boolean(a.spouse_end_reason)) - Number(Boolean(b.spouse_end_reason)));
  spouses.forEach(row => {
    for (const [parent,other] of [[row.person_a_id,row.person_b_id],[row.person_b_id,row.person_a_id]]) {
      parentsByChild.forEach((parents,childId) => {
        if (parents.size >= 2 || !parents.has(parent) || parents.has(other) || childId === other) return;
        add('spouse_child_parent',other,childId,childId,triggeringInput(row,parents.get(parent)),parent);
      });
    }
  });
  return [...suggestions.values()].filter(item => item.status !== 'declined' && item.status !== 'accepted');
}

export function authoredFamilyRelationSuggestions(suggestions, relationIds) {
  const inputIds = new Set(relationIds);
  return suggestions.filter(item => item.source_relation_id && inputIds.has(item.source_relation_id));
}

export function familyRelationPrompt(suggestions, promptPersonId) {
  if (!promptPersonId) return null;
  return suggestions.find(item => !item.status &&
    [item.person_a_id,item.person_b_id,item.child_id,item.anchor_parent_id].includes(promptPersonId)) || null;
}

export function nextMatchingRelationSuggestion(suggestions, answered, answer) {
  if (answered.kind !== 'spouse_child_parent') return null;
  return suggestions.find(item => !item.status && item.key !== answered.key
    && item.kind === answered.kind && (answer === 'no'
      ? item.child_id === answered.child_id && item.anchor_parent_id === answered.anchor_parent_id
        && item.person_a_id !== answered.person_a_id
      : item.person_a_id === answered.person_a_id)) || null;
}
