begin;

-- Inventory is a current snapshot of actual family-app stories. Usage trends
-- still count actions in their measured periods, including edits to old stories.
create function family_private.usage_report_with_saved_inventory(
  input_from date,input_through date,input_grain text,input_include_excluded boolean,input_family uuid
)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  report jsonb;
begin
  report := family_private.usage_report(input_from,input_through,input_grain,input_include_excluded,input_family);
  return jsonb_set(report,'{rows}',coalesce((
    select jsonb_agg(item.row || jsonb_build_object('saved_family_stories',inventory.total) order by item.position)
    from jsonb_array_elements(report->'rows') with ordinality as item(row,position)
    cross join lateral (
      select count(*) total from public.family_free_stories story
      where story.family_id=(item.row->>'id')::uuid
        and (coalesce(input_include_excluded,false) or not exists(
          select 1 from family_private.usage_exclusions excluded
          where excluded.kind='account' and excluded.subject_id=story.created_by))
        and (nullif(btrim(story.body),'') is not null
          or nullif(btrim(story.transcript_raw),'') is not null
          or exists(select 1 from public.family_free_story_media media where media.story_id=story.id))
    ) inventory
  ),'[]'::jsonb));
end;
$$;
revoke all on function family_private.usage_report_with_saved_inventory(date,date,text,boolean,uuid)
  from public,anon,authenticated;

create or replace function public.family_usage_report(input_from date default null,input_through date default null,
  input_grain text default 'week',input_include_excluded boolean default false,input_family uuid default null)
returns jsonb language sql stable security definer set search_path='' as $$
  select family_private.usage_report_with_saved_inventory(input_from,input_through,input_grain,input_include_excluded,input_family);
$$;

commit;
