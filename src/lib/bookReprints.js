export const STANDARD_REPRINT_COLORS = [
  { value: "#a9bcb6", label: "セージグリーン" },
  { value: "#c9aaa7", label: "ダスティローズ" },
  { value: "#e8e0d6", label: "アイボリー" },
  { value: "#182b48", label: "スモーキーネイビー", swatch: "#46586e" }
];

export const standardReprintColor = value =>
  STANDARD_REPRINT_COLORS.find(color => color.value === value) || STANDARD_REPRINT_COLORS[0];

export function standardReprintsFromSettings(value, fallbackCount, fallbackColor) {
  if (value == null) return fallbackCount > 0
    ? [{ color: standardReprintColor(fallbackColor).value, count: Math.min(30, fallbackCount) }] : [];
  return STANDARD_REPRINT_COLORS.flatMap(({ value: color }) =>
    Number.isInteger(value[color]) && value[color] > 0 ? [{ color, count: value[color] }] : []);
}

export function standardReprintCount(rows) {
  return rows.reduce((total, row) => total + row.count, 0);
}
