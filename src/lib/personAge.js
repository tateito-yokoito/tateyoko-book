import { historicalDateLabel } from './historicalDates.js';

const tokyoDate = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Tokyo', year: 'numeric', month: 'numeric', day: 'numeric',
});
const japaneseEra = new Intl.DateTimeFormat('ja-JP-u-ca-japanese', {
  timeZone: 'UTC', era: 'long', year: 'numeric',
});
// Avoid showing an implausible current age for historical records without death data.
const MAX_DISPLAYABLE_CURRENT_AGE = 125;

export const japaneseInputEras = { 令和:2019, 平成:1989, 昭和:1926, 大正:1912, 明治:1868 };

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
  const historical = historicalDateLabel(person?.[`${prefix}_historical_date`]);
  if (historical) return historical;
  const parts = dateParts(person,prefix);
  const year = Number.isInteger(parts.year) && parts.year >= 1 && parts.year <= 9999 ? parts.year : null;
  const month = Number.isInteger(parts.month) && parts.month >= 1 && parts.month <= 12 ? parts.month : null;
  const day = Number.isInteger(parts.day) && parts.day >= 1 && parts.day <= 31
    && (!month || isCalendarDate({ year:year || 2000,month,day:parts.day })) ? parts.day : null;
  return year && month && style === 'compact'
    ? [year, month, day].filter(part => part !== null).join('.')
    : `${year ? `${year}年` : ''}${month ? `${month}月` : ''}${day ? `${day}日` : ''}`;
}

export function yearWithEra(year, month = 0, day = 0) {
  if (!Number.isInteger(year) || year < 1 || year > 9999) return '';
  return `${year}年/${japaneseYearLabels(year,month,day).join('・')}`;
}

// Partial dates can cover two eras. Use the first and last possible days.
export function japaneseYearLabels(year, month = 0, day = 0) {
  const first = japaneseEra.format(calendarDate(year, month || 1, day || 1));
  if (day && month) return [first];
  const last = japaneseEra.format(day ? calendarDate(year,12,day) : calendarDate(year,(month || 12)+1,0));
  return first === last ? [first] : [first,last];
}

export function yearFromJapaneseEra(era, eraYear, latestYear) {
  if (!Object.hasOwn(japaneseInputEras, era) || !Number.isInteger(eraYear) || eraYear < 1) return null;
  const year = japaneseInputEras[era] + eraYear - 1;
  if (year > latestYear) return null;
  const label = `${era}${eraYear === 1 ? '元' : eraYear}年`;
  return japaneseYearLabels(year).includes(label) ? year : null;
}

function ageAtDate(birth, asOf) {
  if (!isCalendarDate(birth) || !isCalendarDate(asOf)) return null;
  const beforeBirthday = asOf.month < birth.month || (asOf.month === birth.month && asOf.day < birth.day);
  const age = asOf.year - birth.year - (beforeBirthday ? 1 : 0);
  return age >= 0 ? age : null;
}

export function isPersonDeceased(person) {
  return person?.is_deceased === true || Boolean(person?.death_year || person?.death_month || person?.death_day);
}

export function currentPersonAge(person, now = new Date()) {
  const birth = dateParts(person, 'birth');
  if (isPersonDeceased(person) || !isCalendarDate(birth)) return null;
  const today = Object.fromEntries(tokyoDate.formatToParts(now)
    .filter(part => ['year','month','day'].includes(part.type))
    .map(part => [part.type, Number(part.value)]));
  const age = ageAtDate(birth, today);
  return age !== null && age <= MAX_DISPLAYABLE_CURRENT_AGE ? age : null;
}

function ageAtDeath(person) {
  if (person.birth_historical_date || person.death_historical_date) return null;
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
  const deceased = isPersonDeceased(person);
  const death = personDateCaption(person, 'death');
  const years = deceased ? (death ? ageAtDeath(person) : null) : currentPersonAge(person, now);
  return {
    birth: personDateCaption(person, 'birth'),
    death,
    age: years === null ? '' : `${deceased ? '享年' : ''}${years}歳`,
    status: deceased && !death ? '故人' : '',
  };
}

function treeDate(person, prefix, caption, era, yearOnly = false) {
  const historical = historicalDateLabel(person[`${prefix}_historical_date`]);
  if (historical) return yearOnly ? historical.replace(/年.*$/,'年（旧暦）') : historical;
  const year = Number(person[prefix+'_year']);
  if (!caption || !Number.isInteger(year) || year < 1 || year > 9999) return yearOnly ? '' : caption;
  if (era !== 'japanese') return yearOnly ? `${year}年` : caption;
  const [_, month, day] = caption.match(/^\d{1,4}\.(\d+)(?:\.(\d+))?$/)
    || caption.match(/^\d{1,4}年(?:(\d+)月)?(?:(\d+)日)?$/) || [];
  const [first,last] = japaneseYearLabels(year,Number(month) || 0,Number(day) || 0);
  const partial = last ? `${first}・${last}` : first;
  return yearOnly ? partial : partial + (month ? month+'月' : '') + (day ? day+'日' : '');
}

export function personTreeLifeCaption(person, { era, now, birth, death, showAge } = {}) {
  const caption = personLifeCaption(person,now);
  const deceased = isPersonDeceased(person);
  return {
    birth:birth==='off' ? '' : treeDate(person,'birth',caption.birth,era,birth==='year'),
    death:death===undefined ? (deceased && !caption.age ? treeDate(person,'death',caption.death,era,true) : '')
      : death==='off' ? '' : treeDate(person,'death',caption.death,era,death==='year'),
    age:showAge!==false && !person.death_historical_date && !person.birth_historical_date && (deceased || person.is_deceased === false) ? caption.age : '',
  };
}
