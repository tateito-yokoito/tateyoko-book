begin;

alter table public.family_person_relations
  add column spouse_end_reason text,
  add constraint family_person_relations_spouse_end_reason_check check (
    spouse_end_reason is null or (relation_type='spouse' and spouse_end_reason in ('divorced','widowed'))
  );

-- Keep the existing person editor and access checks. Creating a person and
-- recording the reason on the resulting pair succeed or roll back together.
create function public.create_family_tree_person_with_spouse_end_reason(
  input_family_id uuid,input_family_name text,input_given_name text,input_is_self boolean,
  input_birth_year integer,input_birth_month smallint,input_birth_day smallint,
  input_gender text,input_anchor_id uuid,input_relation text,
  input_family_name_kana text,input_given_name_kana text,
  input_maiden_name text,input_maiden_name_kana text,input_spouse_end_reason text
) returns uuid language plpgsql security invoker set search_path=pg_catalog as $$
declare result uuid;
begin
  if input_relation is distinct from 'spouse' or input_is_self is distinct from false
    or input_spouse_end_reason is null or input_spouse_end_reason not in ('divorced','widowed') then
    raise exception '配偶者との関係を確認してください' using errcode='22023';
  end if;
  result:=public.create_family_tree_person_with_name_details(input_family_id,input_family_name,input_given_name,
    false,input_birth_year,input_birth_month,input_birth_day,input_gender,input_anchor_id,'spouse',
    input_family_name_kana,input_given_name_kana,input_maiden_name,input_maiden_name_kana);
  update public.family_person_relations set spouse_end_reason=input_spouse_end_reason
    where family_id=input_family_id and relation_type='spouse'
      and person_a_id=least(input_anchor_id,result) and person_b_id=greatest(input_anchor_id,result);
  if not found then raise exception '配偶者との関係を保存できませんでした' using errcode='42501'; end if;
  return result;
end;
$$;
revoke all on function public.create_family_tree_person_with_spouse_end_reason(
  uuid,text,text,boolean,integer,smallint,smallint,text,uuid,text,text,text,text,text,text) from public,anon;
grant execute on function public.create_family_tree_person_with_spouse_end_reason(
  uuid,text,text,boolean,integer,smallint,smallint,text,uuid,text,text,text,text,text,text) to authenticated;

commit;
