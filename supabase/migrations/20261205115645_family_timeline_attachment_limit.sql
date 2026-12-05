begin;

create function family_private.enforce_timeline_attachment_limit()
returns trigger
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $$
declare
  event_kind text;
  grouped_event text := new.profile_event;
  attachment_count integer;
begin
  if not new.ready then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.ready and
     (old.person_id, old.fact_id, old.profile_event) is not distinct from
     (new.person_id, new.fact_id, new.profile_event) then
    return new;
  end if;

  -- A person's profile birth/death events can include attachments linked to
  -- older facts. Serialize finalizing attachments across those linked forms.
  perform pg_advisory_xact_lock(hashtextextended('family_timeline_attachment:' || new.person_id::text, 0));

  if grouped_event is null then
    select f.fact_type into event_kind
    from public.family_person_profile_facts f
    where f.id = new.fact_id;

    if event_kind in ('birth', 'death') and (
      exists (select 1 from public.persons person
              where person.id = new.person_id and (
                (event_kind = 'birth' and (person.birth_year is not null or person.birth_time is not null))
                or (event_kind = 'death' and person.death_year is not null)))
      or exists (select 1 from public.family_timeline_photos attachment
                 where attachment.person_id = new.person_id and attachment.ready
                   and attachment.profile_event = event_kind || '-year')
    ) then
      grouped_event := event_kind || '-year';
    end if;
  else
    event_kind := split_part(grouped_event, '-', 1);
  end if;

  select count(*) into attachment_count
  from public.family_timeline_photos attachment
  left join public.family_person_profile_facts fact on fact.id = attachment.fact_id
  where attachment.person_id = new.person_id and attachment.ready and attachment.id <> new.id
    and (
      (grouped_event is null and attachment.fact_id = new.fact_id)
      or (grouped_event is not null and
          (attachment.profile_event = grouped_event or fact.fact_type = event_kind))
    );

  if attachment_count >= 10 then
    raise exception using errcode = 'PT409', message = 'timeline_attachment_limit';
  end if;
  return new;
end;
$$;

revoke all on function family_private.enforce_timeline_attachment_limit() from public, anon, authenticated;

create trigger enforce_timeline_attachment_limit
after insert or update of ready, person_id, fact_id, profile_event on public.family_timeline_photos
for each row execute function family_private.enforce_timeline_attachment_limit();

commit;
