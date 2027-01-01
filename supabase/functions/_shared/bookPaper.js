// Single policy for editable manuscripts. Preserve every manual override.
export function currentPaper(settings = {}) {
  return { ...settings, sharedPaper: 1, version: "photo-first-v1", photoBalance: "balanced-v4", typography: "editorial-b5-v1" };
}

// Never upgrade a snapshot, including pre-versioned orders.
export function paperFields(settings) {
  if (settings?.version !== "photo-first-v1") return { paperLayout: "legacy-v1", typography: null, photoBalance: null };
  return { paperLayout: settings.version, typography: settings.typography ?? null, photoBalance: settings.photoBalance ?? null };
}
