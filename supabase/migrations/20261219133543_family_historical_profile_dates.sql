begin;

alter table public.persons
  add column birth_historical_date jsonb,
  add column death_historical_date jsonb,
  add constraint persons_birth_historical_date_valid check (
    case when birth_historical_date is null then true
      when jsonb_typeof(birth_historical_date)='object' and birth_historical_date->>'year' ~ '^[1-9][0-9]?$'
      then coalesce(
        birth_month is null and birth_day is null
        and (birth_historical_date->>'year')::integer <= (case birth_historical_date->>'era' when '明治' then 5 when '慶応' then 4 when '元治' then 2 when '文久' then 4 when '万延' then 2 when '安政' then 7 when '嘉永' then 7 when '弘化' then 5 when '天保' then 15 when '文政' then 13 when '文化' then 15 when '享和' then 4 when '寛政' then 13 when '天明' then 9 when '安永' then 10 end)
        and birth_year = (case birth_historical_date->>'era' when '明治' then 1868 when '慶応' then 1865 when '元治' then 1864 when '文久' then 1861 when '万延' then 1860 when '安政' then 1854 when '嘉永' then 1848 when '弘化' then 1844 when '天保' then 1830 when '文政' then 1818 when '文化' then 1804 when '享和' then 1801 when '寛政' then 1789 when '天明' then 1781 when '安永' then 1772 end) + (birth_historical_date->>'year')::integer - 1
        and coalesce(birth_historical_date->>'month','') ~ '^([1-9]|1[0-2])?$'
        and coalesce(birth_historical_date->>'day','') ~ '^([1-9]|[12][0-9]|30)?$'
        and jsonb_typeof(birth_historical_date->'leap')='boolean'
        and (birth_historical_date->>'month' is not null or (birth_historical_date->>'day' is null and birth_historical_date->'leap'='false'::jsonb)),
        false)
      else false end
  ),
  add constraint persons_death_historical_date_valid check (
    case when death_historical_date is null then true
      when jsonb_typeof(death_historical_date)='object' and death_historical_date->>'year' ~ '^[1-9][0-9]?$'
      then coalesce(
        death_month is null and death_day is null
        and (death_historical_date->>'year')::integer <= (case death_historical_date->>'era' when '明治' then 5 when '慶応' then 4 when '元治' then 2 when '文久' then 4 when '万延' then 2 when '安政' then 7 when '嘉永' then 7 when '弘化' then 5 when '天保' then 15 when '文政' then 13 when '文化' then 15 when '享和' then 4 when '寛政' then 13 when '天明' then 9 when '安永' then 10 end)
        and death_year = (case death_historical_date->>'era' when '明治' then 1868 when '慶応' then 1865 when '元治' then 1864 when '文久' then 1861 when '万延' then 1860 when '安政' then 1854 when '嘉永' then 1848 when '弘化' then 1844 when '天保' then 1830 when '文政' then 1818 when '文化' then 1804 when '享和' then 1801 when '寛政' then 1789 when '天明' then 1781 when '安永' then 1772 end) + (death_historical_date->>'year')::integer - 1
        and coalesce(death_historical_date->>'month','') ~ '^([1-9]|1[0-2])?$'
        and coalesce(death_historical_date->>'day','') ~ '^([1-9]|[12][0-9]|30)?$'
        and jsonb_typeof(death_historical_date->'leap')='boolean'
        and (death_historical_date->>'month' is not null or (death_historical_date->>'day' is null and death_historical_date->'leap'='false'::jsonb)),
        false)
      else false end
  );

create or replace function public.create_family_place_person_profile(
  input_family_id uuid,
  input_family_name text,
  input_given_name text,
  input_is_self boolean default false,
  input_birth_year integer default null,
  input_birth_month smallint default null,
  input_birth_day smallint default null
) returns uuid language plpgsql security definer set search_path=public,auth as $$
declare
  result uuid;
  surname text := nullif(btrim(input_family_name),'');
  given text := nullif(btrim(input_given_name),'');
  full_name text;
begin
  full_name := btrim(concat_ws(' ',surname,given));
  if length(full_name) > 100
    or length(coalesce(surname,'')) > 100 or length(coalesce(given,'')) > 100 then
    raise exception 'Name is too long';
  end if;
  if (input_birth_year is not null and input_birth_year not between 1772 and 2200)
    or (input_birth_month is not null and input_birth_month not between 1 and 12)
    or (input_birth_day is not null and input_birth_day not between 1 and 31) then
    raise exception 'Invalid birth date';
  end if;
  if coalesce(input_is_self,false) then
    perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
    select l.person_id into result from public.user_person_links l
      where l.user_id=auth.uid() and l.role='self' order by l.created_at,l.id limit 1;
    if result is not null then return result; end if;
  end if;
  full_name := coalesce(nullif(full_name,''),'名前未登録');
  result := public.create_family_place_person(input_family_id,full_name,input_is_self);
  update public.persons set family_name=surname,given_name=given,
    display_name=full_name,birth_year=input_birth_year,
    birth_month=input_birth_month,birth_day=input_birth_day
    where id=result and family_id=input_family_id;
  if not found then raise exception 'Person was not created'; end if;
  return result;
end;
$$;

