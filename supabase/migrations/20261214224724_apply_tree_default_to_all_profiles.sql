begin;

set local lock_timeout = '5s';
lock table public.persons in share row exclusive mode;
lock table family_private.basic_profile_sharing, family_private.record_audiences,
  family_private.record_audience_groups in share row exclusive mode;

-- Keep a private record of the previous profile settings for recovery.
create table family_private.basic_profile_sharing_before_default_reset (
  person_id uuid primary key references public.persons(id) on delete cascade,
  was_unified boolean not null,
  prior_audience jsonb,
  prior_groups uuid[] not null
);
alter table family_private.basic_profile_sharing_before_default_reset enable row level security;
revoke all on family_private.basic_profile_sharing_before_default_reset from public, anon, authenticated;

insert into family_private.basic_profile_sharing_before_default_reset
  (person_id, was_unified, prior_audience, prior_groups)
select p.id, b.person_id is not null,
  case when a.id is not null then to_jsonb(a) end,
  array(select g.group_id from family_private.record_audience_groups g
    where g.audience_id=a.id order by g.group_id)
from public.persons p
left join family_private.basic_profile_sharing b on b.person_id=p.id
left join family_private.record_audiences a on a.profile_id=p.id
where b.person_id is null or a.scope<>'tree';

delete from family_private.record_audience_groups g
using family_private.record_audiences a
where a.profile_id is not null and a.id=g.audience_id and a.scope<>'tree';

update family_private.record_audiences
set scope='tree',changed_at=now()
where profile_id is not null and scope<>'tree';

insert into family_private.basic_profile_sharing(person_id)
select person_id from family_private.basic_profile_sharing_before_default_reset where not was_unified
on conflict (person_id) do nothing;

commit;
