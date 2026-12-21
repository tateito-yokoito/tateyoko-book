begin;
-- Use the same active staff and project scope as studio_desk, including after handover.
create function public.studio_story_review(pid uuid, recipient uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid();
 draft book_studio.drafts;
 household uuid;
 result jsonb;
begin
 if actor is null or actor=recipient or not exists (
   select from public.admin_users where user_id=actor and is_active and role in ('owner','operator')
 ) then raise insufficient_privilege; end if;
 select d.* into draft from book_studio.drafts d
 join public.book_projects b on b.id=d.project and b.subject_person_id=d.subject and b.owner_user_id=d.account
 join public.persons p on p.id=d.subject and p.family_id=b.family_id
 where d.project=pid and d.account=recipient and b.production_method_v2='interview_staff'
 and b.status='active' and b.access_status='paid'
 and exists(select from public.user_person_links l where l.user_id=recipient and l.person_id=d.subject and l.role='self');
 if not found or public.experience_data_allowed(pid,false) is not true then raise insufficient_privilege; end if;
 select family_id into household from public.persons where id=draft.subject;
 with items as (
   select '年輪' source,draft.locked->>'id' id,draft.locked->>'title' title,draft.locked->>'body' body,
     jsonb_build_array(jsonb_build_object('bucket','audio','path',draft.locked->>'path','type','audio')) media
   where draft.stage<>'released' and draft.locked is not null
     and draft.locked->>'path' like recipient::text||'/'||(draft.locked->>'id')||'/studio-%.mp4'
   union all
   select '年輪',s.id::text,s.question_text,s.body,
     (select jsonb_agg(jsonb_build_object('bucket',m.storage_bucket,'path',m.storage_path,'type',m.asset_type) order by m.created_at)
      from public.family_free_story_media m where m.story_id=s.id and m.uploaded_by=recipient
      and m.storage_path like recipient::text||'/'||s.id::text||'/%')
   from public.family_free_stories s where s.person_id=draft.subject and s.family_id=household
     and s.created_by=recipient and s.visibility='private'
   union all
   select 'BOOK',a.id::text,coalesce(q.question_text_snapshot,q.custom_question_text,t.content,'人生の語り'),
     coalesce(nullif(a.transcript_edited,''),nullif(a.transcript_readable,''),a.transcript_clean,''),
     (select jsonb_agg(jsonb_build_object('bucket',case when m.asset_type='audio' then 'audio' else 'photos' end,
       'path',m.storage_path,'type',m.asset_type) order by m.created_at)
       from public.media_assets m where m.answer_id=a.id and m.book_project_id=pid and m.user_id=recipient
       and m.asset_type in ('audio','photo') and (m.storage_path like recipient::text||'/'||a.id::text||'/%'
         or m.storage_path like recipient::text||'/'||pid::text||'/'||a.id::text||'/%'
         or m.storage_path like 'interview-work/'||pid::text||'/%'))
   from public.answers a
   left join public.user_questions q on q.id=a.user_question_id and q.book_project_id=pid
   left join public.questions t on t.id=a.question_id
   left join public.family_ring_story_editions e on e.answer_id=a.id and e.person_id=draft.subject and e.book_project_id=pid
   where a.book_project_id=pid and a.subject_person_id=draft.subject and a.user_id=recipient
   and (a.answer_personal_only or a.access_override='private_forever' or e.visibility='private')
 ), versions as (
   select i.*,e.body as edition from items i left join public.family_ring_story_editions e
     on i.source='BOOK' and e.answer_id::text=i.id and e.person_id=draft.subject and e.book_project_id=pid
 )
 select coalesce(jsonb_agg(to_jsonb(v) order by source,id),'[]'::jsonb) into result from versions v;
 insert into book_studio.events(project,actor,action,revision) values(pid,actor,'story_review',draft.revision);
 return result;
end $$;
revoke all on function public.studio_story_review(uuid,uuid) from public,anon,authenticated;
grant execute on function public.studio_story_review(uuid,uuid) to authenticated;
commit;
