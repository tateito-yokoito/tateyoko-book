-- Read-only inventory for the four routines changed by Issue #82.
-- Run on the explicitly chosen release environment before and after migration.
select
  p.oid::regprocedure::text as signature,
  encode(extensions.digest(pg_get_functiondef(p.oid), 'sha256'), 'hex') as definition_sha256,
  p.prosecdef as security_definer,
  p.proacl::text as execution_grants
from pg_proc p
where p.oid in (
  'public.can_complete_v2_book(uuid,uuid)'::regprocedure,
  'public.complete_book_without_additional_payment(uuid,uuid,integer,uuid,text)'::regprocedure,
  'public.confirm_book_work(uuid,integer,boolean)'::regprocedure,
  'public.get_supported_book_purchase_context(uuid)'::regprocedure
)
order by signature;
