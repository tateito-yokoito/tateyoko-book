begin;
-- Opt-in per released interview. Only this RPC can change a review.
create table book_studio.proof_reviews (
  project uuid primary key references book_studio.drafts(project) on delete cascade,
  recipient uuid not null, subject uuid not null,
  revision integer not null default 1,
  finished_at timestamptz,
  notes jsonb not null default '{}',
  comments jsonb not null default '[]'
);
alter table book_studio.proof_reviews enable row level security;
revoke all on book_studio.proof_reviews from public, anon, authenticated;

create function public.book_proof_review(pid uuid, cmd text default 'read', rev integer default null, payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  d book_studio.drafts;
  r book_studio.proof_reviews;
  staff boolean;
  item jsonb;
  idx integer;
  page integer;
  body text := regexp_replace(payload->>'body','^[[:space:]　]+|[[:space:]　]+$','','g');
  tags jsonb := payload->'tags';
  snap jsonb := payload->'snapshot';
begin
  select a.* into d from book_studio.drafts a
    join public.book_projects b on b.id=a.project and b.owner_user_id=a.account and b.subject_person_id=a.subject
    join public.persons p on p.id=a.subject and p.family_id=b.family_id
    where a.project=pid and a.stage='released' and b.status='active'
      and b.production_method_v2='interview_staff' and b.access_status='paid'
      and exists(select from public.user_person_links l where l.user_id=a.account and l.person_id=a.subject and l.role='self')
    for update of a;
  if not found or actor is null or public.experience_data_allowed(pid,false) is not true
    then raise insufficient_privilege; end if;
  staff := actor<>d.account;
  -- Same operations scope as studio_story_review. Only an owner can open a round.
  if staff and not exists(select from public.admin_users where user_id=actor and is_active
    and (role='owner' or (role='operator' and cmd in ('read','note','resolve'))))
    then raise insufficient_privilege; end if;
  if exists(select from public.book_work_manifests where book_project_id=pid and confirmed_at is not null)
    then return jsonb_build_object('locked',true); end if;
  select * into r from book_studio.proof_reviews where project=pid for update;
  if not found then
    if cmd='read' then return jsonb_build_object('enabled',false); end if;
    if cmd is distinct from 'open' or not staff then raise insufficient_privilege; end if;
    insert into book_studio.proof_reviews(project,recipient,subject) values(pid,d.account,d.subject) returning * into r;
  elsif r.recipient<>d.account or r.subject<>d.subject then raise insufficient_privilege;
  elsif cmd is distinct from 'read' then
    if rev is distinct from r.revision then raise exception 'review_changed'; end if;
    if staff then
      if cmd='resolve' then
        select (n-1)::int into idx from jsonb_array_elements(r.comments) with ordinality t(c,n)
          where c->>'id'=payload->>'id';
        if idx is null then raise exception 'review_changed'; end if;
        r.comments:=jsonb_set(r.comments,array[idx::text,'resolved'],to_jsonb(not (r.comments->idx->>'resolved')::boolean));
      elsif cmd='note' and r.finished_at is null then
        page:=(payload->>'page')::int;
        if page is null or page not between 1 and 9999 or jsonb_typeof(payload->'body') is distinct from 'string' or length(body)>500 then raise exception 'invalid_note'; end if;
        r.notes:=case when body='' then r.notes-page::text else jsonb_set(r.notes,array[page::text],to_jsonb(body)) end;
      else raise insufficient_privilege;
      end if;
    elsif r.finished_at is not null then raise exception 'review_closed';
    elsif cmd='finish' then
      r.finished_at:=now();
    elsif cmd in ('send','edit','cancel') then
      if cmd<>'send' then
        select c,(n-1)::int into item,idx from jsonb_array_elements(r.comments) with ordinality t(c,n)
          where c->>'id'=payload->>'id';
        if idx is null then raise exception 'review_changed'; end if;
        r.comments:=r.comments-idx;
      end if;
      if cmd<>'cancel' then
        if jsonb_typeof(payload->'body') is distinct from 'string' or length(body) not between 1 and 2000 or jsonb_typeof(tags) is distinct from 'array'
          or jsonb_array_length(tags) not between 1 and 3 or not tags <@ '["text","omit","other"]'::jsonb
          or (select count(distinct v) from jsonb_array_elements_text(tags) v)<>jsonb_array_length(tags)
          then raise exception 'invalid_comment'; end if;
        if cmd='send' then
          page:=(snap->>'page')::int;
          if page is null or page not between 1 and 9999 or jsonb_typeof(snap->'page')<>'number'
            or length(snap::text)>100000 or jsonb_typeof(snap->'text') is distinct from 'string'
            or jsonb_typeof(snap->'title') is distinct from 'string'
            or jsonb_typeof(snap->'storyId') is distinct from 'string'
            or exists(select from jsonb_array_elements(r.comments) c where c->'snapshot'=snap)
            then raise exception 'invalid_snapshot'; end if;
          item:=jsonb_build_object('id',gen_random_uuid(),'snapshot',snap,'created',now());
        end if;
        item:=item||jsonb_build_object('body',body,'tags',tags,'updated',now(),'resolved',false);
        r.comments:=r.comments||jsonb_build_array(item);
      end if;
    else raise insufficient_privilege;
    end if;
    update book_studio.proof_reviews set comments=r.comments, notes=r.notes, finished_at=r.finished_at,
      revision=r.revision+1 where project=pid returning * into r;
  end if;
  return jsonb_build_object('enabled',true,'revision',r.revision,'finished',r.finished_at,'comments',r.comments,'notes',r.notes);
end $$;
revoke all on function public.book_proof_review(uuid,text,integer,jsonb) from public,anon;
grant execute on function public.book_proof_review(uuid,text,integer,jsonb) to authenticated;
commit;
