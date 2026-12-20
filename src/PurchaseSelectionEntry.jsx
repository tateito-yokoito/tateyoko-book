import React from 'react';
import { clearLandingPurchase } from './lib/landingPurchase.js';
import CommerceV2Purchase from './CommerceV2Purchase.jsx';
import { saveCommercePurchaseIntent } from './lib/commercePurchaseIntent.js';
import { guestTrialClaimRequested, guestTrialPurchasePerson } from './lib/guestTrialClaim.js';
import { createPurchaseHandoff } from './lib/commercePurchaseHandoff.js';
import { isGuestBookSelection } from './lib/individualPurchaseEndpoint.js';

// Reuse the product selection for both the HP and family purchase entries.
export default function PurchaseSelectionEntry({ client, projectId, projectAccessStatus = null, initialOrderType = 'self',
  initialSelection = null, fromLanding = false, familyInvitation = null, onTryFree, onBack, startGuestBookCheckout }) {
  const canStartGuestBookCheckout = startGuestBookCheckout ? isGuestBookSelection : undefined;
  return <CommerceV2Purchase phase="selection" client={client} projectId={projectId}
    restoreSavedSelection={!fromLanding} onSelectionBack={onBack}
    projectAccessStatus={projectAccessStatus}
    initialOrderType={initialOrderType} initialSelection={initialSelection}
    familyInvitation={familyInvitation} onTryFree={onTryFree}
    canProceedWithoutLogin={canStartGuestBookCheckout}
    onProceed={async selection => {
      if (canStartGuestBookCheckout?.(selection)) return startGuestBookCheckout(selection);
      const url = new URL(window.location.href);
      if (fromLanding) clearLandingPurchase(url.searchParams);
      const handoffToken = await createPurchaseHandoff(client, selection,
        guestTrialClaimRequested(url.search), window.localStorage, guestTrialPurchasePerson(url.search));
      if (startGuestBookCheckout) {
        url.searchParams.delete('hp_checkout');
        url.searchParams.delete('hp_checkout_test');
      }
      saveCommercePurchaseIntent(window.localStorage, selection);
      url.searchParams.set('app', '1');
      url.searchParams.set('entry', 'purchase');
      if (selection.purchaseFor === 'gift') url.searchParams.set('purchase_for', 'gift');
      else url.searchParams.delete('purchase_for');
      url.searchParams.set('purchase_review', '1');
      url.searchParams.set('purchase_handoff', handoffToken);
      window.location.assign(url.toString());
    }} />;
}
