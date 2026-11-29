const paidAccess = ['paid','zero_paid','gifted','legacy'];
const explicitEntries = [
  'checkout','session_id','token','gift','gift_three','family_invite','family_invite_checkout',
  'supporter_invite','sharing_invite','family_connect','family','support_project','book_participation',
  'role_invite','project_role_invite','guest_trial_claim','purchase_handoff','sequence','dev','beta',
];

export function isOwnBookResumeEntry(params) {
  const entry = params.get('entry');
  return !['trial','purchase'].includes(entry) && !explicitEntries.some(key => params.has(key));
}

export function isActivePurchasedBook(project) {
  return project?.status === 'active' && paidAccess.includes(project.access_status);
}

export function familyBookShelfHref(personId, familyId) {
  if (!personId) return '/app';
  const query = new URLSearchParams({ person:personId, tab:'books' });
  if (familyId) query.set('family_group',familyId);
  return '/app?' + query;
}

export async function getBookProductionPhase(client, projectId) {
  const [work, publication] = await Promise.all([
    client.rpc('get_book_work', { input_project_id: projectId }),
    client.from('voice_publications').select('id').eq('book_project_id',projectId)
      .eq('status','published').limit(1),
  ]);
  if (publication.data?.length || work.data?.confirmed_at) {
    return publication.data?.length ? 'published' : 'confirmed';
  }
  if (work.error || !work.data || publication.error) throw work.error || publication.error || new Error('制作状況を確認できませんでした');
  return 'producing';
}

export async function ownBookResumeDestination(client, userId, storedProjectId) {
  const links = await client.from('user_person_links').select('person_id').eq('user_id',userId).eq('role','self');
  if (links.error) throw links.error;
  const people = (links.data || []).map(row => row.person_id);
  if (!people.length) return { href:'/app' };
  const { data, error } = await client.from('book_projects')
    .select('id,subject_person_id,owner_user_id,family_id,access_status,status')
    .eq('project_type','koebook').in('subject_person_id',people)
    .eq('status','active').in('access_status',paidAccess).order('created_at',{ ascending:false });
  if (error) throw error;

  const own = (data || []).filter(project => project.owner_user_id === userId);
  const preferred = own.find(project => project.id === storedProjectId);
  const projects = preferred ? [preferred, ...own.filter(project => project !== preferred)] : own;
  let finished = null;
  for (const project of projects) {
    if (await getBookProductionPhase(client,project.id) === 'producing') return { projectId:project.id };
    finished ||= project;
  }
  const target = finished || data?.[0];
  return { href:familyBookShelfHref(target?.subject_person_id,target?.family_id) };
}
