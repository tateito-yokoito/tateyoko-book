import test from 'node:test';
import assert from 'node:assert/strict';
import { currentPersonAge, japaneseYearLabels, personDateCaption, personLifeCaption, personTreeLifeCaption,
  yearFromJapaneseEra, yearWithEra } from '../../src/lib/personAge.js';

test('uses the Japanese calendar day for the birthday boundary', () => {
  const person = { birth_year: 1980, birth_month: 11, birth_day: 23 };
  assert.equal(currentPersonAge(person, new Date('2026-11-22T14:59:00Z')), 45);
  assert.equal(currentPersonAge(person, new Date('2026-11-22T15:00:00Z')), 46);
});

test('tree captions display only registered date parts and certain ages', () => {
  const today = new Date('2026-11-28T15:00:00Z');
  const living = { birth_year: 1983, birth_month: 4, birth_day: 28 };
  const deceased = { birth_year: 1910, birth_month: 1, birth_day: 17 };
  assert.deepEqual(personLifeCaption(living, today),
    { birth:'1983.4.28', death:'', age:'43歳', status:'' });
  assert.equal(currentPersonAge({ ...living, is_deceased: true }, today), null);
  assert.deepEqual(personLifeCaption({ ...living, is_deceased: true }, today),
    { birth:'1983.4.28', death:'', age:'', status:'故人' });
  assert.deepEqual(personLifeCaption({ ...deceased, death_year: 1987, death_month: 3, death_day: 9 }, today),
    { birth:'1910.1.17', death:'1987.3.9', age:'享年77歳', status:'' });
  assert.deepEqual(personLifeCaption({ ...deceased, death_year: 1987, death_month: 3 }, today),
    { birth:'1910.1.17', death:'1987.3', age:'享年77歳', status:'' });
  assert.deepEqual(personLifeCaption({ ...deceased, death_year: 1987 }, today),
    { birth:'1910.1.17', death:'1987年', age:'', status:'' });
  assert.deepEqual(personLifeCaption({ birth_year: 1998 }, today),
    { birth:'1998年', death:'', age:'', status:'' });
  assert.deepEqual(personLifeCaption({ birth_year: 1998, birth_month: 6 }, today),
    { birth:'1998.6', death:'', age:'', status:'' });
  assert.deepEqual(personLifeCaption({ death_year: 2021 }, today),
    { birth:'', death:'2021年', age:'', status:'' });
  assert.deepEqual(personLifeCaption({ ...living, death_month:6, death_day:12 }, today),
    { birth:'1983.4.28', death:'6月12日', age:'', status:'' });
  assert.deepEqual(personLifeCaption({ birth_month:2, birth_day:29, death_day:8 }, today),
    { birth:'2月29日', death:'8日', age:'', status:'' });
  assert.equal(personDateCaption({ birth_year:1998, birth_day:11 },'birth'),'1998年11日');
  assert.deepEqual(personLifeCaption({}, today), { birth:'', death:'', age:'', status:'' });
});

test('year options include Japanese eras, while display dates remain Gregorian', () => {
  assert.equal(yearWithEra(1983), '1983年/昭和58年');
  assert.equal(yearWithEra(1989), '1989年/昭和64年・平成元年');
  assert.equal(yearWithEra(2019), '2019年/平成31年・令和元年');
  assert.equal(personDateCaption({ birth_year: 1989, birth_month: 1 }, 'birth', 'long'), '1989年1月');
  assert.equal(personDateCaption({ death_year: 2019, death_month: 5, death_day: 1 }, 'death', 'long'), '2019年5月1日');
});

