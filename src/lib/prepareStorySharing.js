// A failed setup must not broaden the audience or overwrite a saved choice.
export async function prepareStorySharing(client, personId) {
  const args = { input_person: personId };
  try {
    const result = await client.rpc('prepare_story_sharing', args);
    if (!result.error) return result;
  } catch {
    // Re-read after an ambiguous network failure. Never repeat a write here.
  }
  const result = await client.rpc('family_person_ring_area', args);
  if (!result.data || result.error) return result;
  const data = result.data;
  return { data: { ...data, setupFailed: true,
    ...(!data.configured && { scope: 'private', group_ids: [] }) } };
}

export function soloGroupHint(groups, ids) {
  return ids.length === 1 && groups.some(group => group.id === ids[0] && group.solo_admin)
    ? '現在の参加者は、あなたのみです。あとから家族を招待できます。' : '';
}
