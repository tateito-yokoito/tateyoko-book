// Measurement is best effort and never changes the outcome of a family action.
export function measureFamilyUsage(client, familyId, kind, source = null, resourceId = null, personId = null) {
  if (!client || !familyId) return;
  void Promise.resolve().then(() => client.rpc('record_family_usage', {
    input_family: familyId, input_kind: kind, input_source: source,
    input_resource: resourceId, input_person: personId,
  })).catch(() => {});
}
