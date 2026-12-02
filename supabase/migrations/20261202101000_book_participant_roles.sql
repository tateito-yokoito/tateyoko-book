begin;
create function public.book_participant_roles(p uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare b public.book_projects%rowtype;
begin
 select * into b from public.book_projects where id=p and status='active';
 if auth.uid() is null or b.id is null or (
   b.owner_user_id=auth.uid() or public.family_subject(p) or exists(
    select 1 from public.project_supporters s where s.book_project_id=p
     and s.supporter_user_id=auth.uid() and s.status='active'
     and (not public.family_managed(p) or public.family_supporter(p)))) is not true
 then raise exception 'Unavailable' using errcode='42501'; end if;
 return jsonb_build_object('can_invite',family_private.can_invite_to_book(p,auth.uid()),'members',(
 with members as (
   select b.owner_user_id as account,'facilitator' as role,null::uuid as person
   union all
   select s.supporter_user_id,case s.meta_json->>'support_role' when 'co_manager' then 'co_manager'
      when 'facilitator' then 'facilitator' else 'helper' end,s.supporter_person_id
   from public.project_supporters s where s.book_project_id=p and s.status='active'
    and s.supporter_user_id<>b.owner_user_id
 ), named as (
   select m.role,m.account=auth.uid() as self,coalesce((
    select nullif(trim(n.display_name),'') from public.persons n
     where n.family_id=b.family_id and n.display_name not like '%@%' and (n.id=m.person or exists(
       select 1 from public.user_person_links l where l.person_id=n.id and l.user_id=m.account and l.role='self'))
     order by (n.id=m.person) desc nulls last,n.id limit 1),
     case when pr.name not like '%@%' then nullif(trim(pr.name),'') end,'氏名未登録') as name,
     family_private.can_invite_to_book(p,m.account) as may_invite,public.can_charge_book_completion(p,m.account) as may_pay
   from members m left join public.profiles pr on pr.id=m.account
 ) select jsonb_agg(to_jsonb(named) order by name) from named));
end;
$$;
revoke all on function public.book_participant_roles(uuid) from public,anon;
grant execute on function public.book_participant_roles(uuid) to authenticated;
commit;
