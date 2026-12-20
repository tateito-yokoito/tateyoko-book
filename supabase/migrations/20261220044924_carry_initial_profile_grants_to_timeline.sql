begin;

-- Keep the migration decision and insert together while permission changes wait.
lock table family_private.person_edit_permissions in share row exclusive mode;

insert into family_private.person_edit_permissions(person_id,editor_id,capability,origin,enabled)
select profile.person_id,profile.editor_id,grant_item.capability,'migration',true
from family_private.person_edit_permissions profile
cross join unnest(array['timeline_add','timeline_edit','timeline_approve']) as grant_item(capability)
where profile.capability='profile' and profile.origin='migration' and profile.enabled
  and family_private.profile_permission_active(profile.person_id,profile.editor_id)
  and not exists (
    select from family_private.person_edit_permission_events event
    where event.person_id=profile.person_id and event.editor_id=profile.editor_id
      and event.action='deny' and 'profile'=any(event.fields)
  )
on conflict(person_id,editor_id,capability) do nothing;

commit;
