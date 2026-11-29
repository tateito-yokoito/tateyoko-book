begin;

-- Some environments already capture a Web BOOK introduction on confirmation.
-- Prepare that same opt-in section before hashing the immutable order source.
create function public.book_completion_intro(input_project_id uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
  with chosen as (
    select a.* from public.answers a
    join public.book_projects b on b.id=a.book_project_id and b.subject_person_id=a.subject_person_id
    join public.user_questions q on q.id=a.user_question_id and q.book_project_id=b.id
    where b.id=input_project_id and q.question_id in ('TY_ONB01','TY_ONB02','TY_ONB03')
      and public.book_answer_can_be_included(a.id)
  )
  select jsonb_build_object(
    'answers',(select coalesce(jsonb_agg(to_jsonb(a) order by a.sequence_order,a.id),'[]') from chosen a),
    'questions',(select coalesce(jsonb_agg(to_jsonb(q) order by q.id),'[]') from public.user_questions q
      where q.id in (select user_question_id from chosen)),
    'media',(select coalesce(jsonb_agg(to_jsonb(m) order by m.created_at,m.id),'[]') from public.media_assets m
      where m.book_project_id=input_project_id and m.answer_id in (select id from chosen))
  );
$$;
revoke all on function public.book_completion_intro(uuid) from public,anon,authenticated;

do $migration$
begin
  if to_regprocedure('public.web_book_intro(uuid)') is not null then
    execute $definition$
      create or replace function public.web_book_intro(p uuid)
      returns jsonb language sql stable security definer set search_path=pg_catalog,public as $intro$
        select public.book_completion_intro(p);
      $intro$;
    $definition$;
    revoke all on function public.web_book_intro(uuid) from public,anon,authenticated;
  end if;
end;
$migration$;

create function public.freeze_book_order_intro()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if exists(select 1 from pg_catalog.pg_trigger t
      where t.tgrelid='public.book_work_manifests'::regclass
        and t.tgname='capture_web_book_intro' and t.tgenabled<>'D')
    and exists(select 1 from public.book_work_manifests w
      where w.id=new.work_manifest_id and w.confirmed_at is null)
    and not (new.snapshot ? 'web_intro') then
    new.snapshot:=jsonb_set(new.snapshot,'{web_intro}',public.book_completion_intro(new.book_project_id),true);
    new.source_sha256:=encode(extensions.digest(new.snapshot::text,'sha256'),'hex');
  end if;
  return new;
end;
$$;
revoke all on function public.freeze_book_order_intro() from public,anon,authenticated;
create trigger freeze_book_order_intro before insert on public.book_order_work_snapshots
  for each row execute function public.freeze_book_order_intro();

commit;
