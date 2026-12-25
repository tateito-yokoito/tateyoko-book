-- Locked interview material has no trial slot, answer or printable media row.
create table book_studio.private_ring(
 id uuid primary key, project uuid not null references public.book_projects(id) on delete cascade,
 owner_id uuid not null references auth.users(id) on delete cascade,
 subject uuid not null references public.persons(id) on delete cascade,
 theme text not null, ordinal integer not null check(ordinal>0),
 title text not null check(length(btrim(title))>0), body text not null, audio_path text not null unique
);
alter table book_studio.private_ring enable row level security;
revoke all on book_studio.private_ring from public,anon,authenticated;

create function public.my_private_interview_ring(input_person uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'project',r.project,'title',r.title,'body',r.body,
 'path',r.audio_path,'themeLabel',r.theme,'position',r.ordinal) order by r.ordinal,r.id),'[]')
 from book_studio.private_ring r
 join book_studio.drafts d on d.project=r.project and d.stage='released' and d.subject=r.subject and d.account=r.owner_id
 where r.subject=input_person and r.owner_id=auth.uid()
 and exists(select from public.user_person_links where user_id=auth.uid() and person_id=r.subject and role='self')
$$;
revoke all on function public.my_private_interview_ring(uuid) from public,anon;
grant execute on function public.my_private_interview_ring(uuid) to authenticated;

-- Keep audio access for previously delivered legacy items.
create or replace function book_studio.ring_access(path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from book_studio.drafts d join public.family_free_stories s on s.id::text=d.locked->>'id'
   where d.locked->>'path'=path and d.stage='released' and d.account=auth.uid() and s.created_by=d.account and s.person_id=d.subject)
 or exists(select from book_studio.private_ring r join book_studio.drafts d on d.project=r.project and d.stage='released'
   and d.subject=r.subject and d.account=r.owner_id where r.audio_path=path and r.owner_id=auth.uid()
   and exists(select from public.user_person_links where user_id=auth.uid() and person_id=r.subject and role='self'))
$$;

-- Replace only the legacy allocation block, retaining all other handoff checks.
do $migration$
declare def text; start_at int; stop_at int;
begin
 def:=pg_get_functiondef('public.studio_release(uuid,integer,uuid)'::regprocedure);
 start_at:=strpos(def,'if d.locked is not null then');
 stop_at:=strpos(def,'if nullif(btrim(d.doc->>''displayName'')');
 if start_at=0 or stop_at<=start_at or strpos(substr(def,start_at,stop_at-start_at),'本人限定の年輪の空き')=0
 then raise exception 'Unexpected handoff version';end if;
 execute overlay(def placing $replacement$
 if d.locked is not null then
   for m in select value from jsonb_array_elements(jsonb_build_array(d.locked)||coalesce(d.locked->'additional','[]')) loop
     if not exists(select from public.user_person_links where user_id=recipient and person_id=d.subject and role='self')
       or not exists(select from public.families where id=b.family_id and owner_user_id=recipient)
       or not exists(select from storage.objects where bucket_id='audio' and name=m->>'path'
         and name like recipient::text||'/'||((m->>'id')::uuid)::text||'/studio-%.mp4' and (metadata->>'size')::int>0)
       or exists(select from jsonb_array_elements(d.doc->'stories') st where st->>'id'=m->>'id'
         or st->>'body'=m->>'body' or st->>'question'=m->>'title')
     then raise exception '本人限定の語りの対象・音声・原稿を確認してください';end if;
     insert into book_studio.private_ring(id,project,owner_id,subject,theme,ordinal,title,body,audio_path)
       values((m->>'id')::uuid,pid,recipient,d.subject,coalesce(nullif(btrim(m->>'themeLabel'),''),'その他の語り'),
         coalesce((m->>'position')::int,1),m->>'title',m->>'body',m->>'path');
   end loop;
 end if;
 $replacement$ from start_at for stop_at-start_at);
end $migration$;
