-- Only the initial self-registration form uses this RPC. The existing
-- tree creation RPC retains its ownership checks and per-account lock.
create function public.register_family_place_self(
  input_family_id uuid,
  input_family_name text,
  input_given_name text,
  input_birth_year integer,
  input_birth_month smallint,
  input_birth_day smallint,
  input_gender text,
  input_family_name_kana text,
  input_given_name_kana text
) returns uuid language plpgsql security invoker set search_path = '' as $$
begin
  if nullif(btrim(input_family_name), '') is null
    or nullif(btrim(input_given_name), '') is null
    or input_birth_year is null or input_birth_year not between 1800 and extract(year from current_date)
    or input_birth_month is null or input_birth_month not between 1 and 12
    or input_gender is null or input_gender not in ('male', 'female', 'undisclosed') then
    raise exception '姓・名、生年月日の年と月、性別を確認してください。' using errcode = '22023';
  end if;

  return public.create_family_tree_person_with_name_details(
    input_family_id, input_family_name, input_given_name, true,
    input_birth_year, input_birth_month, input_birth_day,
    nullif(input_gender, 'undisclosed'), null, null,
    input_family_name_kana, input_given_name_kana, null, null
  );
end;
$$;

revoke all on function public.register_family_place_self(uuid,text,text,integer,smallint,smallint,text,text,text) from public, anon;
grant execute on function public.register_family_place_self(uuid,text,text,integer,smallint,smallint,text,text,text) to authenticated;
