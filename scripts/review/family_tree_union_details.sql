alter table public.family_person_relations
  add column union_kind text,
  add column union_order_a smallint,
  add column union_order_b smallint,
  drop constraint family_person_relations_spouse_end_reason_check,
  add constraint family_relation_union_check check (
    case when relation_type='spouse' then
      coalesce(union_kind,'marriage') in ('marriage','partnership')
      and (union_order_a is null or union_order_a between 1 and 99)
      and (union_order_b is null or union_order_b between 1 and 99)
      and (spouse_end_reason is null or spouse_end_reason='widowed'
        or spouse_end_reason=case when union_kind='partnership' then 'separated' else 'divorced' end)
    else union_kind is null and union_order_a is null and union_order_b is null and spouse_end_reason is null end
  );
grant update(union_kind,union_order_a,union_order_b) on public.family_person_relations to authenticated;

create function public.create_family_tree_person_with_union(
  input_family_id uuid,input_family_name text,input_given_name text,input_is_self boolean,
  input_birth_year integer,input_birth_month smallint,input_birth_day smallint,
  input_gender text,input_anchor_id uuid,input_relation text,
  input_family_name_kana text,input_given_name_kana text,
  input_maiden_name text,input_maiden_name_kana text,input_spouse_end_reason text,
  input_union_kind text,input_anchor_order smallint,input_other_order smallint
) returns uuid language plpgsql security invoker set search_path=pg_catalog as $$
declare result uuid;
begin
  if input_relation is distinct from 'spouse' or input_is_self is distinct from false
    or input_anchor_id is null then
    raise exception '配偶者との関係を確認してください' using errcode='22023';
  end if;
  result:=public.create_family_tree_person_with_name_details(input_family_id,input_family_name,input_given_name,
    false,input_birth_year,input_birth_month,input_birth_day,input_gender,input_anchor_id,'spouse',
    input_family_name_kana,input_given_name_kana,input_maiden_name,input_maiden_name_kana);
  update public.family_person_relations set spouse_end_reason=input_spouse_end_reason,
      union_kind=input_union_kind,
      union_order_a=case when input_anchor_id<result then input_anchor_order else input_other_order end,
      union_order_b=case when input_anchor_id<result then input_other_order else input_anchor_order end
    where family_id=input_family_id and relation_type='spouse'
      and person_a_id=least(input_anchor_id,result) and person_b_id=greatest(input_anchor_id,result);
  if not found then raise exception '配偶者との関係を保存できませんでした' using errcode='42501'; end if;
  return result;
end;
$$;
revoke all on function public.create_family_tree_person_with_union(
  uuid,text,text,boolean,integer,smallint,smallint,text,uuid,text,text,text,text,text,text,text,smallint,smallint) from public,anon;
grant execute on function public.create_family_tree_person_with_union(
  uuid,text,text,boolean,integer,smallint,smallint,text,uuid,text,text,text,text,text,text,text,smallint,smallint) to authenticated;
