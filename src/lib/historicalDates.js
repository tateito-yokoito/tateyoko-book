// Era years are recorded as written. The corresponding year is a sort key,
// not a Gregorian conversion of a Japanese lunisolar date.
export const historicalEras = [
  ['明治', 1868, 5], ['慶応', 1865, 4], ['元治', 1864, 2], ['文久', 1861, 4],
  ['万延', 1860, 2], ['安政', 1854, 7], ['嘉永', 1848, 7], ['弘化', 1844, 5],
  ['天保', 1830, 15], ['文政', 1818, 13], ['文化', 1804, 15], ['享和', 1801, 4],
  ['寛政', 1789, 13], ['天明', 1781, 9], ['安永', 1772, 10],
];

export function historicalYear(era, eraYear) {
  const range = historicalEras.find(([name]) => name === era);
  return range && Number.isInteger(eraYear) && eraYear >= 1 && eraYear <= range[2]
    ? range[1] + eraYear - 1 : null;
}

export function historicalDateLabel(date) {
  if (!date || !historicalYear(date.era, date.year)) return '';
  const year = date.year === 1 ? '元' : date.year;
  const month = date.month ? `${date.leap ? '閏' : ''}${date.month}月` : '';
  const day = date.day ? `${date.day}日` : '';
  return `${date.era}${year}年${month}${day}（旧暦）`;
}
