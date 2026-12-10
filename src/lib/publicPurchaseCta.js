// The public launch gate is closed in production. TEST keeps the real purchase journey.
export const isPublicTest = import.meta.env.VITE_PUBLIC_TEST_MODE === 'true';
const publicPurchaseOpen = import.meta.env.VITE_HP_GUEST_CHECKOUT === 'true';
export const publicPurchaseHref = isPublicTest ? '/?app=1&entry=purchase'
  : publicPurchaseOpen ? '/?hp_checkout=1' : '/early-access/';
export const publicPurchaseLabel = (isPublicTest || publicPurchaseOpen) ? '商品を選んで購入する' : '先行案内を受け取る';
export const publicPurchaseNote = (isPublicTest || publicPurchaseOpen)
  ? '商品と料金を確認してから、お申し込みいただけます。'
  : '正式リリース時に、優先してご案内します。';
