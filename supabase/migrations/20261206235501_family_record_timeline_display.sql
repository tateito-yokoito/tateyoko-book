begin;

alter table public.family_record_assets add column timeline_person_id uuid
  references public.persons(id) on delete set null;
create index family_record_assets_timeline_person_idx on public.family_record_assets(timeline_person_id)
  where timeline_person_id is not null;

-- The existing asset update policy restricts changes to the owner. Only a
-- current record association can satisfy the timeline read below.
grant update (timeline_person_id) on public.family_record_assets to authenticated;

create or replace function public.save_family_record_shelf_with_scope(
  input_records jsonb,input_people uuid[],input_person uuid
) returns void language plpgsql security invoker set search_path='' as $$
declare entry jsonb;
begin
  perform public.save_family_record_shelf(input_records,input_people);
  for entry in select value from jsonb_array_elements(input_records) loop
    if entry ? 'sharing' then
      perform public.apply_family_record_shelf_scope(
        (entry->>'id')::uuid,input_person,entry->'sharing'->>'scope',
        array(select value::uuid from jsonb_array_elements_text(coalesce(entry->'sharing'->'groupIds','[]'))),
        (entry->'sharing'->>'individual')::boolean
      );
    end if;
    if entry ? 'display_on_timeline' then
      if (entry->>'display_on_timeline')::boolean then
        if not coalesce(input_person = any(input_people),false) then
          raise exception '年表に表示する人物を関連する人物に追加してください' using errcode='22023';
        end if;
        update public.family_record_assets
        set timeline_person_id=input_person
        where id=(entry->>'id')::uuid and event_year is not null and btrim(title)<>''
          and (timeline_person_id is null or timeline_person_id=input_person);
      else
        update public.family_record_assets set timeline_person_id=null
        where id=(entry->>'id')::uuid and timeline_person_id=input_person;
      end if;
    end if;
  end loop;
end;
$$;

create function public.list_family_record_timeline(input_person uuid,input_offset integer default 0)
returns table(id uuid,asset_type text,title text,caption text,event_year smallint,event_month smallint,event_day smallint)
language sql stable security definer set search_path='' as $$
  select a.id,a.asset_type,a.title,a.caption,a.event_year,a.event_month,a.event_day
  from family_private.read_family_record_context(input_person) a
  where a.timeline_person_id=input_person and a.removed_at is null and a.event_year is not null and btrim(a.title)<>''
    and (a.owner_user_id=auth.uid() or family_private.family_person_timeline_area_allows(a.family_id,input_person))
  order by a.event_year,a.event_month,a.event_day,a.id
  limit 100 offset greatest(input_offset,0);
$$;
revoke all on function public.list_family_record_timeline(uuid,integer) from public,anon,authenticated;
grant execute on function public.list_family_record_timeline(uuid,integer) to authenticated;

commit;