create or replace function family_private.read_family_tree_people(input_family uuid)
returns setof jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'id',p.id,'family_id',p.family_id,'display_name',case when sharing.unified and not sharing.allowed then '非公開の人物' else p.display_name end,
    'created_at',p.created_at,'profile_hidden',sharing.unified and not sharing.allowed,
    'profile_read_only',public.family_person_managed(p.id) and not public.family_person_creator(p.id),
    'book_in_production',exists (
      select 1 from public.book_projects b
      where b.family_id=p.family_id and b.subject_person_id=p.id and b.project_type='koebook'
        and b.status='active' and b.access_status in ('paid','zero_paid','gifted','legacy')
        and not exists (select 1 from public.book_work_manifests w
          where w.book_project_id=b.id and w.confirmed_at is not null)
        and not exists (select 1 from public.voice_publications v
          where v.book_project_id=b.id and v.status='published')
    ))
    || case when not sharing.unified or sharing.allowed then jsonb_build_object(
      'given_name',p.given_name,'family_name',p.family_name,
      'birth_year',p.birth_year,'death_year',p.death_year,'is_deceased',p.is_deceased,
      'portrait_storage_path',p.portrait_storage_path,'gender',p.gender)
    else '{}'::jsonb end
    || case when sharing.allowed then jsonb_build_object(
      'birth_month',p.birth_month,'birth_day',p.birth_day,'birth_time',p.birth_time,
      'death_month',p.death_month,'death_day',p.death_day,'notes',p.notes,
      'birth_historical_date',p.birth_historical_date,'death_historical_date',p.death_historical_date,
      'family_name_kana',p.family_name_kana,'given_name_kana',p.given_name_kana,
      'maiden_name',p.maiden_name,'maiden_name_kana',p.maiden_name_kana)
    else '{}'::jsonb end
    || case when sharing.manager or (not sharing.unified and f.owner_user_id=auth.uid())
      then jsonb_build_object('portrait_source_storage_path',p.portrait_source_storage_path)
      else '{}'::jsonb end
  from public.persons p join public.families f on f.id=p.family_id
  left join family_private.record_audiences a on a.profile_id=p.id
  left join family_private.basic_profile_sharing b on b.person_id=p.id
  cross join lateral (
    select family_private.profile_manager(p.id,f.owner_user_id) manager
  ) rights
  cross join lateral (
    select b.person_id is not null unified, rights.manager,
      rights.manager or case when b.person_id is not null and a.id is null then true
        else coalesce(family_private.audience_allows(a),false) end allowed
  ) sharing
  where p.family_id=input_family and family_private.tree_member(input_family,auth.uid())
  order by p.created_at,p.id;
$$;

create or replace function public.commit_family_profile_draft(input_person uuid,input_revision uuid,input_portrait jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare state jsonb; p public.persons%rowtype; n public.persons%rowtype; patch jsonb; updates jsonb:='{}'; audience jsonb;
  k text; v jsonb; prev jsonb; pending text[]:='{}'; applied text[]:='{}'; managed boolean;
begin
  select * into strict p from public.persons where id=input_person for update;
  state:=public.family_profile_editor(input_person);
  if input_revision is null or (state#>>'{draft,revision}')::uuid is distinct from input_revision then raise exception '下書きが更新されています'; end if;
  if state->>'base' is distinct from state#>>'{draft,base}' then raise exception '元の情報が更新されています。下書きを確認してください'; end if;
  patch:=state#>'{draft,patch}'; managed:=(state->>'manage')::boolean; audience:=patch->'audience';
  if (state#>>'{person,profile_hidden}')='true' then raise insufficient_privilege; end if;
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
    elsif k in ('gender','is_deceased','birth_month','birth_day','birth_time','death_month','death_day','birth_historical_date','death_historical_date','family_name_kana','given_name_kana','maiden_name','maiden_name_kana','notes') then
      if not managed then raise insufficient_privilege; end if;
    else raise exception '対象外の項目です'; end if;
    updates:=updates||jsonb_build_object(k,v);
  end loop;
  if updates<>'{}'::jsonb then
    n:=jsonb_populate_record(p,updates);
    if (patch?'birth_historical_date' and 'birth_year'=any(pending)) or
       (patch?'death_historical_date' and 'death_year'=any(pending)) then
      raise exception '旧暦の年月日は、生年・没年を直接編集できる方が保存してください';
    end if;
    if n.birth_year>n.death_year then raise exception '生年と没年を確認してください'; end if;
    update public.persons set family_name=n.family_name,given_name=n.given_name,
      display_name=case when updates ?| array['family_name','given_name'] then coalesce(nullif(concat_ws(' ',n.family_name,n.given_name),''),'名前未登録') else p.display_name end,
      gender=n.gender,is_deceased=n.is_deceased,birth_year=n.birth_year,birth_month=n.birth_month,birth_day=n.birth_day,birth_time=n.birth_time,
      death_year=n.death_year,death_month=n.death_month,death_day=n.death_day,
      birth_historical_date=n.birth_historical_date,death_historical_date=n.death_historical_date,
      family_name_kana=n.family_name_kana,given_name_kana=n.given_name_kana,
      maiden_name=n.maiden_name,maiden_name_kana=n.maiden_name_kana,notes=n.notes,portrait_storage_path=n.portrait_storage_path,
      portrait_source_storage_path=n.portrait_source_storage_path where id=p.id;
    applied:=array(select jsonb_object_keys(updates));
  end if;
  if audience is not null then
    if not managed then raise insufficient_privilege; end if;
    perform public.set_family_record_audience('profile',p.id,audience->>'scope',(audience->>'group')::uuid);
    if audience->'unified'='true'::jsonb then
      insert into family_private.basic_profile_sharing(person_id) values(p.id) on conflict do nothing;
    end if;
    applied:=array_append(applied,'audience');
  end if;
  delete from family_private.profile_edit_drafts where person_id=p.id and user_id=auth.uid();
  return jsonb_build_object('applied',applied,'pending',pending);
end $$;

commit;
