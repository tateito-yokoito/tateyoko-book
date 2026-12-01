begin;
-- Remember legacy placeholders whose owner has not finished self registration yet.
alter table family_private.sharing_groups add column awaiting_owner_profile boolean not null default false;
update family_private.sharing_groups g set awaiting_owner_profile=true
where g.is_initial and g.name='我が家' and not exists
  (select from family_private.sharing_group_display_people d where d.group_id=g.id);

create function family_private.initialize_owner_display(tree uuid, grp uuid, subject uuid, label text)
returns void language plpgsql set search_path='' as $$
begin
  update family_private.sharing_groups
  set name=case when awaiting_owner_profile and name='我が家'
                then left(coalesce(nullif(regexp_replace(label,'[[:space:]　]+','','g'),'名前未登録'),'自分'),77)||'の家族'
                else name end,
      awaiting_owner_profile=false
  where id=grp;
  insert into family_private.sharing_group_display_people(group_id,person_id)
    select grp,person from family_private.immediate_family_display_people(tree,subject) person
    on conflict do nothing;
end;
$$;
revoke all on function family_private.initialize_owner_display(uuid,uuid,uuid,text) from public,anon,authenticated;

do $$
declare r record;
begin
  for r in select g.id,g.family_id,p.id as subject,p.display_name
    from family_private.sharing_groups g
    join public.families f on f.id=g.family_id and f.owner_user_id=g.created_by
    join lateral (
      select p.id,p.display_name from public.user_person_links l join public.persons p on p.id=l.person_id
      where p.family_id=f.id and l.user_id=f.owner_user_id and l.role='self'
      order by l.created_at,l.id limit 1
    ) p on true where g.awaiting_owner_profile
  loop
    perform family_private.initialize_owner_display(r.family_id,r.id,r.subject,r.display_name);
  end loop;
end;
$$;

create or replace function public.ensure_initial_family_group(input_family uuid)
returns void language plpgsql security definer set search_path='' as $$
declare subject uuid; label text; grp uuid; pending boolean;
begin
  perform 1 from public.families where id=input_family and owner_user_id=auth.uid() for update;
  if not found then raise insufficient_privilege; end if;
  select g.id,g.awaiting_owner_profile into grp,pending from family_private.sharing_groups g
    where g.family_id=input_family and g.is_initial for update;
  if grp is not null and not pending then return; end if;
  select p.id,p.display_name into subject,label
  from public.persons p join public.user_person_links l on l.person_id=p.id
  where p.family_id=input_family and l.user_id=auth.uid() and l.role='self'
  order by l.created_at,l.id limit 1;
  if subject is null then return; end if;
  if grp is null then
    grp:=family_private.create_sharing_group(input_family,left(coalesce(nullif(regexp_replace(label,'[[:space:]　]+','','g'),'名前未登録'),'自分'),77)||'の家族',true);
  end if;
  perform family_private.initialize_owner_display(input_family,grp,subject,label);
end;
$$;
commit;
