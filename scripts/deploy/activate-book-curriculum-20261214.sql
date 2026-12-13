begin;
lock table public.question_sets in share row exclusive mode;
do $activate$
declare
  current_set uuid;
begin
  select id into strict current_set
  from public.question_sets
  where product_type='koebook' and is_active and code='koebook_20261214';
  if (select count(*) from public.question_set_items where question_set_id=current_set and is_active)<>21
    then raise exception 'The new question set does not contain exactly 21 basic questions'; end if;
  if (select count(*) from public.questions where is_active and meta_json->>'curriculum_version'='koebook_20261214'
      and meta_json->>'question_role'='theme_extra')<>27
    then raise exception 'The new catalogue does not contain exactly 27 extra questions'; end if;
  update public.question_sets set is_default=false where product_type='koebook'
    and is_default and id<>current_set;
  update public.question_sets set is_default=true where id=current_set and not is_default;
end;
$activate$;
commit;
