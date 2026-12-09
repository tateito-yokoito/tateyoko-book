// Cabinet Office's published national holidays and statutory holidays.
// https://www8.cao.go.jp/chosei/shukujitsu/gaiyou.html
const holidaysByYear = {
  2026: ['01-01','01-12','02-11','02-23','03-20','04-29','05-03','05-04','05-05','05-06',
    '07-20','08-11','09-21','09-22','09-23','10-12','11-03','11-23'],
  2027: ['01-01','01-11','02-11','02-23','03-21','03-22','04-29','05-03','05-04','05-05',
    '07-19','08-11','09-20','09-23','10-11','11-03','11-23'],
};
const japanDate = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Tokyo', dateStyle:'short'});

export function individualApplicationDeadline(acceptedAt) {
  const localDay = japanDate.formatToParts(acceptedAt);
  const part = type => Number(localDay.find(item => item.type === type).value);
  const day = new Date(Date.UTC(part('year'), part('month') - 1, part('day')));
  let businessDays = 0;
  while (businessDays < 3) {
    day.setUTCDate(day.getUTCDate() + 1);
    const holidays = holidaysByYear[day.getUTCFullYear()];
    if (!holidays) throw new RangeError('祝日カレンダーの確認が必要です');
    const weekday = day.getUTCDay();
    if (weekday !== 0 && weekday !== 6 && !holidays.includes(day.toISOString().slice(5,10))) businessDays++;
  }
  return day.toISOString().slice(0,10);
}

export function formatIndividualApplicationDeadline(day) {
  return new Intl.DateTimeFormat('ja-JP', {timeZone:'UTC', dateStyle:'full'}).format(new Date(day));
}
