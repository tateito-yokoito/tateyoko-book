alter table public.family_record_assets
  drop constraint family_record_assets_check2,
  add constraint family_record_assets_photo_adjustment_check
    check (adjustment_id is null or asset_type = 'photo');
