import PurchaseSelectionEntry from './PurchaseSelectionEntry.jsx';
import { individualPurchaseEndpoint } from './lib/individualPurchaseEndpoint.js';

async function startGuestBookCheckout({ edition }) {
  const response = await fetch(individualPurchaseEndpoint('individual-book-handoff'), {
    method: 'POST',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'issue_hp_offer', edition,
      versionedConditionsTest: window.location.origin === 'https://tateyoko-book-purchase-contracts.vercel.app' }),
  });
  const data = await response.json();
  if (!response.ok || !/^\/\?individual_application=1#offer=[a-f0-9]{64}$/.test(data.applicationPath))
    throw new Error(data.error || '申込みを準備できませんでした。');
  window.location.assign(data.applicationPath);
}

export default function GuestBookCheckoutEntry({ client }) {
  return <PurchaseSelectionEntry client={client} startGuestBookCheckout={startGuestBookCheckout} />;
}
