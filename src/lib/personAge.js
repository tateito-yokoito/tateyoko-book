const tokyoDate = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Tokyo', year: 'numeric', month: 'numeric', day: 'numeric',
});
const japaneseEra = new Intl.DateTimeFormat('ja-JP-u-ca-japanese', {
  timeZone: 'UTC', era: 'long', year: 'numeric',
});

function dateParts(person, prefix) {
  return {
    year: Number(person?.[`${prefix}_year`]),
    month: Number(person?.[`${prefix}_month`]),
    day: Number(person?.[`${prefix}_day`]),
  };
}

function calendarDate(year, month, day) {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date;
}

function isCalendarDate({ year, month, day }) {
  if (!Number.isInteger(year) || year < 1 || !Number.isInteger(month)
    || month < 1 || month > 12 || !Number.isInteger(day) || day < 1) return false;
  const date = calendarDate(year, month, day);
  return date.getUTCFullYear() === year && date.getUTCMonth() + 1 === month && date.getUTCDate() === day;
}

export function personDateCaption(person, prefix, style = 'compact') {
  const parts = dateParts(person, prefix);
  const { year } = parts;
  if (!Number.isInteger(year) || year < 1 || year > 9999) return '';
  const month = Number.isInteger(parts.month) && parts.month >= 1 && parts.month <= 12 ? parts.month : null;
  const day = isCalendarDate(parts) ? parts.day : null;
  return month && style === 'compact'
    ? [year, month, day].filter(part => part !== null).join('.')
    : `${year}年${month ? `${month}月` : ''}${day ? `${day}日` : ''}`;
}

export function yearWithEra(year) {
  if (!Number.isInteger(year) || year < 1 || year > 9999) return '';
  const firstEra = japaneseEra.format(calendarDate(year, 1, 1));
  const lastEra = japaneseEra.format(calendarDate(year, 12, 31));
  const era = firstEra === lastEra ? firstEra : `${firstEra}・${lastEra}`;
  return `${year}年/${era}`;
}

function ageAtDate(birth, asOf) {
  if (!isCalendarDate(birth) || !isCalendarDate(asOf)) return null;
  const beforeBirthday = asOf.month < birth.month || (asOf.month === birth.month && asOf.day < birth.day);
  const age = asOf.year - birth.year - (beforeBirthday ? 1 : 0);
  return age >= 0 ? age : null;
}

export function currentPersonAge(person, now = new Date()) {
  const birth = dateParts(person, 'birth');
  if (person?.death_year || !isCalendarDate(birth)) return null;
  const today = Object.fromEntries(tokyoDate.formatToParts(now)
    .filter(part => ['year','month','day'].includes(part.type))
    .map(part => [part.type, Number(part.value)]));
  return ageAtDate(birth, today);
}

function ageAtDeath(person) {
  const birth = dateParts(person, 'birth');
  const death = dateParts(person, 'death');
  // An incomplete death date can establish the age only if both bounds agree.
  const first = { year: death.year, month: death.month || 1, day: death.day || 1 };
  const lastMonth = death.month || 12;
  const endOfMonth = calendarDate(death.year, lastMonth + 1, 0);
  const last = { year: death.year, month: lastMonth, day: death.day || endOfMonth.getUTCDate() };
  const youngest = ageAtDate(birth, first);
  const oldest = ageAtDate(birth, last);
  return youngest !== null && youngest === oldest ? youngest : null;
}

export function personLifeCaption(person, now = new Date()) {
  const deceased = Boolean(person?.death_year);
  const years = deceased ? ageAtDeath(person) : currentPersonAge(person, now);
  return {
    birth: personDateCaption(person, 'birth'),
    death: personDateCaption(person, 'death'),
    age: years === null ? '' : `${deceased ? '享年' : ''}${years}歳`,
  };
}
