type Person = { id: string; display_name: string; gender?: string };
type Relation = {
  person_a_id: string;
  person_b_id: string;
  relation_type: string;
  spouse_end_reason?: string;
};

export async function storyRequestRecipients(client: any, book: { family_id?: string; subject_person_id?: string }) {
  const { family_id: family, subject_person_id: subject } = book;
  if (!family || !subject) return [];
  const { data: people, error } = await client.rpc("read_family_tree_people", { input_family: family });
  if (error) throw error;
  const named = (people || []).filter((person: Person) =>
    person.id !== subject && person.display_name?.trim() && person.display_name.trim() !== "名前未登録");
  if (!named.length) return [];
  const { data, error: relationError } = await client.from("family_person_relations")
    .select("person_a_id,person_b_id,relation_type,spouse_end_reason")
    .eq("family_id", family).is("archived_at", null);
  if (relationError) throw relationError;
  const relations: Relation[] = data || [];
  const visible = new Set<string>([subject, ...(people || []).map((person: Person) => person.id)]);
  const parents = new Map<string, Set<string>>();
  for (const link of relations) {
    if (link.relation_type !== "parent_child" || !visible.has(link.person_a_id) || !visible.has(link.person_b_id)) continue;
    const existing = parents.get(link.person_b_id) || new Set<string>();
    existing.add(link.person_a_id);
    parents.set(link.person_b_id, existing);
  }
  const subjectParents = parents.get(subject) || new Set<string>();
  const grandparents = new Set([...subjectParents].flatMap(id => [...(parents.get(id) || [])]));
  return named.map((person: Person) => {
    const personParents = parents.get(person.id) || new Set<string>();
    const spouse = relations.find(link => link.relation_type === "spouse" &&
      ((link.person_a_id === subject && link.person_b_id === person.id) ||
       (link.person_b_id === subject && link.person_a_id === person.id)));
    const gendered = (male: string, female: string, neutral: string) =>
      person.gender === "male" ? male : person.gender === "female" ? female : neutral;
    const relationship = subjectParents.has(person.id) ? gendered("父", "母", "親")
      : personParents.has(subject) ? gendered("息子", "娘", "子ども")
      : spouse ? (spouse.spouse_end_reason === "divorced" ? "元配偶者" : gendered("夫", "妻", "配偶者・パートナー"))
      : grandparents.has(person.id) ? gendered("祖父", "祖母", "祖父母")
      : [...personParents].some(id => subjectParents.has(id)) ? "きょうだい"
      : "";
    return { id: person.id, name: person.display_name.trim(), relationship };
  });
}
