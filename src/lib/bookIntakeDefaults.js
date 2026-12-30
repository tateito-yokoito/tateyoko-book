import {ageBand,relationOf} from '../../supabase/functions/_shared/bookIntake.js'
async function read(request){
  try { return (await request())?.data } catch { return null }
}
export async function bookIntakeDefaults(client,{projectId,personId,own,gift,consultationId}){
  const user=(await read(()=>client.auth.getUser()))?.user
  if(!user) return {}
  const [previous,profile,project,links]=await Promise.all([
    read(()=>client.functions.invoke('get-commerce-v2-consultation',{body:{action:'intake_defaults',projectId:gift?null:projectId,consultationId}})),
    read(()=>client.from('profiles').select('name,display_name,email').eq('id',user.id).maybeSingle()),
    !gift && projectId && !personId && read(()=>client.from('book_projects').select('subject_person_id').eq('id',projectId).maybeSingle()),
    !gift && read(()=>client.from('user_person_links').select('person_id').eq('user_id',user.id).eq('role','self')),
  ])
  const self=(links||[]).map(l=>l.person_id)
  const id=!gift && (personId||project?.subject_person_id||(own && self.length===1 && self[0]))
  const person=id && await read(()=>client.from('persons').select('id,gender,birth_year,birth_month,birth_day,display_name').eq('id',id).maybeSingle())
  const parents=ids=>read(()=>client.from('family_person_relations').select('person_a_id,person_b_id,parentage_kind,relation_type,archived_at').eq('relation_type','parent_child').is('archived_at',null).in('person_b_id',ids))
  let edges=[]
  if(person && self.length && !self.includes(id)){
    edges=await parents(self)||[]
    if(edges.length) edges.push(...(await parents(edges.map(e=>e.person_a_id))||[]))
  }
  const prior=previous?.defaults||{}
  return {...prior,name:[prior.name,profile?.name,profile?.display_name,user.user_metadata?.full_name].find(n=>n?.trim() && n.trim()!=='あなた')||'',
    email:prior.email||user.email||profile?.email||'',phone:prior.phone||user.phone?.replace(/^\+?81/,'0')||'',
    relation:relationOf(person,self,edges)||prior.relation||(own&&!gift&&!personId&&!project?.subject_person_id?'ご自身':''),
    age:ageBand(person)||prior.age||'',subjectName:person?.display_name||''}
}
