begin;
create table family_private.profile_edit_drafts (
  user_id uuid not null references auth.users(id) on delete cascade,
  person_id uuid not null references public.persons(id) on delete cascade,
  base text not null, revision uuid not null, patch jsonb not null,
  primary key(user_id,person_id), check(jsonb_typeof(patch)='object' and octet_length(patch::text)<15000000)
);
revoke all on family_private.profile_edit_drafts from public,anon,authenticated;
create function public.family_profile_editor(input_person uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare p public.persons%rowtype; v text; permitted boolean; a family_private.record_audiences%rowtype;
  g uuid; d family_private.profile_edit_drafts%rowtype; visible jsonb;
begin
  if not public.family_place_access_allowed() or not public.family_tree_person_visible(input_person) then raise insufficient_privilege; end if;
  select * into strict p from public.persons where id=input_person;
  select * into a from family_private.record_audiences where profile_id=p.id;
  select group_id into g from family_private.record_audience_groups where audience_id=a.id;
  select xmin::text||':'||coalesce(a.changed_at::text,'') into v from public.persons where id=p.id;
  permitted:=public.family_ring_is_self(p.id) or exists(select from public.families f where f.id=p.family_id
    and f.owner_user_id=auth.uid() and not exists(select from public.user_person_links l where l.person_id=p.id and l.role='self'));
  select item into strict visible from public.read_family_tree_people(p.family_id) item where item->>'id'=p.id::text;
  select * into d from family_private.profile_edit_drafts where person_id=p.id and user_id=auth.uid();
  return jsonb_build_object('base',v,'person',visible,'manage',permitted,
    'audience',case when permitted then jsonb_build_object('scope',coalesce(a.scope,'private'),'group',g) end,
    'draft',case when d.revision is not null then jsonb_build_object('base',d.base,'revision',d.revision,'patch',d.patch) end);
end $$;
create function public.write_family_profile_draft(input_person uuid,input_base text,input_revision uuid,input_patch jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare d family_private.profile_edit_drafts%rowtype; next_revision uuid:=gen_random_uuid();
begin
  if not public.family_place_access_allowed() or not public.family_tree_person_visible(input_person) then raise insufficient_privilege; end if;
  perform 1 from public.persons where id=input_person for update;
  select * into d from family_private.profile_edit_drafts where user_id=auth.uid() and person_id=input_person for update;
  if input_revision is distinct from d.revision then raise exception '別の画面で下書きが更新されています'; end if;
  if input_patch is null then
    delete from family_private.profile_edit_drafts where person_id=input_person and user_id=auth.uid();
    return null;
  end if;
  insert into family_private.profile_edit_drafts values(auth.uid(),input_person,coalesce(d.base,input_base),next_revision,input_patch)
  on conflict(user_id,person_id) do update set revision=excluded.revision,patch=excluded.patch;
  return next_revision;
end $$;
create function public.commit_family_profile_draft(input_person uuid,input_revision uuid,input_portrait jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare state jsonb; p public.persons%rowtype; n public.persons%rowtype; patch jsonb; updates jsonb:='{}'; audience jsonb;
  k text; v jsonb; prev jsonb; pending text[]:='{}'; applied text[]:='{}'; managed boolean;
begin
  select * into strict p from public.persons where id=input_person for update;
  state:=public.family_profile_editor(input_person);
  if input_revision is null or (state#>>'{draft,revision}')::uuid is distinct from input_revision then raise exception '下書きが更新されています'; end if;
  if state->>'base' is distinct from state#>>'{draft,base}' then raise exception '元の情報が更新されています。下書きを確認してください'; end if;
  patch:=state#>'{draft,patch}'; managed:=(state->>'manage')::boolean; audience:=patch->'audience';
  if input_portrait is not null then
    if not managed or not patch?'portrait' then raise insufficient_privilege; end if;
    foreach k in array array['portrait_storage_path','portrait_source_storage_path'] loop
      if not exists(select from storage.objects where bucket_id='family-person-portraits' and name=input_portrait->>k
        and split_part(name,'/',1)=auth.uid()::text and split_part(name,'/',2)=input_person::text) then raise insufficient_privilege; end if;
      updates:=updates||jsonb_build_object(k,input_portrait->k);
    end loop;
  elsif patch?'portrait' then raise exception '人物写真の準備が完了していません'; end if;
  for k,v in select * from jsonb_each(patch-'portrait'-'audience') loop
    prev:=to_jsonb(p)->k;
    if k in ('family_name','given_name','birth_year','death_year') then
      if v is not distinct from prev then continue; end if;
      if v<>'null'::jsonb and (case when k in ('birth_year','death_year') then v::text !~ '^[1-9][0-9]{3}$'
        else jsonb_typeof(v)<>'string' or length(btrim(v#>>'{}')) not between 1 and 100 end) then raise exception '入力値を確認してください'; end if;
      if prev<>'null'::jsonb and not exists(select from family_private.profile_reviewers(p.id,k) id where id=auth.uid()) then
        perform public.request_family_profile_change(p.id,k,prev,v,''); pending:=array_append(pending,k); continue;
      end if;
    elsif k in ('gender','is_deceased','birth_month','birth_day','birth_time','death_month','death_day','family_name_kana','given_name_kana','maiden_name','maiden_name_kana','notes') then
      if not managed then raise insufficient_privilege; end if;
    else raise exception '対象外の項目です'; end if;
    updates:=updates||jsonb_build_object(k,v);
  end loop;
  if updates<>'{}'::jsonb then
    n:=jsonb_populate_record(p,updates);
    if n.birth_year>n.death_year then raise exception '生年と没年を確認してください'; end if;
    update public.persons set family_name=n.family_name,given_name=n.given_name,
      display_name=case when updates ?| array['family_name','given_name'] then coalesce(nullif(concat_ws(' ',n.family_name,n.given_name),''),'名前未登録') else p.display_name end,
      gender=n.gender,is_deceased=n.is_deceased,birth_year=n.birth_year,birth_month=n.birth_month,birth_day=n.birth_day,birth_time=n.birth_time,
      death_year=n.death_year,death_month=n.death_month,death_day=n.death_day,family_name_kana=n.family_name_kana,given_name_kana=n.given_name_kana,
      maiden_name=n.maiden_name,maiden_name_kana=n.maiden_name_kana,notes=n.notes,portrait_storage_path=n.portrait_storage_path,
      portrait_source_storage_path=n.portrait_source_storage_path where id=p.id;
    applied:=array(select jsonb_object_keys(updates));
  end if;
  if audience is not null then
    perform public.set_family_record_audience('profile',p.id,audience->>'scope',(audience->>'group')::uuid);
    applied:=array_append(applied,'audience');
  end if;
  delete from family_private.profile_edit_drafts where person_id=p.id and user_id=auth.uid();
  return jsonb_build_object('applied',applied,'pending',pending);
end $$;
revoke all on function public.family_profile_editor(uuid),public.write_family_profile_draft(uuid,text,uuid,jsonb),public.commit_family_profile_draft(uuid,uuid,jsonb) from public,anon;
grant execute on function public.family_profile_editor(uuid),public.write_family_profile_draft(uuid,text,uuid,jsonb),public.commit_family_profile_draft(uuid,uuid,jsonb) to authenticated;
commit;
