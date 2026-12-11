begin;
create table family_private.invited_groups(
  invitation_id uuid not null references family_private.household_invites(id) on delete cascade,
  group_id uuid not null references family_private.sharing_groups(id),
  primary key(invitation_id,group_id)
);
alter table family_private.invited_groups enable row level security;
revoke all on family_private.invited_groups from public,anon,authenticated;

create function public.issue_family_group_invitation(input_person uuid,input_include_family boolean,input_books jsonb,input_email text,input_line boolean,input_groups uuid[])
returns jsonb language plpgsql security definer set search_path='' as $$
declare issued jsonb; target uuid; tree uuid; token text; invitation uuid; expires timestamptz;
begin
  select family_id into tree from public.persons where id=input_person for update;
  if tree is null or not family_private.tree_member(tree,auth.uid()) or not public.family_tree_person_visible(input_person)
    or coalesce(cardinality(input_groups),0) not between 1 and 20 or input_include_family is null
    or jsonb_typeof(input_books) is distinct from 'array' then raise exception '招待内容を確認してください' using errcode='42501'; end if;
  if exists(select 1 from unnest(input_groups) g where not exists(select 1 from family_private.sharing_groups s
    join family_private.sharing_group_members m on m.group_id=s.id and m.user_id=auth.uid() and m.is_admin
    where s.id=g and s.family_id=tree)) then raise exception 'グループの招待権限がありません' using errcode='42501'; end if;
  if not input_include_family then
    select l.user_id into strict target from public.user_person_links l where l.person_id=input_person and l.role='self';
    if target=auth.uid() or not family_private.tree_member(tree,target) then raise exception '先に家系図に招待してください'; end if;
  end if;
  if input_include_family or jsonb_array_length(input_books)>0 then
    issued:=family_private.issue_household_invitation(input_person,input_include_family,input_books,input_email,input_line);
    invitation:=(issued->>'id')::uuid;
  else
    -- Already-bound tree member. No identity claim or BOOK grant is inferred.
    if (select count(*) from family_private.household_invites where issuer_id=auth.uid() and created_at>now()-interval '15 minutes')>=20
      then raise exception '時間をおいてください'; end if;
    token:=encode(extensions.gen_random_bytes(32),'hex');
    insert into family_private.household_invites(token_hash,family_id,person_id,issuer_id,recipient_user_id,include_family,books)
      values(extensions.digest(token,'sha256'),tree,input_person,auth.uid(),target,false,'[]') returning id,expires_at into invitation,expires;
    issued:=jsonb_build_object('id',invitation,'expires_at',expires,'token',token);
  end if;
  insert into family_private.invited_groups select distinct invitation,g from unnest(input_groups) g;
  return issued;
end;
$$;

create function family_private.accept_invited_groups() returns trigger language plpgsql security definer set search_path='' as $$
declare grp uuid;
begin
  for grp in select group_id from family_private.invited_groups where invitation_id=new.id order by group_id loop
    perform 1 from family_private.sharing_groups where id=grp and family_id=new.family_id for update;
    if not found or not family_private.tree_member(new.family_id,new.accepted_by)
      or not family_private.tree_member(new.family_id,new.issuer_id)
      or not exists(select 1 from family_private.sharing_group_members where group_id=grp and user_id=new.issuer_id and is_admin)
      then raise exception 'グループへの招待状況が変わりました' using errcode='42501'; end if;
    insert into family_private.sharing_group_members(group_id,user_id) values(grp,new.accepted_by) on conflict do nothing;
  end loop;
  return new;
end;
$$;
create trigger apply_invited_groups after update of accepted_at on family_private.household_invites
 for each row when(old.accepted_at is null and new.accepted_at is not null) execute function family_private.accept_invited_groups();

create function public.preview_family_group_invitation(input_token text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare exposed jsonb;
begin
  exposed:=public.preview_family_invitation(input_token);
  if exposed is null then return null; end if;
  return exposed || jsonb_build_object('groups',(select coalesce(jsonb_agg(g.name order by g.name),'[]'::jsonb)
    from family_private.household_invites i join family_private.invited_groups ig on ig.invitation_id=i.id
    join family_private.sharing_groups g on g.id=ig.group_id where i.token_hash=extensions.digest(input_token,'sha256')));
end;
$$;
revoke all on function family_private.accept_invited_groups() from public,anon,authenticated;
revoke all on function public.preview_family_group_invitation(text),public.issue_family_group_invitation(uuid,boolean,jsonb,text,boolean,uuid[]) from public,anon;
grant execute on function public.preview_family_group_invitation(text),public.issue_family_group_invitation(uuid,boolean,jsonb,text,boolean,uuid[]) to authenticated;
commit;
