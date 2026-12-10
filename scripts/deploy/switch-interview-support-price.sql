-- Run after the Stripe price check and after suspending new support checkout.
-- Pass the validated new Price ID with psql -v new_stripe_price_id=price_...
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout = '5s';
SELECT public.require_commerce_mode('live');
SELECT set_config('release.interview_support_price_id', :'new_stripe_price_id', true);

-- Keep the check and the catalog switch in the same transaction. Settlement
-- resumes as soon as this short transaction releases the locks.
LOCK TABLE public.commerce_orders, public.commerce_v2_consultations IN SHARE ROW EXCLUSIVE MODE;

DO $cutover$
DECLARE
  support public.commerce_products%ROWTYPE;
  new_price_id text := current_setting('release.interview_support_price_id');
  old_price_id constant text := 'price_1UWwg7FMGRId8JGGWogkASJc';
BEGIN
  IF new_price_id !~ '^price_[A-Za-z0-9]+$' OR new_price_id = old_price_id THEN
    RAISE EXCEPTION 'Provide the verified new Stripe Price ID';
  END IF;
  SELECT * INTO STRICT support FROM public.commerce_products
  WHERE product_code = 'interview_support_v1' FOR UPDATE;
  IF support.stripe_mode IS DISTINCT FROM 'live'
    OR support.stripe_product_id IS DISTINCT FROM 'prod_VY2lDOBPyXldmt'
    OR support.currency IS DISTINCT FROM 'jpy' OR NOT support.tax_included OR NOT support.is_active THEN
    RAISE EXCEPTION 'Unexpected production support product';
  END IF;
  IF support.amount_jpy = 30000 AND support.stripe_price_id = new_price_id THEN RETURN; END IF;
  IF support.amount_jpy <> 20000 OR support.stripe_price_id IS DISTINCT FROM old_price_id THEN
    RAISE EXCEPTION 'Production support price changed since the release review';
  END IF;
  IF EXISTS (SELECT 1 FROM public.commerce_v2_consultations WHERE status IN ('agreed', 'checkout_pending'))
    OR EXISTS (
      SELECT 1 FROM public.commerce_orders o JOIN public.commerce_v2_order_items i ON i.order_id = o.id
      WHERE o.stripe_mode = 'live' AND o.status = 'checkout_pending'
        AND i.product_code = 'interview_support_v1' AND i.unit_amount_jpy = 20000
    ) THEN
    RAISE EXCEPTION 'Settle open support checkouts and agreed consultations at the quoted price before switching';
  END IF;
  UPDATE public.commerce_products SET amount_jpy = 30000, stripe_price_id = new_price_id
  WHERE product_code = 'interview_support_v1';
END;
$cutover$;

SELECT product_code, amount_jpy, currency, tax_included, stripe_mode, stripe_product_id, stripe_price_id
FROM public.commerce_products WHERE product_code = 'interview_support_v1';
COMMIT;
