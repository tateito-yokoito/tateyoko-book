begin;

create function public.book_standard_reprint_total(input_colors jsonb)
returns integer language sql immutable strict set search_path='' as $$
  select case when jsonb_typeof(input_colors)='object' then (
    select case when count(*)=count(*) filter (
      where key in ('#a9bcb6','#c9aaa7','#e8e0d6','#182b48')
        and jsonb_typeof(value)='number' and value::text ~ '^([1-9]|[12][0-9]|30)$'
    ) then coalesce(sum(case when value::text ~ '^([1-9]|[12][0-9]|30)$' then value::text::integer end),0)::integer end
    from jsonb_each(input_colors)
  ) end
$$;

alter table public.book_cover_settings add column standard_reprints_by_color jsonb;
alter table public.book_cover_settings add constraint book_standard_reprints_by_color_valid check (
  standard_reprints_by_color is null or coalesce(public.book_standard_reprint_total(standard_reprints_by_color) between 0 and 30,false)
);

-- Use the existing immutable design snapshot for fulfilment. Older clients
-- and open orders may omit the field, which is equivalent to an unset value.
do $migration$
declare
  definition text := pg_get_functiondef('public.create_commerce_v2_completion_order(uuid,uuid,integer,integer,uuid,jsonb,jsonb,jsonb)'::regprocedure);
  snapshot_comparison text := 'or to_jsonb(cover) - ''updated_at'' is distinct from input_design_snapshot';
  prior_order_comparison text := 'o.design_snapshot is distinct from input_design_snapshot';
  pending_order_comparison text := 'o.design_snapshot=input_design_snapshot';
begin
  if strpos(definition,snapshot_comparison)=0 or strpos(definition,prior_order_comparison)=0
    or strpos(definition,pending_order_comparison)=0 then
    raise exception 'Unexpected completion order design validation';
  end if;
  definition:=replace(definition,snapshot_comparison,$clause$
    or jsonb_set(to_jsonb(cover) - 'updated_at','{standard_reprints_by_color}',
         coalesce(to_jsonb(cover.standard_reprints_by_color),'null'::jsonb))
      is distinct from jsonb_set(input_design_snapshot,'{standard_reprints_by_color}',
         coalesce(input_design_snapshot->'standard_reprints_by_color','null'::jsonb))
    or (cover.standard_reprints_by_color is not null
      and public.book_standard_reprint_total(cover.standard_reprints_by_color) is distinct from input_standard_count)
  $clause$);
  definition:=replace(definition,prior_order_comparison,$clause$
    jsonb_set(o.design_snapshot,'{standard_reprints_by_color}',coalesce(o.design_snapshot->'standard_reprints_by_color','null'::jsonb))
      is distinct from jsonb_set(input_design_snapshot,'{standard_reprints_by_color}',coalesce(input_design_snapshot->'standard_reprints_by_color','null'::jsonb))
  $clause$);
  definition:=replace(definition,pending_order_comparison,$clause$
    jsonb_set(o.design_snapshot,'{standard_reprints_by_color}',coalesce(o.design_snapshot->'standard_reprints_by_color','null'::jsonb))
      = jsonb_set(input_design_snapshot,'{standard_reprints_by_color}',coalesce(input_design_snapshot->'standard_reprints_by_color','null'::jsonb))
  $clause$);
  execute definition;

  definition:=pg_get_functiondef('public.studio_release(uuid,integer,uuid)'::regprocedure);
  if strpos(definition,'cover_photo_transform,standard_extra_copy_count,')=0
    or strpos(definition,'coalesce(cover.standard_extra_copy_count,b.ordered_standard_extra_copy_count,0),')=0 then
    raise exception 'Unexpected studio handoff design columns';
  end if;
  execute replace(replace(definition,
    'cover_photo_transform,standard_extra_copy_count,',
    'cover_photo_transform,standard_extra_copy_count,standard_reprints_by_color,'),
    'coalesce(cover.standard_extra_copy_count,b.ordered_standard_extra_copy_count,0),',
    'coalesce(cover.standard_extra_copy_count,b.ordered_standard_extra_copy_count,0),cover.standard_reprints_by_color,');
end
$migration$;

commit;
