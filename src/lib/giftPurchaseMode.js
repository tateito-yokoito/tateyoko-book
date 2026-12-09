export function giftPurchaseMode(order, purchaseIntent = null, recipientName = null) {
  const savedMode = order?.metadata?.gift_mode;
  if (savedMode === 'family_managed' || savedMode === 'recipient_led') return savedMode;

  // Orders created before gift_mode was persisted still use their original
  // same-browser purchase intent. A missing intent must never imply Gift B.
  if (purchaseIntent?.purchaseFor === 'gift'
    && purchaseIntent.giftMode === 'family_managed'
    && purchaseIntent.recipientName === recipientName) return 'family_managed';
  return 'recipient_led';
}

export function claimedManagedGiftProject(gift, supportedProjects) {
  if (!gift?.claimed_at) return null;
  if (!gift.recipient_project_id) throw new Error('購入済みの作品を開けませんでした');
  const project = supportedProjects.find(item => item.book_project_id === gift.recipient_project_id);
  if (!project) throw new Error('購入済みの作品を開けませんでした');
  return project;
}

export function giftReceiptOrderId(search) {
  const id = new URLSearchParams(search).get('gift_receipt');
  return /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id || '') ? id : null;
}

export async function loadGiftPurchaseReceipt(client, orderId, purchaserId) {
  const { data: order, error: orderError } = await client.from('commerce_orders')
    .select('id,metadata,status').eq('id', orderId).eq('purchaser_user_id', purchaserId)
    .eq('order_type', 'gift').in('status', ['paid', 'zero_paid']).maybeSingle();
  if (orderError) throw orderError;
  if (!['recipient_led', 'family_managed'].includes(order?.metadata?.gift_mode)) return null;
  const { data: gift, error: giftError } = await client.from('gift_orders')
    .select('claim_token,recipient_name,claimed_at,recipient_project_id,package_selected')
    .eq('commerce_order_id', order.id).maybeSingle();
  if (giftError) throw giftError;
  if (!gift) return null;
  return {
    order,
    gift: { ...gift, claim_token: gift.claimed_at ? null : gift.claim_token },
    familyManaged: giftPurchaseMode(order) === 'family_managed',
  };
}
