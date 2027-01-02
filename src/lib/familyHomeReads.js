// Only wrap idempotent reads. Do not repeat registrations, invitations or edits.
export async function retryFamilyRead(read) {
  try {
    const result = await read();
    if (result?.error?.code !== '57014') return result;
  } catch (error) {
    if (error?.code !== '57014') throw error;
  }
  await new Promise(resolve => setTimeout(resolve, 350));
  return read();
}

export async function readHomeRoster(client, familyId, fallback) {
  const {data,error} = await retryFamilyRead(() =>
    client.rpc('family_home_roster',{input_family:familyId}));
  // The web bundle can reach a database still running the previous schema.
  if (error?.code === 'PGRST202' || error?.code === '42883') return fallback();
  if (error) throw error;
  return data || [];
}
