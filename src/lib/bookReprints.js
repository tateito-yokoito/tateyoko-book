export const LEGACY_STANDARD_IVORY = { value: "#e8e0d6", label: "アイボリー", ink: "#26394a" };
export const STANDARD_MIST_LAVENDER = { value: "#9a99b2", label: "ミストラベンダー", ink: "#283746" };

export const STANDARD_REPRINT_COLORS = [
  { value: "#a9bcb6", label: "セージグリーン", ink: "#294b43" },
  { value: "#c9aaa7", label: "ダスティローズ", ink: "#4e3540" },
  STANDARD_MIST_LAVENDER,
  { value: "#182b48", label: "スモーキーネイビー", swatch: "#46586e", ink: "#f1e9dc" }
];

const savedStandardReprintColors = [...STANDARD_REPRINT_COLORS, LEGACY_STANDARD_IVORY];

export const standardReprintColor = value =>
  savedStandardReprintColors.find(color => color.value === value) || STANDARD_REPRINT_COLORS[0];

export const newStandardReprintColor = value =>
  value === LEGACY_STANDARD_IVORY.value ? STANDARD_MIST_LAVENDER.value : standardReprintColor(value).value;

export function standardReprintsFromSettings(value, fallbackCount, fallbackColor) {
  if (value == null) return fallbackCount > 0
    ? [{ color: standardReprintColor(fallbackColor).value, count: Math.min(30, fallbackCount) }] : [];
  return savedStandardReprintColors.flatMap(({ value: color }) =>
    Number.isInteger(value[color]) && value[color] > 0 ? [{ color, count: value[color] }] : []);
}

export function standardReprintCount(rows) {
  return rows.reduce((total, row) => total + row.count, 0);
}
