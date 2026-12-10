-- The support tariff and its Stripe Price are switched together by the release
-- operator. Other products keep the existing sales administration workflow.
CREATE OR REPLACE FUNCTION public.admin_set_product_price(input_product_code text, input_amount_jpy integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO public, auth AS $function$
DECLARE product_row public.commerce_products%ROWTYPE;
BEGIN
  IF NOT public.is_admin_sales_mode_active() THEN
    RAISE EXCEPTION '販売管理モードが必要です' USING ERRCODE = '42501';
  END IF;
  IF input_product_code = 'interview_support_v1' THEN
    RAISE EXCEPTION '聞き取り制作サポートの価格はこの画面では変更できません' USING ERRCODE = '22023';
  END IF;
  IF input_amount_jpy < 0 THEN RAISE EXCEPTION '価格が不正です'; END IF;
  UPDATE public.commerce_products
  SET amount_jpy = input_amount_jpy, stripe_price_id = NULL
  WHERE product_code = input_product_code RETURNING * INTO product_row;
  INSERT INTO public.admin_audit_logs(admin_user_id, action, entity_type, metadata)
  VALUES (auth.uid(), 'change_product_price', 'commerce_product',
    jsonb_build_object('product_code', input_product_code, 'amount_jpy', input_amount_jpy));
  RETURN to_jsonb(product_row);
END;
$function$;
