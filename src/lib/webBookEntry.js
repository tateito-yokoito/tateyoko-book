import { familyBookShelfHref } from './bookProductionEntry.js';

export const webBookShelfParams = ['from_shelf', 'shelf_person', 'shelf_family'];

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const demoPerson = /^[a-z0-9][a-z0-9-]{0,79}$/i;

export function webBookFromShelfHref(publicId, person, publicDemo) {
  const params = new URLSearchParams({
    voice: publicId,
    from_shelf: publicDemo ? 'demo' : 'family',
    shelf_person: person.id,
  });
  if (publicDemo) params.set('demo_return', 'books');
  else if (person.family_id) params.set('shelf_family', person.family_id);
  return '/?' + params;
}

export function webBookShelfReturnHref(params) {
  const person = params.get('shelf_person') || '';
  if (params.get('from_shelf') === 'demo' && demoPerson.test(person)) {
    return '/demo?' + new URLSearchParams({ person, tab:'books' });
  }
  if (params.get('from_shelf') !== 'family' || !uuid.test(person)) return null;
  const family = params.get('shelf_family') || '';
  if (family && !uuid.test(family)) return null;
  return familyBookShelfHref(person, family);
}
