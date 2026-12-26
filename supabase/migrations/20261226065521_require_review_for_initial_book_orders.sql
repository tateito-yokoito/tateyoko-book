begin;

do $migration$
declare
  definition text := pg_get_functiondef('public.book_ops_new_job()'::regprocedure);
  rollout_check constant text :=
    'if not exists (select 1 from public.book_ops_rollout where id and enabled) then return new; end if;';
begin
  if strpos(definition, rollout_check) = 0 then
    raise exception 'Unexpected BOOK production review gate';
  end if;

  -- An initial BOOK order must have a review case before the worker can publish.
  -- Keep the rollout setting for all other job types.
  execute replace(definition, rollout_check, $sql$
  if not exists (
    select 1 from public.commerce_orders
    where id = new.order_id and metadata->>'order_kind' = 'initial_completion'
  ) and not exists (select 1 from public.book_ops_rollout where id and enabled) then
    return new;
  end if;
  $sql$);
end
$migration$;

commit;
