-- Disconnected cash orders never create a login, purchase claim or public book.
begin;
create table book_studio.cash_cases (
 id uuid primary key, number bigint generated always as identity unique,
 actor uuid not null, created_at timestamptz not null default now(),
 customer text not null, paid_on date not null, amount integer not null check(amount>0),
 details jsonb not null, receipt jsonb, refunded_at timestamptz,
 stage text not null default 'waiting' check(stage in ('waiting','editing','ready')),
 revision int not null default 1, doc jsonb not null, started jsonb,
 unique(customer,paid_on,amount)
);
create table book_studio.cash_log (
 seq bigint generated always as identity primary key, case_id uuid not null references book_studio.cash_cases,
 actor uuid not null, at timestamptz not null default now(), action text not null, info jsonb not null
);
create index cash_log_case on book_studio.cash_log(case_id,seq);
alter table book_studio.cash_cases enable row level security;
alter table book_studio.cash_log enable row level security;
revoke all on book_studio.cash_cases,book_studio.cash_log from public,anon,authenticated;

-- The Edge function verifies the bearer token and supplies the authenticated actor.
create function public.cash_desk_v1(who uuid, op text, cid uuid, data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 c book_studio.cash_cases; info jsonb:='{}'; rates jsonb; total int; discount int; edition text;
 today date:=(now() at time zone 'Asia/Tokyo')::date; n text; d date;
begin
 if not exists(select 1 from public.admin_users where user_id=who and is_active and role='owner')
 then raise exception '管理者権限が必要です'; end if;
 if op in ('list','create') then
  select jsonb_object_agg(product_code,amount_jpy) into rates from public.commerce_products
   where product_code in ('standard_bundle_v2','premium_bundle_v2','standard_extra_v2','premium_extra_v2','interview_support_v1') and is_active;
 end if;
 if op='list' then
  return jsonb_build_object('rates',rates,'rows',(select coalesce(jsonb_agg(jsonb_build_object(
    'id',id,'number',number,'customer',customer,'amount',amount,'paid_on',paid_on,'stage',stage,
    'refund',refunded_at,'issued',receipt is not null,'paper',details->>'paper') order by number desc),'[]')
    from book_studio.cash_cases));
 end if;
 if op='create' then
  n:=btrim(data->>'name'); d:=(data->>'date')::date; edition:=data->>'edition';
  discount:=(data->>'discount')::int;
  total:=(rates->>(edition||'_bundle_v2'))::int+(rates->>'interview_support_v1')::int
    +(rates->>'premium_extra_v2')::int*(data->>'premium')::int
    +(rates->>'standard_extra_v2')::int*(data->>'standard')::int-discount;
  if (char_length(n) between 1 and 60 and d<=today and isfinite(d) and edition in ('premium','standard')
     and (data->>'premium')::int between 0 and 30 and (data->>'standard')::int between 0 and 30
     and discount>=0 and total>0 and total=(data->>'amount')::int) is not true
    then raise exception '受領日・金額・最新の価格を確認してください'; end if;
  insert into book_studio.cash_cases(id,actor,customer,paid_on,amount,details,doc)
    values(cid,who,n,d,total,data||jsonb_build_object('rates',rates),jsonb_build_object('displayName',n,'stories','[]'::jsonb))
    on conflict do nothing returning * into c;
  if not found then
    if exists(select 1 from book_studio.cash_cases where id=cid and actor=who and details-'rates'=data)
    then op:='get'; else raise exception '同じ氏名・受領日・金額の受注があります。一覧を確認してください'; end if;
  end if;
 end if;
 select * into strict c from book_studio.cash_cases where id=cid for update;
 if op='get' then null;
 elsif c.refunded_at is not null then raise exception '返金済みです';
 elsif op='create' then info:=jsonb_build_object('amount',c.amount);
 elsif op='start' then
  if c.stage<>'waiting' or (length(trim(data->>'consent'))>=10 and (data->>'occurred')::timestamptz<=now() and isfinite((data->>'occurred')::timestamptz)) is not true
    then raise exception '本人承諾の記録と実施日時を確認してください'; end if;
  update book_studio.cash_cases set stage='editing',started=data where id=cid;
 elsif op in ('open','save','ready','edit') then
  if c.stage='waiting' then raise exception '制作開始前です'; end if;
  if op<>'open' then
   if c.revision is distinct from (data->>'rev')::int or (op='edit')<>(c.stage='ready')
    then raise exception '最新の原稿を開き直してください'; end if;
   if op='save' and (jsonb_typeof(data->'doc'->'stories')='array' and jsonb_array_length(data->'doc'->'stories')>0) is not true
    then raise exception '原稿を確認してください'; end if;
   update book_studio.cash_cases set revision=revision+1,
    stage=case when op='ready' then 'ready' else 'editing' end,
    doc=case when op='save' then data->'doc' else doc end where id=cid returning * into c;
   info:=jsonb_build_object('revision',c.revision);
  end if;
 elsif op='issue' then
  if c.receipt is not null or c.details->>'paper'='yes' then raise exception '発行済みです'; end if;
  update book_studio.cash_cases set receipt=data||jsonb_build_object('number','RC-'||number,'issued',today)
   where id=cid;
 elsif op='refund' then
  update book_studio.cash_cases set refunded_at=now() where id=cid;
  info:=data;
 elsif op in ('mail_request','mail_ok','mail_test','mail_failed','shared','reissue') then
  if c.receipt is null then raise exception '未発行です'; end if;
  info:=data;
 else raise exception '未対応の操作です'; end if;
 if op not in ('get','open') then
  insert into book_studio.cash_log(case_id,actor,action,info) values(cid,who,op,info);
 end if;
 if op in ('open','save','ready','edit') then
  return jsonb_build_object('name',c.customer,'id',cid,'stage',c.stage,'revision',c.revision,'doc',c.doc);
 end if;
 select * into strict c from book_studio.cash_cases where id=cid;
 return (to_jsonb(c)-'doc')||jsonb_build_object('history',(select jsonb_agg(to_jsonb(l)-'case_id' order by seq desc)
   from book_studio.cash_log l where case_id=cid));
end $$;
revoke all on function public.cash_desk_v1(uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.cash_desk_v1(uuid,text,uuid,jsonb) to service_role;

create function book_studio.cash_file(path text,writing boolean)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from book_studio.cash_cases c join public.admin_users a on a.user_id=auth.uid()
  where a.is_active and a.role='owner' and c.id::text=split_part(path,'/',2)
   and c.refunded_at is null and (c.stage='editing' or (not writing and c.stage='ready'))
   and path ~ '^cash-work/[0-9a-f-]+/[0-9a-f-]+[.](jpg|m4a)$')
$$;
revoke all on function book_studio.cash_file(text,boolean) from public,anon;
grant execute on function book_studio.cash_file(text,boolean) to authenticated;
create policy cash_read on storage.objects for select to authenticated using
 (bucket_id in ('photos','audio') and book_studio.cash_file(name,false));
create policy cash_write on storage.objects for insert to authenticated with check
 (bucket_id in ('photos','audio') and book_studio.cash_file(name,true));
commit;
