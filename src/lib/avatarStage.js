import { currentPersonAge } from './personAge.js';

const stageForAge = age => age < 13 ? 'child' : age < 25 ? 'young'
  : age < 56 ? 'adult' : age < 70 ? 'mature' : 'senior';

// The inferred stage is only a visual fallback. It never changes a person's
// profile, and a saved birth year always takes precedence over relationships.
export function avatarStage(person, now = new Date(), relations = [], people = [], stages) {
  if (person?.birth_year) {
    const age = currentPersonAge(person, now);
    return stageForAge(age ?? (Number(person.death_year) || now.getFullYear()) - Number(person.birth_year));
  }
  if (!person?.id) return 'unknown';
  if (stages?.has(person.id)) return stages.get(person.id);
  const personById = new Map(people.map(item => [item.id, item]));
  const referenceYear = Number(person.death_year) || now.getFullYear();
  let estimatedAge = null;
  for (const relation of relations) {
    if (relation.relation_type !== 'parent_child' || relation.person_a_id !== person.id) continue;
    const child = personById.get(relation.person_b_id);
    if (!child) continue;
    const childYear = Number(child?.birth_year);
    const childAge = childYear && childYear <= referenceYear ? referenceYear - childYear : null;
    const estimate = childAge === null ? 25 : Math.max(25, childAge + 18);
    estimatedAge = Math.max(estimatedAge || 0, estimate);
  }
  return estimatedAge === null ? 'unknown' : stageForAge(estimatedAge);
}


// Only return display categories. Keep the anchor independent of tree navigation.
export function familyAvatarStages(selfId, people = [], relations = [], now = new Date()) {
  const links = new Map(people.filter(p => p.id).map(p => [p.id, []]));
  const stages = new Map();
  if (!links.has(selfId)) return stages;
  const parents = new Set();
  for (const { person_a_id: a, person_b_id: b, relation_type: type } of relations) {
    if (!links.has(a) || !links.has(b)) continue;
    if (type !== 'parent_child' && type !== 'spouse') continue;
    const delta = type === 'parent_child' ? 1 : 0;
    if (delta) parents.add(a);
    links.get(a).push([b, delta]);
    links.get(b).push([a, -delta]);
  }
  const self = people.find(p => p.id === selfId);
  const age = self.birth_year ? (currentPersonAge(self, now) ?? now.getFullYear() - Number(self.birth_year)) : null;
  const generation = new Map([[selfId, 0]]);
  const queue = [selfId];
  for (const id of queue) {
    const level = generation.get(id);
    const stage = age != null ? stageForAge(age - 28 * level)
      : level < -1 ? 'senior' : level === -1 ? 'mature' : level === 0 ? 'adult' : 'child';
    stages.set(id, parents.has(id) && stage === 'child' ? 'adult' : stage);
    for (const [other, delta] of links.get(id)) {
      if (generation.has(other)) continue;
      generation.set(other, level + delta);
      queue.push(other);
    }
  }
  return stages;
}
