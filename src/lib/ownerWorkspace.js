// Use the same family BOOK components for linked owners of earlier, unbound
// projects. All reads run as the owner under RLS. Never fall back on a failed
// membership check or substitute an owner for a supporter.
export function ownerWorkspace(client, projectId) {
  if(!client.operator && import.meta.env.VITE_PUBLIC_TEST_MODE!=='true')return client
  let owner
  async function lookup(){
    const {data:bound,error}=await client.rpc('family_managed',{p:projectId})
    if(error||bound!==false)return null
    const uid=(await client.auth.getSession()).data?.session?.user?.id
    if(!uid)return null
    const {data:b}=await client.from('book_projects').select('subject_person_id,title,access_status,status').eq('id',projectId).eq('owner_user_id',uid).eq('project_type','koebook').maybeSingle()
    if(!b||b.status!=='active'||!['paid','legacy','gifted','zero_paid'].includes(b.access_status))return null
    const {data:link}=await client.from('user_person_links').select('person_id').eq('user_id',uid).eq('person_id',b.subject_person_id).maybeSingle()
    if(!link)return null
    const {data:person}=await client.from('persons').select('display_name').eq('id',link.person_id).maybeSingle()
    return {legacyOwner:true,project_id:projectId,person_id:link.person_id,name:person?.display_name||b.title,role:'subject'}
  }
  const api=Object.create(client)
  api.rpc=async(name,args={})=>{
    if(name==='family_list_workspaces'||(name==='family_journey'&&args.p===projectId)){
      const row=await (owner??=lookup())
      if(row){
        if(name==='family_list_workspaces')return {data:[row],error:null}
        const load=t=>client.from(t).select('*').eq('book_project_id',projectId)
        const [q,a,m]=await Promise.all([load('user_questions').eq('is_active',true).order('sequence_order'),load('answers').order('created_at'),load('media_assets').order('created_at')])
        const error=q.error||a.error||m.error
        if(error)return {data:null,error}
        const questions=q.data.map(v=>({...v,text:v.custom_question_text||v.question_text_snapshot,chapter:v.chapter_title_snapshot||v.chapter,available:true}))
        const answers=a.data.map(v=>({...v,question_id:v.user_question_id,text:v.transcript_edited??v.transcript_readable??v.transcript_clean??v.transcript_raw,media:m.data.filter(t=>t.answer_id===v.id).map(t=>({...t.meta_json,kind:t.asset_type,path:t.storage_path}))}))
        return {data:{...row,subject_name:row.name,can_produce:true,access:{paid:true,can_create:true,main_started_at:true,production_started_at:true},questions,answers},error:null}
      }
    }
    return client.rpc(name,args)
  }
  return api
}
