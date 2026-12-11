export function orderRecordPeople(center, people, relations) {
  const distances = new Map([[center.id, 0]]);
  const queue = [center.id];
  for (const id of queue) {
    for (const relation of relations) {
      const other = relation.person_a_id === id ? relation.person_b_id
        : relation.person_b_id === id ? relation.person_a_id : null;
      if (other && !distances.has(other)) {
        distances.set(other, distances.get(id) + 1);
        queue.push(other);
      }
    }
  }
  const distance = person => distances.get(person.id) ?? Number.MAX_SAFE_INTEGER;
  const ageGap = person => center.birth_year && person.birth_year
    ? Math.abs(center.birth_year - person.birth_year) : Number.MAX_SAFE_INTEGER;
  return [...people].sort((a,b) =>
    distance(a) - distance(b) || ageGap(a) - ageGap(b) || a.display_name.localeCompare(b.display_name, 'ja'));
}
