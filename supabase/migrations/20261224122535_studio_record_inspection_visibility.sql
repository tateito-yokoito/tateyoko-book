begin;

create or replace function public.family_storage_unverified_upload(input_bucket text,input_path text,input_actor uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',o.id,'version',o.version,
    'mime',lower(split_part(o.metadata->>'mimetype',';',1)), 'verified',a.verified_version=o.version)
  from storage.objects o join family_private.family_storage_objects a on a.object_id=o.id
  where o.bucket_id=input_bucket and o.name=input_path and split_part(o.name,'/',1)=input_actor::text
    and o.bucket_id in ('family-record-media','family-timeline-photos')
    and family_private.tree_member(a.family_id,input_actor)
    and (o.bucket_id<>'family-record-media' or not exists (
      select from public.family_record_assets r
      where r.id::text=split_part(o.name,'/',2) and r.studio_pending
    ));
$$;

commit;
