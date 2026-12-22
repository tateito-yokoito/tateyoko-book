-- Private, short-lived operator access. No customer credentials or handover changes.
create table if not exists book_studio.operator_sessions (
 id uuid primary key default gen_random_uuid(), actor uuid not null, recipient uuid not null,
 mode text not null check(mode in ('view','support','studio')), project uuid,
 opened timestamptz not null default now(), expires timestamptz not null default now()+interval '15 minutes',
 closed timestamptz, check(actor<>recipient), check(mode<>'studio' or project is not null)
);
create table if not exists book_studio.operator_log (
 session_id uuid not null references book_studio.operator_sessions,
 at_time timestamptz not null default now(), action text not null, resource uuid, previous jsonb
);
alter table book_studio.operator_sessions enable row level security;
alter table book_studio.operator_log enable row level security;
revoke all on book_studio.operator_sessions, book_studio.operator_log from public, anon, authenticated;

create index if not exists operator_log_by_session on book_studio.operator_log(session_id, action, resource);
-- Keep profile fields and adoptive tree links together on an explicit future handover.
CREATE OR REPLACE FUNCTION book_studio.write_family(fid uuid, sid uuid, changes jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r jsonb; k uuid; a uuid; b uuid;
begin
 for r in select jsonb_array_elements(changes) loop
   k:=(r->>'id')::uuid;
   if r->>'new'='graph' then
     insert into public.persons(id,family_id,display_name,birth_year)
       values(k,fid,r->>'display_name',(r->>'birth_year')::int);
   elsif r->>'new'='yes' then
     insert into public.persons(id,family_id,display_name,birth_year)
       values(k,fid,r->>'display_name',(r->>'birth_year')::int);
     a:=case r->>'role' when 'parent' then k when 'spouse' then least(k,sid) else sid end;
     b:=case when a=k then sid else k end;
     insert into public.family_person_relations(family_id,person_a_id,person_b_id,relation_type)
       values(fid,a,b,case when r->>'role'='spouse' then 'spouse' else 'parent_child' end);
   else
     update public.persons set display_name=r->>'display_name',birth_year=(r->>'birth_year')::int,updated_at=now()
       where id=k and family_id=fid and (display_name is distinct from r->>'display_name' or birth_year is distinct from (r->>'birth_year')::int);
   end if;
   if jsonb_typeof(r->'operator_profile')='object' then
     update public.persons p set (family_name,given_name,family_name_kana,given_name_kana,maiden_name,maiden_name_kana,birth_month,birth_day,birth_time,birth_historical_date,is_deceased,death_year,death_month,death_day,death_historical_date,gender,notes)=(
       select v.family_name,v.given_name,v.family_name_kana,v.given_name_kana,v.maiden_name,v.maiden_name_kana,v.birth_month,v.birth_day,v.birth_time,v.birth_historical_date,v.is_deceased,v.death_year,v.death_month,v.death_day,v.death_historical_date,v.gender,v.notes from jsonb_populate_record(p,r->'operator_profile') v
     ) where p.id=k and p.family_id=fid;
   end if;
 end loop;
 -- Materialize the private tree only after all its endpoints exist.
 -- UUID order is mandatory for spouses. Parent direction must never change.
 insert into public.family_person_relations(family_id,person_a_id,person_b_id,relation_type,parentage_kind)
 select fid, case when e.relation_type='spouse' then least(e.person_a_id,e.person_b_id) else e.person_a_id end,
   case when e.relation_type='spouse' then greatest(e.person_a_id,e.person_b_id) else e.person_b_id end,
   e.relation_type,e.parentage_kind
 from jsonb_array_elements(changes) p
 cross join lateral jsonb_to_recordset(p->'tree_links')
    e(person_a_id uuid, person_b_id uuid, relation_type text, parentage_kind text);
end $function$
;
