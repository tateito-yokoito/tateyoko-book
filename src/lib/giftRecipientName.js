import { normalizeKanaReading } from './nameReading.js';

export function giftRecipientNameFromDisplay(displayName) {
  const parts = String(displayName || '').trim().split(/\s+/u);
  return parts.length === 2 ? { family_name: parts[0], given_name: parts[1] } : {};
}

export function normalizeGiftRecipientName(value) {
  const family_name = value.family_name?.trim();
  const given_name = value.given_name?.trim();
  const family_name_kana = normalizeKanaReading(value.family_name_kana);
  const given_name_kana = normalizeKanaReading(value.given_name_kana);
  if (!family_name || !given_name || !family_name_kana || !given_name_kana) return null;
  return { family_name, given_name, family_name_kana, given_name_kana };
}
