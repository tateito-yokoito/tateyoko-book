const tokyoDate = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Tokyo', year: 'numeric', month: 'numeric', day: 'numeric',
});

function dateParts(person, prefix) {
  return {
    year: Number(person?.[`${prefix}_year`]),
    month: Number(person?.[`${prefix}_month`]),
    day: Number(person?.[`${prefix}_day`]),
  };
}

function isCalendarDate({ year, month, day }) {
  if (!Number.isInteger(year) || year < 1 || !Number.isInteger(month)
    || month < 1 || month > 12 || !Number.isInteger(day) || day < 1) return false;
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getUTCFullYear() === year && date.getUTCMonth() + 1 === month && date.getUTCDate() === day;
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

export function personBirthCaption(person, now = new Date()) {
  const birth = dateParts(person, 'birth');
  if (!Number.isInteger(birth.year) || birth.year < 1) return '';
  const hasMonth = Number.isInteger(birth.month) && birth.month >= 1 && birth.month <= 12;
  const birthDate = [birth.year, hasMonth ? birth.month : null, isCalendarDate(birth) ? birth.day : null]
    .filter(part => part !== null).join('.');
  if (!person.death_year) {
    const age = currentPersonAge(person, now);
    return age === null ? birthDate : `${birthDate} / ${age}歳`;
  }

  const death = dateParts(person, 'death');
  // An incomplete death date can establish the age only if both bounds agree.
  const first = { year: death.year, month: death.month || 1, day: death.day || 1 };
  const lastMonth = death.month || 12;
  const endOfMonth = new Date(0);
  endOfMonth.setUTCFullYear(death.year, lastMonth, 0);
  const last = { year: death.year, month: lastMonth, day: death.day || endOfMonth.getUTCDate() };
  const youngest = ageAtDate(birth, first);
  const oldest = ageAtDate(birth, last);
  return youngest !== null && youngest === oldest ? `${birthDate} / 享年${youngest}歳` : birthDate;
}
