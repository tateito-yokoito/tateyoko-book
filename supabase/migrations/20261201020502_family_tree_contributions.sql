begin;
create table family_private.tree_contributors(
  person_id uuid primary key references public.persons(id),
  registered_by uuid not null references auth.users(id),
  registered_at timestamptz not null default now()
);
create table family_private.relation_contributors(
  relation_id uuid primary key references public.family_person_relations(id),
  registered_by uuid not null references auth.users(id),
  registered_at timestamptz not null default now()
);
alter table family_private.tree_contributors enable row level security;
alter table family_private.relation_contributors enable row level security;
revoke all on family_private.tree_contributors,family_private.relation_contributors from public,anon,authenticated;
create function family_private.remember_contributor() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is not null then
   if tg_table_name='persons' then insert into family_private.tree_contributors values(new.id,auth.uid(),now());
   else insert into family_private.relation_contributors values(new.id,auth.uid(),now()); end if;
 end if;
 return new;
end;
$$;
create trigger person_added_contributor after insert on public.persons for each row execute function family_private.remember_contributor();
create trigger relation_added_contributor after insert on public.family_person_relations for each row execute function family_private.remember_contributor();
revoke all on function family_private.remember_contributor() from public,anon,authenticated;

create function public.contribute_family_relative(input_family uuid,input_anchor uuid,input_relation text,input_family_name text,input_given_name text)
returns uuid language plpgsql security definer set search_path='' as $$
declare person uuid; a uuid; b uuid; relative_gender text;
begin
  if not family_private.tree_member(input_family,auth.uid()) or not public.family_place_access_allowed()
    or not public.family_tree_person_visible(input_anchor) or not exists(select 1 from public.persons where id=input_anchor and family_id=input_family)
    then raise exception '家系図への参加が必要です' using errcode='42501'; end if;
  if input_relation is null or input_relation not in ('father','mother','parent','child','spouse')
    or length(coalesce(input_family_name,''))>100 or length(coalesce(input_given_name,''))>100 then raise exception '続柄と名前を確認してください'; end if;
  relative_gender:=case input_relation when 'father' then 'male' when 'mother' then 'female' end;
  insert into public.persons(family_id,display_name,family_name,given_name,gender)
    values(input_family,coalesce(nullif(concat_ws(' ',nullif(btrim(input_family_name),''),nullif(btrim(input_given_name),'')),''),'名前未登録'),
      nullif(btrim(input_family_name),''),nullif(btrim(input_given_name),''),relative_gender) returning id into person;
  a:=case when input_relation in ('father','mother','parent') then person when input_relation='spouse' then least(input_anchor,person) else input_anchor end;
  b:=case when input_relation in ('father','mother','parent') then input_anchor when input_relation='spouse' then greatest(input_anchor,person) else person end;
  insert into public.family_person_relations(family_id,person_a_id,person_b_id,relation_type)
    values(input_family,a,b,case when input_relation='spouse' then 'spouse' else 'parent_child' end);
  return person;
end;
$$;
create function public.fill_family_basic_field(input_person uuid,input_field text,input_value text)
returns void language plpgsql security definer set search_path='' as $$
declare p public.persons%rowtype; value text:=nullif(btrim(input_value),'');
begin
 select * into p from public.persons where id=input_person for update;
 if not public.family_tree_person_visible(input_person) or not public.family_place_access_allowed()
   then raise exception '権限がありません' using errcode='42501'; end if;
 if input_field is null or input_field not in ('family_name','given_name','birth_year','death_year') or value is null or length(value)>100
   then raise exception '項目と入力値を確認してください'; end if;
 if to_jsonb(p)->input_field is distinct from 'null'::jsonb then raise exception '既に入力されています。変更リクエストを送ってください'; end if;
 if input_field in ('birth_year','death_year') then
   if value !~ '^[1-9][0-9]{3}$' or (input_field='death_year' and value::int<p.birth_year) or
      (input_field='birth_year' and value::int>p.death_year) then raise exception '生年と没年を確認してください'; end if;
   execute format('update public.persons set %I=$1 where id=$2',input_field) using value::int,input_person;
 else
   execute format('update public.persons set %I=$1,display_name=concat_ws('' '',%s,%s) where id=$2',input_field,
      case when input_field='family_name' then '$1' else 'family_name' end,
      case when input_field='given_name' then '$1' else 'given_name' end) using value,input_person;
 end if;
end;
$$;
revoke all on function public.contribute_family_relative(uuid,uuid,text,text,text),public.fill_family_basic_field(uuid,text,text) from public,anon;
grant execute on function public.contribute_family_relative(uuid,uuid,text,text,text),public.fill_family_basic_field(uuid,text,text) to authenticated;
commit;
