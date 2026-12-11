CREATE OR REPLACE FUNCTION public.admin_register_daily_sky(input_id text, input_sky jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if auth.uid() is null or not public.is_tateyoko_admin() then raise exception 'Admin access required' using errcode='42501'; end if;
  if input_id !~ '^sky-[a-z0-9-]{8,80}$' or input_sky->>'id' is distinct from input_id
    or input_sky->>'src' is distinct from '/storage/v1/object/public/daily-skies/'||input_id||'.webp'
    or coalesce((input_sky->>'homeHeightPx')::int,0) <> 260
    or coalesce((input_sky->>'questionDim')::numeric,-1) not between 0 and 1
    or input_sky->>'homeObjectPosition' is null or input_sky->>'questionObjectPosition' is null then
    raise exception 'Invalid sky metadata' using errcode='22023';
  end if;
  if not exists(select 1 from storage.objects where bucket_id='daily-skies' and name=input_id||'.webp') then
    raise exception 'Sky image is not uploaded' using errcode='22023';
  end if;
  insert into public.daily_sky_catalog(id,sky,active,available_on,registered_on)
    values(input_id,input_sky,true,(statement_timestamp() at time zone 'Asia/Tokyo')::date+1,
      (statement_timestamp() at time zone 'Asia/Tokyo')::date);
end $function$;
