-- Restricted to one authorized campaign. Disable the campaign before reverting.
do $patch$
declare
  fn regprocedure := 'public.get_commerce_v2_quote(text,text,integer,integer,uuid,text,uuid)'::regprocedure;
  original text := pg_get_functiondef(fn);
  anchor text := '    discount := greatest(0, least(discount_basis, discount));';
begin
  if (select md5(prosrc) from pg_proc where oid=fn) <> 'ce514ea194d2131b9e17ad502bc394dd'
     or position(anchor in original)=0 then
    raise exception 'Quote function changed, review required';
  end if;
  execute replace(original, anchor, anchor || $body$
    if campaign.id = 'd0ab9a62-4765-4489-9447-a50270edc0b3'::uuid then
      if campaign.campaign_type is distinct from 'internal_test'
        or campaign.product_code is distinct from 'standard_bundle_v2'
        or campaign.discount_scope is distinct from 'entire_order'
        or campaign.discount_type is distinct from 'full'
        or campaign.metadata->>'checkout_test_total_jpy' is distinct from '1000'
        or campaign.max_redemptions is distinct from 1
        or code_row.max_redemptions is distinct from 1
        or campaign.starts_at is null or campaign.ends_at is null
        or campaign.ends_at - campaign.starts_at > interval '72 hours'
        or code_row.expires_at is distinct from campaign.ends_at
        or subtotal < 1000 then
        raise exception '確認用割引の条件が一致しません' using errcode='22023';
      end if;
      discount := subtotal - 1000;
    end if;$body$);
end;
$patch$;
