create function public.confirm_book_subject_name_readings(
  input_project_id uuid, input_family_name text, input_given_name text,
  input_family_name_kana text, input_given_name_kana text
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  confirmed jsonb;
  new_family_kana text := nullif(btrim(input_family_name_kana), '');
  new_given_kana text := nullif(btrim(input_given_name_kana), '');
begin
  if length(new_family_kana) > 100 or length(new_given_kana) > 100
    or new_family_kana ~ '[[:cntrl:]]' or new_given_kana ~ '[[:cntrl:]]' then
    raise exception 'ふりがなの入力内容を確認してください' using errcode='22023';
  end if;

  -- Keep the existing ownership checks and synchronize the same person row.
  confirmed := public.confirm_own_book_subject_name(input_project_id, input_family_name, input_given_name);
  update public.persons set family_name_kana=new_family_kana, given_name_kana=new_given_kana
    where id=(confirmed->>'person_id')::uuid;
  if not found then
    raise exception 'ふりがなを保存できませんでした' using errcode='42501';
  end if;
  return confirmed;
end;
$$;
revoke all on function public.confirm_book_subject_name_readings(uuid,text,text,text,text) from public,anon;
grant execute on function public.confirm_book_subject_name_readings(uuid,text,text,text,text) to authenticated;
