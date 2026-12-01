-- Run with a read-only release operator in a repeatable-read, read-only transaction.
-- One aggregate per table; no row contents or storage paths leave the database.
-- Compare while writers are paused. New archived_at is checked separately by the operator.
with row_digests(dataset,digest) as (
  select 'persons', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.persons r
  union all
  select 'families', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.families r
  union all
  select 'family_memberships', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.family_memberships r
  union all
  select 'family_person_profile_facts', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.family_person_profile_facts r
  union all
  select 'family_free_stories', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.family_free_stories r
  union all
  select 'family_free_story_media', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.family_free_story_media r
  union all
  select 'family_timeline_photos', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.family_timeline_photos r
  union all
  select 'family_ring_story_editions', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.family_ring_story_editions r
  union all
  select 'family_ring_story_media', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.family_ring_story_media r
  union all
  select 'person_story_book_links', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.person_story_book_links r
  union all
  select 'answers', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.answers r
  union all
  select 'answer_audio_archive', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.answer_audio_archive r
  union all
  select 'media_assets', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.media_assets r
  union all
  select 'video_stories', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.video_stories r
  union all
  select 'book_projects', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.book_projects r
  union all
  select 'book_work_manifests', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.book_work_manifests r
  union all
  select 'book_order_work_snapshots', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.book_order_work_snapshots r
  union all
  select 'book_orders', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.book_orders r
  union all
  select 'commerce_orders', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.commerce_orders r
  union all
  select 'commerce_v2_order_items', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.commerce_v2_order_items r
  union all
  select 'gift_orders', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.gift_orders r
  union all
  select 'experience_contracts', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.experience_contracts r
  union all
  select 'project_participants', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.project_participants r
  union all
  select 'project_supporters', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.project_supporters r
  union all
  select 'user_person_links', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.user_person_links r
  union all
  select 'family_production_consents', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.family_production_consents r
  union all
  select 'person_story_co_manager_consents', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.person_story_co_manager_consents r
  union all
  select 'user_questions', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.user_questions r
  union all
  select 'voice_publications', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.voice_publications r
  union all
  select 'voice_publication_items', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.voice_publication_items r
  union all
  select 'book_answer_photo_drafts', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.book_answer_photo_drafts r
  union all
  select 'guest_trial_answers', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.guest_trial_answers r
  union all
  select 'guest_trial_answer_photos', encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') from public.guest_trial_answer_photos r
  union all
  select 'family_person_relations', encode(sha256(convert_to((to_jsonb(r)-'archived_at')::text,'UTF8')),'hex') from public.family_person_relations r
  union all
  select 'auth_account_ids', encode(sha256(convert_to((jsonb_build_array(r.id,r.created_at))::text,'UTF8')),'hex') from auth.users r
  union all
  select 'auth_identity_links', encode(sha256(convert_to((jsonb_build_array(r.id,r.user_id,r.provider,r.provider_id))::text,'UTF8')),'hex') from auth.identities r
  union all
  select 'storage_inventory', encode(sha256(convert_to((jsonb_build_array(r.id,r.bucket_id,r.name,r.owner_id,r.version,r.metadata->>'size',r.metadata->>'mimetype',r.metadata->>'eTag'))::text,'UTF8')),'hex') from storage.objects r
), datasets(dataset) as (values
  ('persons'),
  ('families'),
  ('family_memberships'),
  ('family_person_profile_facts'),
  ('family_free_stories'),
  ('family_free_story_media'),
  ('family_timeline_photos'),
  ('family_ring_story_editions'),
  ('family_ring_story_media'),
  ('person_story_book_links'),
  ('answers'),
  ('answer_audio_archive'),
  ('media_assets'),
  ('video_stories'),
  ('book_projects'),
  ('book_work_manifests'),
  ('book_order_work_snapshots'),
  ('book_orders'),
  ('commerce_orders'),
  ('commerce_v2_order_items'),
  ('gift_orders'),
  ('experience_contracts'),
  ('project_participants'),
  ('project_supporters'),
  ('user_person_links'),
  ('family_production_consents'),
  ('person_story_co_manager_consents'),
  ('user_questions'),
  ('voice_publications'),
  ('voice_publication_items'),
  ('book_answer_photo_drafts'),
  ('guest_trial_answers'),
  ('guest_trial_answer_photos'),
  ('family_person_relations'),
  ('auth_account_ids'),
  ('auth_identity_links'),
  ('storage_inventory')
)
select d.dataset, count(r.digest) as rows,
  encode(sha256(convert_to(coalesce(string_agg(r.digest,'' order by r.digest collate "C"),''),'UTF8')),'hex') as sha256
from datasets d left join row_digests r using(dataset)
group by d.dataset order by d.dataset;
