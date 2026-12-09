begin;

-- Preserve the existing private read rules and BOOK upload destinations.
-- Shared BOOK buckets cannot accept an unbound filename as extra storage.
create or replace function public.family_shared_bucket_upload_allowed(input_bucket text,input_name text)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  root text:=split_part(input_name,'/',1);
  segment text:=split_part(input_name,'/',2);
  part text:=split_part(input_name,'/',3);
  uuid_pattern constant text:='^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';
  matched_project uuid;
  answer_key uuid;
  intro_key text;
begin
  if input_bucket not in ('audio','photos','videos') then return true; end if;
  if actor is null then return false; end if;

  -- Delegated family uploads have an existing reservation and separate RLS.
  if root='family' then
    return exists(select from public.family_uploads u where u.path=input_name and u.actor_id=actor);
  end if;
  if root='book-covers' then
    return input_bucket='photos' and case when segment ~ uuid_pattern then
      public.can_manage_book_cover(segment::uuid) else false end;
  end if;
  if root<>actor::text then return false; end if;
  if input_bucket='videos' then
    if exists(select from public.book_milestone_uploads m where m.video_path=input_name and m.actor_id=actor) then
      return public.book_milestone_storage_allowed(input_bucket,input_name,true);
    end if;
    if segment !~ uuid_pattern or part !~ uuid_pattern then return false; end if;
    return exists(select from public.video_stories v where v.id=part::uuid and v.book_project_id=segment::uuid
      and public.can_manage_video_stories(v.book_project_id)
      and (input_name in (v.video_storage_path,v.audio_storage_path,v.poster_storage_path)
        or input_name=root||'/'||segment||'/'||part||'/poster.jpg'));
  end if;
  if segment ~ uuid_pattern and family_private.family_storage_source(input_bucket,input_name) is not null then
    return public.family_free_story_can_write(segment::uuid);
  end if;
  if segment ~ uuid_pattern then
    select p.id into matched_project from public.book_projects p where p.id=segment::uuid;
    if matched_project is null then answer_key:=segment::uuid;
    elsif part ~ uuid_pattern then answer_key:=part::uuid;
    end if;
  end if;
  if input_bucket='photos' and matched_project is not null and part='draft' then
    return public.trial_storage_write_allowed(input_bucket,input_name);
  end if;
  if input_bucket='audio' and (part='introductions' or segment='introductions') then
    intro_key:=split_part(input_name,'/',case when part='introductions' then 4 else 3 end);
    if intro_key !~ uuid_pattern then return false; end if;
    return exists(select from public.project_introductions i join public.book_projects p on p.id=i.book_project_id
      where i.id=intro_key::uuid and (matched_project is null or i.book_project_id=matched_project)
        and (p.owner_user_id=actor or exists(select from public.project_supporters s
          where s.book_project_id=p.id and s.supporter_user_id=actor and s.status='active' and s.can_operate_recording)));
  end if;
  if input_bucket='audio' and exists(select from public.book_milestone_uploads m
    where m.audio_path=input_name and m.actor_id=actor) then
    return public.book_milestone_storage_allowed(input_bucket,input_name,true);
  end if;
  if answer_key is null then return false; end if;
  if exists(select from public.trial_audio_upload_permits t where t.answer_id=answer_key and t.actor_id=actor
    and t.expires_at>now() and (matched_project is null or t.project_id=matched_project)) then return true; end if;
  return exists(select from public.answers a join public.book_projects p on p.id=a.book_project_id
    where a.id=answer_key and (matched_project is null or a.book_project_id=matched_project)
      and (a.user_id=actor or p.owner_user_id=actor or exists(
        select from public.project_supporters s where s.book_project_id=p.id
          and s.supporter_user_id=actor and s.status='active'
          and case when input_bucket='audio' then s.can_operate_recording else s.can_manage_photos end)));
end;
$$;

-- A pending request does not change a still-valid entitlement. The order or
-- project status removes the capacity once a full refund has taken effect.
create or replace function family_private.family_storage_paid_books(input_family uuid)
returns bigint language sql stable set search_path='' as $$
  select count(*) from public.book_projects p
  join public.persons subject on subject.id=p.subject_person_id and subject.family_id=p.family_id
  where p.family_id=input_family and p.project_type='koebook'
    and p.access_status in ('paid','zero_paid','gifted','legacy')
    and (
      exists(select from public.commerce_orders o where o.book_project_id=p.id and o.includes_base_book
        and o.product_code in ('self_book_v1','standard_bundle_v2','premium_bundle_v2')
        and (o.status in ('paid','zero_paid') or (o.status='refund_pending' and o.purchased_at is not null)))
      or (p.product_code='self_book_v1' and p.purchased_at is not null
        and p.access_status in ('paid','legacy')
        and not exists(select from public.commerce_orders o where o.book_project_id=p.id and o.includes_base_book))
    );
$$;

commit;
