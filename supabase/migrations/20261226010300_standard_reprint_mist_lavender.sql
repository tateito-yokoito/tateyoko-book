-- Keep ivory order snapshots valid while allowing mist lavender for new reprints.
create or replace function public.book_standard_reprint_total(input_colors jsonb)
returns integer language sql immutable strict set search_path='' as $$
  select case when jsonb_typeof(input_colors)='object' then (
    select case when count(*)=count(*) filter (
      where key in ('#a9bcb6','#c9aaa7','#e8e0d6','#182b48','#9a99b2')
        and jsonb_typeof(value)='number' and value::text ~ '^([1-9]|[12][0-9]|30)$'
    ) then coalesce(sum(case when value::text ~ '^([1-9]|[12][0-9]|30)$' then value::text::integer end),0)::integer end
    from jsonb_each(input_colors)
  ) end
$$;
