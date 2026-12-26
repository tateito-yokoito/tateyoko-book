begin;

-- Keep the queue entry so a portrait can still expire after it is detached.
-- Coordinate new references with cleanup's claim on the same queue row.
create function book_studio.lock_draft_family_portraits()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  previous_portraits jsonb;
  portrait record;
begin
  if tg_op = 'UPDATE' then
    previous_portraits := old.family_setup->'setup'->'portraits';
  end if;

  for portrait in
    select person_id, object_path
    from jsonb_each_text(coalesce(nullif(new.family_setup->'setup'->'portraits', 'null'), '{}'))
      as portraits(person_id, object_path)
    where object_path is not null
      and object_path is distinct from previous_portraits->>person_id
    order by object_path
  loop
    perform family_private.lock_family_media_reference('family-person-portraits', portrait.object_path);
    if not exists (
      select from storage.objects
      where bucket_id = 'family-person-portraits' and name = portrait.object_path
    ) then
      raise exception '保存ファイルが見つかりません。もう一度アップロードしてください。'
        using errcode = 'PT409';
    end if;
  end loop;
  return new;
end;
$$;

revoke all on function book_studio.lock_draft_family_portraits() from public, anon, authenticated;

create trigger studio_draft_family_portraits_reference
before insert or update of family_setup on book_studio.drafts
for each row when (new.stage in ('editing', 'ready'))
execute function book_studio.lock_draft_family_portraits();

do $$
declare
  definition text := pg_get_functiondef('family_private.family_storage_sweep_eligible(text,text,uuid,text)'::regprocedure);
  marker text := 'when ''family-person-portraits'' then not exists';
begin
  if (length(definition) - length(replace(definition, marker, ''))) / length(marker) <> 1 then
    raise exception 'Unexpected family portrait cleanup predicate';
  end if;
  execute replace(definition, marker, $predicate$when 'family-person-portraits' then not exists (
      select from book_studio.drafts d
      where d.project::text = split_part(input_path, '/', 1)
        and d.stage in ('editing', 'ready')
        and d.family_setup->'setup'->'portraits'->>split_part(input_path, '/', 2) = input_path
    ) and not exists$predicate$);
end;
$$;

commit;
