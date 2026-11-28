import test from 'node:test';
import assert from 'node:assert/strict';
import { currentPersonAge, personBirthCaption } from '../../src/lib/personAge.js';

test('uses the Japanese calendar day for the birthday boundary', () => {
  const person = { birth_year: 1980, birth_month: 11, birth_day: 23 };
  assert.equal(currentPersonAge(person, new Date('2026-11-22T14:59:00Z')), 45);
  assert.equal(currentPersonAge(person, new Date('2026-11-22T15:00:00Z')), 46);
});

test('tree captions display only registered date parts and certain ages', () => {
  const today = new Date('2026-11-28T15:00:00Z');
  const living = { birth_year: 1983, birth_month: 4, birth_day: 28 };
  const deceased = { birth_year: 1910, birth_month: 1, birth_day: 17 };
  assert.equal(personBirthCaption(living, today), '1983.4.28 / 43歳');
  assert.equal(personBirthCaption({ ...deceased, death_year: 1987, death_month: 3, death_day: 9 }, today), '1910.1.17 / 享年77歳');
  assert.equal(personBirthCaption({ ...deceased, death_year: 1987, death_month: 3 }, today), '1910.1.17 / 享年77歳');
  assert.equal(personBirthCaption({ ...deceased, death_year: 1987 }, today), '1910.1.17');
  assert.equal(personBirthCaption({ birth_year: 1998 }, today), '1998');
  assert.equal(personBirthCaption({ birth_year: 1998, birth_month: 6 }, today), '1998.6');
  assert.equal(personBirthCaption({}, today), '');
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