test('Japanese year input translates era years and respects transition dates', () => {
  assert.equal(yearFromJapaneseEra('昭和',29,2026),1954);
  assert.equal(yearFromJapaneseEra('昭和',64,2026),1989);
  assert.equal(yearFromJapaneseEra('昭和',65,2026),null);
  assert.equal(yearFromJapaneseEra('平成',1,2026),1989);
  assert.equal(yearFromJapaneseEra('令和',1,2026),2019);
  assert.equal(yearFromJapaneseEra('令和',9,2026),null);
  assert.equal(yearFromJapaneseEra('明治',45,2026),1912);
  assert.equal(yearFromJapaneseEra('明治',46,2026),null);
  assert.equal(yearFromJapaneseEra('昭和',0,2026),null);
  assert.equal(yearFromJapaneseEra('不明',1,2026),null);
  assert.deepEqual(japaneseYearLabels(1989,1),['昭和64年','平成元年']);
  assert.deepEqual(japaneseYearLabels(1989,1,7),['昭和64年']);
  assert.deepEqual(japaneseYearLabels(1989,1,8),['平成元年']);
  assert.deepEqual(japaneseYearLabels(2019,5),['令和元年']);
});

test('omits age when a precise current age is unavailable', () => {
  const today = new Date('2026-11-22T15:00:00Z');
  for (const person of [
    { birth_year: 1980 },
    { birth_year: 1980, birth_month: 11 },
    { birth_year: 1980, birth_month: 2, birth_day: 30 },
    { birth_year: 2027, birth_month: 1, birth_day: 1 },
    { birth_year: 1980, birth_month: 11, birth_day: 23, death_year: 2020 },
  ]) assert.equal(currentPersonAge(person, today), null);
});

test('comparison captions prioritize known age, then the death year for deceased people', () => {
  const now = new Date('2026-12-13T12:00:00+09:00');
  const dates = { birth_year:1910, birth_month:1, birth_day:17 };
  assert.deepEqual(personTreeLifeCaption({ ...dates,is_deceased:false },{ now }),
    { birth:'1910.1.17',death:'',age:'116歳' });
  assert.deepEqual(personTreeLifeCaption(dates,{ now }),{ birth:'1910.1.17',death:'',age:'' });
  assert.equal(personTreeLifeCaption({ ...dates,death_year:1987,death_month:3 }).age,'享年77歳');
  assert.equal(personTreeLifeCaption({ ...dates,death_year:1987,death_month:3 }).death,'');
  assert.deepEqual(personTreeLifeCaption({ ...dates,death_year:1987 }),
    { birth:'1910.1.17',death:'1987年',age:'' });
  assert.equal(personTreeLifeCaption({ birth_year:1909,death_year:1989,death_month:2 },
    { era:'japanese' }).death,'平成元年');
  assert.deepEqual(personTreeLifeCaption({ ...dates,is_deceased:true,death_month:6 }),
    { birth:'1910.1.17',death:'',age:'' });
});


test('a historic birth date does not display an implausible current age or imply death', () => {
  const now = new Date('2026-12-13T12:00:00+09:00');
  const person = { birth_year:1884, birth_month:1, birth_day:1, is_deceased:false };
  assert.equal(currentPersonAge(person,now),null);
  assert.deepEqual(personLifeCaption(person,now),{ birth:'1884.1.1',death:'',age:'',status:'' });
  assert.deepEqual(personTreeLifeCaption(person,{ now }),{ birth:'1884.1.1',death:'',age:'' });
  assert.equal(personTreeLifeCaption({ ...person,is_deceased:true,death_year:1975 },{ now }).age,'享年91歳');
});

test('old calendar records retain leap months and do not supply a guessed age', async () => {
  const {historicalDateLabel,historicalYear} = await import('../../src/lib/historicalDates.js');
  const date = {era:'安永',year:1,month:4,day:9,leap:true};
  assert.equal(historicalYear('安永',1),1772);
  assert.equal(historicalYear('明治',6),null);
  assert.equal(historicalDateLabel(date),'安永元年閏4月9日（旧暦）');
  const person = {birth_year:1772,birth_historical_date:date,death_year:1840,death_month:1,death_day:1};
  assert.equal(personLifeCaption(person).birth,'安永元年閏4月9日（旧暦）');
  assert.equal(personLifeCaption(person).age,'');
});
