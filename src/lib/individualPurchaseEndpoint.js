import { TEST_SUPABASE_URL } from './publicTestSafety.js';

export function individualPurchaseEndpoint(name, env = import.meta.env) {
  if (env.VITE_PUBLIC_TEST_MODE === 'true' && env.VITE_TEST_PURCHASE_RELAY === 'true'
      && env.VITE_SUPABASE_URL === TEST_SUPABASE_URL) {
    return `/api/test-purchase?endpoint=${encodeURIComponent(name)}`;
  }
  return env.VITE_SUPABASE_URL + '/functions/v1/' + name;
}
