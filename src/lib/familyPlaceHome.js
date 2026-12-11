// Only consider households returned by the current account's access check.
export function selectFamilyPlaceHome(households, requestedId, rememberedId) {
  if (requestedId) return households.find(household => household.id === requestedId) || null;
  if (households.length > 1) return null;

  const remembered = households.find(household => household.id === rememberedId);
  if (remembered) return remembered;

  // Ownership can come from an old BOOK profile. It is not a choice to open that tree.
  const joined = households.filter(household => household.can_manage === false);
  return joined.length === 1 ? joined[0] : null;
}

export function readFamilyPlaceHome(userId) {
  try {
    return window.localStorage.getItem('tateyoko.familyPlaceHome:' + userId);
  } catch {
    return null;
  }
}

export function rememberFamilyPlaceHome(userId, householdId) {
  try {
    window.localStorage.setItem('tateyoko.familyPlaceHome:' + userId, householdId);
  } catch {
    // Storage can be disabled. The current session can still open a household.
  }
}
