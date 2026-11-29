import test from 'node:test';
import assert from 'node:assert/strict';
import { currentPersonAge, personDateCaption, personLifeCaption, yearWithEra } from '../../src/lib/personAge.js';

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
    { birth:'1983.4.28', death:'', age:'43歳' });
  assert.deepEqual(personLifeCaption({ ...deceased, death_year: 1987, death_month: 3, death_day: 9 }, today),
    { birth:'1910.1.17', death:'1987.3.9', age:'享年77歳' });
  assert.deepEqual(personLifeCaption({ ...deceased, death_year: 1987, death_month: 3 }, today),
    { birth:'1910.1.17', death:'1987.3', age:'享年77歳' });
  assert.deepEqual(personLifeCaption({ ...deceased, death_year: 1987 }, today),
    { birth:'1910.1.17', death:'1987年', age:'' });
  assert.deepEqual(personLifeCaption({ birth_year: 1998 }, today),
    { birth:'1998年', death:'', age:'' });
  assert.deepEqual(personLifeCaption({ birth_year: 1998, birth_month: 6 }, today),
    { birth:'1998.6', death:'', age:'' });
  assert.deepEqual(personLifeCaption({ death_year: 2021 }, today),
    { birth:'', death:'2021年', age:'' });
  assert.deepEqual(personLifeCaption({}, today), { birth:'', death:'', age:'' });
});

test('year options include Japanese eras, while display dates remain Gregorian', () => {
  assert.equal(yearWithEra(1983), '1983年/昭和58年');
  assert.equal(yearWithEra(1989), '1989年/昭和64年・平成元年');
  assert.equal(yearWithEra(2019), '2019年/平成31年・令和元年');
  assert.equal(personDateCaption({ birth_year: 1989, birth_month: 1 }, 'birth', 'long'), '1989年1月');
  assert.equal(personDateCaption({ death_year: 2019, death_month: 5, death_day: 1 }, 'death', 'long'), '2019年5月1日');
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
