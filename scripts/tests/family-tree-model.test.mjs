import test from 'node:test';
import assert from 'node:assert/strict';
import { treeNeighbors, familyRelationSuggestions, authoredFamilyRelationSuggestions, familyRelationPrompt, relationCandidates,
  spouseParentPairs, nextMatchingRelationSuggestion, familyTreeScope } from '../../src/lib/familyTreeModel.js';
import { extendedPublicFamilyDemoTree } from '../../src/lib/familyTreeDemoData.js';
import { createFamilyTreeBranches } from '../../src/lib/familyTreeBranches.js';

const people = ['self', 'father', 'mother', 'spouse', 'child', 'sibling', 'grandparent', 'aunt']
  .map(id => ({ id, display_name: id }));
const relations = [
  ['parent_child', 'father', 'self'], ['parent_child', 'mother', 'self'],
  ['parent_child', 'father', 'sibling'], ['spouse', 'self', 'spouse'],
  ['parent_child', 'self', 'child'], ['parent_child', 'spouse', 'child'],
  ['parent_child', 'grandparent', 'father'], ['parent_child', 'grandparent', 'aunt'],
].map(([relation_type, person_a_id, person_b_id], index) =>
  ({ id: String(index), relation_type, person_a_id, person_b_id }));
const ids = items => items.map(item => item.person.id);

test('every center uses its own parents, spouses, siblings, and children', () => {
  const expected = {
    self: { parents: ['father','mother'], spouses: ['spouse'], siblings: ['sibling'], children: ['child'] },
    father: { parents: ['grandparent'], spouses: [], siblings: ['aunt'], children: ['self','sibling'] },
    mother: { parents: [], spouses: [], siblings: [], children: ['self'] },
    spouse: { parents: [], spouses: ['self'], siblings: [], children: ['child'] },
    child: { parents: ['self','spouse'], spouses: [], siblings: [], children: [] },
  };
  for (const [center, groups] of Object.entries(expected)) {
    const actual = treeNeighbors(center, people, relations);
    for (const [group, wanted] of Object.entries(groups)) assert.deepEqual(ids(actual[group]), wanted,
      `${center} ${group}`);
  }
});

test('sharing a child does not invent a spouse relationship', () => {
  assert.deepEqual(ids(treeNeighbors('father', people, relations).spouses), []);
  assert.deepEqual(ids(treeNeighbors('mother', people, relations).spouses), []);
});

test('the ancestor view walks both lines upward and excludes descendants and collateral relatives', () => {
  const { people, relations } = extendedPublicFamilyDemoTree();
  const scope = (mode,center) => familyTreeScope(mode,center,people,relations).people.map(person => person.id);
  assert.deepEqual(scope('focus','self'),['self','father','mother','spouse','child','sister','daughter',
    'spouse-father','spouse-mother']);
  const ownLine = scope('lineage','self');
  for (const id of ['self','edo','mother-father','mother-mother']) assert.ok(ownLine.includes(id));
  for (const id of ['spouse','spouse-father','sister','niece','fathers-cousin','child','daughter']) assert.ok(!ownLine.includes(id));
  const childLine = scope('lineage','child');
  for (const id of ['spouse','spouse-father','spouse-mother','edo']) assert.ok(childLine.includes(id));
  assert.ok(!childLine.includes('daughter'));
  assert.ok(scope('lineage','father').includes('edo'));
  assert.ok(!scope('lineage','father').includes('self'));
  assert.ok(!scope('lineage','father').includes('mother-father'));
  assert.deepEqual(scope('lineage','mother'),['mother','mother-father','mother-mother']);
  assert.ok(!scope('lineage','father').includes('fathers-cousin'));
  assert.ok(scope('whole','father').includes('fathers-cousin'));
});

test('the close view adds parents of current partners only and requires a registered parent link', () => {
  const members = ['center','current','former','partner-parent','former-parent','missing-branch'].map(id => ({ id }));
  const link = (relation_type,person_a_id,person_b_id,spouse_end_reason) => ({
    relation_type,person_a_id,person_b_id,spouse_end_reason,
  });
  const links = [link('spouse','center','current'),link('spouse','center','former','divorced'),
    link('parent_child','partner-parent','current'),link('parent_child','former-parent','former'),
    link('parent_child','missing-branch','partner-parent')];
  assert.deepEqual(familyTreeScope('focus','center',members,links).people.map(({ id }) => id),
    ['center','current','former','partner-parent']);
});

test('scope only follows recorded parent links among visible people', () => {
  const persons = ['start','adoptive','ancestor','child','other-parent','cousin'].map(id => ({id}));
  const links = [
    ['adoptive','start','養親'], ['ancestor','adoptive'], ['ancestor','cousin'],
    ['start','child'], ['other-parent','child'], ['hidden','start'], ['hidden','other-parent'],
  ].map(([person_a_id,person_b_id,kind]) => ({relation_type:'parent_child',person_a_id,person_b_id,kind}));
  const visible = familyTreeScope('lineage','start',persons,links);
  assert.deepEqual(visible.people.map(person => person.id),['start','adoptive','ancestor']);
  assert.equal(visible.relations[0].kind,'養親');
  assert.ok(visible.relations.every(link => [link.person_a_id,link.person_b_id]
    .every(id => visible.people.some(person => person.id === id))));
});

test('branches expand one step at a time, and folding a parent branch hides nested expansions', () => {
  const { people, relations } = extendedPublicFamilyDemoTree();
  const tree = createFamilyTreeBranches(people,relations);
  const sibling = tree.byPerson.get('great-grandfather').find(group => group.direction === 'down').key;
  const child = tree.byPerson.get('grandfathers-brother').find(group => group.direction === 'down').key;
  const greatGrandparents = tree.byPerson.get('fathers-father').find(group => group.direction === 'up').key;
  const openingParents = tree.resolve('focus','father',{ [greatGrandparents]:'open' });
  assert.ok(openingParents.has('great-grandfather') && openingParents.has('great-grandmother'));
  assert.ok(!openingParents.has('grandfathers-brother') && !openingParents.has('late-meiji'));
  const first = tree.resolve('lineage','self',{ [sibling]:'open' });
  assert.ok(first.has('grandfathers-brother'));
  assert.ok(!first.has('fathers-cousin'));
  assert.ok(tree.resolve('lineage','self',{ [sibling]:'open',[child]:'open' }).has('fathers-cousin'));
  assert.ok(!tree.resolve('lineage','self',{ [child]:'open' }).has('fathers-cousin'));
  const myChildren = tree.byPerson.get('self').find(group => group.direction === 'down').key;
  const whole = tree.resolve('whole','self',{ [child]:'closed',[myChildren]:'closed' });
  assert.ok(whole.has('fathers-father') && whole.has('grandfathers-brother'));
  assert.ok(!whole.has('fathers-cousin') && !whole.has('child'));
  assert.ok(tree.resolve('whole','self',{ [child]:'closed' }).has('child'));
  const reopened = tree.resolve('whole','self',{ [child]:'reopened' });
  assert.ok(reopened.has('fathers-cousin') && !reopened.has('cousins-child'));
});

test('visible shared relatives and their saved lines survive another branch being folded', () => {
  const members = ['center','parent-a','parent-b','shared','solo'].map(id => ({ id }));
  const edges = [['parent-a','center'],['parent-b','center'],['parent-a','shared'],
    ['parent-b','shared'],['parent-a','solo'],['parent-a','not-visible']].map(([person_a_id,person_b_id],i) =>
    ({ id:`p${i}`,relation_type:'parent_child',person_a_id,person_b_id }));
  const tree = createFamilyTreeBranches(members,edges);
  const groups = tree.byPerson.get('parent-a').filter(group => group.direction === 'down');
  assert.equal(groups.length,2);
  const solo = groups.find(group => group.targets.includes('solo'));
  const shared = groups.find(group => group.targets.includes('shared'));
  assert.equal(tree.byPerson.get('parent-b').find(group => group.direction === 'down'),shared);
  assert.deepEqual(shared.targets,['center','shared']);
  assert.ok(!tree.byPerson.get('center').some(group => group.direction === 'down'));
  const visible = tree.resolve('whole','center',{ [solo.key]:'closed' });
  assert.ok(visible.has('shared'));
  assert.ok(!visible.has('solo'));
  assert.ok(tree.scope(visible).relations.some(edge => edge.person_a_id === 'parent-a' && edge.person_b_id === 'shared'));
  assert.ok(tree.byPerson.get('parent-a').every(group => !group.targets.includes('not-visible')));
});

test('a visible child and parent share one control for the other parent', () => {
  const { people,relations } = extendedPublicFamilyDemoTree();
  const tree = createFamilyTreeBranches(people,relations);
  const mode = 'focus', center = 'self';
  const controls = changes => tree.controls(mode,center,changes,tree.resolve(mode,center,changes));
  const children = controls({}).find(({ group }) => group.direction === 'down' && group.anchors.includes('sister'));
  const withNiece = tree.toggle({},children);
  const next = controls(withNiece);
  const partner = next.filter(item => item.targets?.includes('sister-partner'));
  assert.equal(partner.length,1);
  assert.equal(partner[0].group.direction,'side');
  assert.deepEqual(partner[0].group.anchors,['sister']);
  assert.ok(!next.some(item => item.group.direction === 'up' && item.group.anchors.includes('niece')));
  const withPartner = tree.toggle(withNiece,partner[0]);
  assert.ok(tree.resolve(mode,center,withPartner).has('sister-partner'));
  const fold = controls(withPartner).find(item => item.group === partner[0].group);
  const afterFold = tree.resolve(mode,center,tree.toggle(withPartner,fold));
  assert.ok(afterFold.has('niece') && !afterFold.has('sister-partner'));
});

test('opening a parent branch leaves the separate sibling branch as an optional next step', () => {
  const { people,relations } = extendedPublicFamilyDemoTree();
  const tree = createFamilyTreeBranches(people,relations);
  const mode = 'focus', center = 'self';
  const controls = changes => tree.controls(mode,center,changes,tree.resolve(mode,center,changes));
  const parents = controls({}).find(({ group }) => group.direction === 'up' && group.anchors.includes('spouse-father'));
  const withParents = tree.toggle({},parents);
  const siblings = controls(withParents).find(item => item.targets?.includes('spouse-uncle'));
  assert.ok(controls(withParents).find(item => item.group === parents.group).expanded);
  assert.deepEqual(siblings.targets,['spouse-uncle']);
  assert.equal(siblings.group.direction,'down');
  const withSiblings = tree.resolve(mode,center,tree.toggle(withParents,siblings));
  assert.ok(withSiblings.has('spouse-uncle') && !withSiblings.has('spouse-cousin'));
});

test('overlapping branch controls open distinct people even when their targets only partly overlap', () => {
  const members = ['center','parent','child','other-parent','other-partner','third-parent'].map(id => ({ id }));
  const edges = [['parent_child','parent','child'],['parent_child','other-parent','child'],
    ['parent_child','third-parent','child'],['spouse','parent','other-parent'],['spouse','parent','other-partner']]
    .map(([relation_type,person_a_id,person_b_id],i) => ({ id:`r${i}`,relation_type,person_a_id,person_b_id }));
  const tree = createFamilyTreeBranches(members,edges);
  const base = {people:members.filter(person => ['center','parent','child'].includes(person.id))};
  const visible = tree.resolve('focus','center',{},base);
  const controls = tree.controls('focus','center',{},visible,base);
  assert.deepEqual(controls.find(item => item.group.direction === 'up').targets,['third-parent']);
  const side = controls.find(item => item.group.direction === 'side');
  assert.deepEqual(side.targets,['other-parent','other-partner']);
  const newVisible = tree.resolve('focus','center',tree.toggle({},side),base);
  assert.deepEqual([...newVisible].filter(id => !visible.has(id)),side.targets);
});

test('a child joins a couple line only when both parents and their marriage are saved', () => {
  const pairs = edges => spouseParentPairs(edges.filter(row => row.relation_type==='parent_child' && row.person_b_id==='child'),
    edges.filter(row => row.relation_type==='spouse'));
  assert.deepEqual(pairs(relations),[{ids:['self','spouse'],kind:'biological'}]);
  assert.deepEqual(pairs(relations.filter(row => row.relation_type!=='spouse')),[]);
  assert.deepEqual(pairs(relations.filter(row => row.person_a_id!=='spouse')),[]);
});

test('shared parents are proposed, never added as spouses', () => {
  const suggestions = familyRelationSuggestions(people,relations);
  assert.equal(suggestions.some(item => item.kind === 'shared_child_spouse'
    && [item.person_a_id,item.person_b_id].includes('father')
    && [item.person_a_id,item.person_b_id].includes('mother')),true);
  assert.deepEqual(ids(treeNeighbors('father', people, relations).spouses), []);
});

test('a spouse with an unlinked child is proposed once and decisions persist', () => {
  const base = relations.filter(row => !(row.person_a_id === 'spouse' && row.person_b_id === 'child'));
  const proposal = familyRelationSuggestions(people,base).find(item =>
    item.kind === 'spouse_child_parent' && item.person_a_id === 'spouse' && item.person_b_id === 'child');
  assert.ok(proposal);
  assert.equal(proposal.anchor_parent_id,'self');
  const decision = { kind:proposal.kind,person_a_id:proposal.person_a_id,
    person_b_id:proposal.person_b_id,status:'declined' };
  assert.equal(familyRelationSuggestions(people,base,[decision]).some(item => item.key === proposal.key),false);
  assert.equal(familyRelationSuggestions(people,base,[{...decision,status:'later'}])
    .find(item => item.key === proposal.key)?.status,'later');
});

test('confirming one child continues with the same proposed parent only', () => {
  const first = {key:'first',kind:'spouse_child_parent',person_a_id:'mother',status:null};
  const unrelated = {key:'other',kind:'spouse_child_parent',person_a_id:'father',status:null};
  const later = {key:'later',kind:'spouse_child_parent',person_a_id:'mother',status:'later'};
  const second = {key:'second',kind:'spouse_child_parent',person_a_id:'mother',status:null};
  assert.equal(nextMatchingRelationSuggestion([first,unrelated,later,second],first),second);
  assert.equal(nextMatchingRelationSuggestion([first,later],first),null);
  assert.equal(nextMatchingRelationSuggestion([first,second],{
    ...first,kind:'shared_child_spouse',key:'couple',
  }),null);
});

test('relationship picker narrows people after choosing a role without guessing unknown gender', () => {
  const profiles = [...people.map(item => ({ ...item, gender:item.id === 'mother' ? 'female'
    : item.id === 'aunt' ? 'female' : item.id === 'grandparent' ? 'male' : null })),
  {id:'unlinked-man',display_name:'unlinked man',gender:'male'},
  {id:'unlinked-unknown',display_name:'unlinked unknown',gender:null}];
  const self = profiles.find(item => item.id === 'self');
  assert.deepEqual(relationCandidates(self,profiles,relations,'').map(item => item.id),[]);
  const fathers = relationCandidates(self,profiles,relations,'father').map(item => item.id);
  assert.ok(fathers.includes('unlinked-man'));
  assert.ok(fathers.includes('unlinked-unknown'));
  assert.ok(!fathers.includes('aunt'));
  assert.ok(!fathers.includes('grandparent'));
  assert.ok(!fathers.includes('sibling'));
  assert.ok(!fathers.includes('child'));
  const spouses = relationCandidates(self,profiles,relations,'spouse').map(item => item.id);
  assert.ok(!spouses.includes('sibling'));
  assert.ok(!spouses.includes('father'));
  assert.ok(!spouses.includes('spouse'));
});

test('declining a parent continues through the same child’s other possible parents', () => {
  const members = ['anchor','first','second','third','child','other-child'].map(id => ({ id, display_name:id }));
  const links = [
    { relation_type:'spouse', person_a_id:'anchor', person_b_id:'second', spouse_end_reason:'divorced' },
    { relation_type:'spouse', person_a_id:'anchor', person_b_id:'first' },
    { relation_type:'spouse', person_a_id:'anchor', person_b_id:'third', spouse_end_reason:'widowed' },
    { relation_type:'parent_child', person_a_id:'anchor', person_b_id:'other-child' },
    { relation_type:'parent_child', person_a_id:'anchor', person_b_id:'child' },
  ];
  const suggestions = familyRelationSuggestions(members,links);
  const forChild = suggestions.filter(item => item.child_id === 'child');
  assert.deepEqual(forChild.map(item => item.person_a_id),['first','second','third']);
  const [first,second,third] = forChild;
  assert.equal(nextMatchingRelationSuggestion(suggestions,first,'no'),second);
  const decisions = [{...first,status:'declined'}];
  const remaining = familyRelationSuggestions(members,links,decisions);
  assert.equal(nextMatchingRelationSuggestion(remaining,second,'no')?.key,third.key);
  assert.equal(nextMatchingRelationSuggestion(familyRelationSuggestions(members,links,[
    ...decisions,{...second,status:'declined'},
  ]),third,'no'),null);
});


test('a shared-parent prompt belongs to the person who entered the triggering link', () => {
  const links = [
    {id:'older',relation_type:'parent_child',person_a_id:'father',person_b_id:'self',created_at:'2026-12-04T00:51:40Z'},
    {id:'newer',relation_type:'parent_child',person_a_id:'mother',person_b_id:'self',created_at:'2026-12-04T00:55:38Z'},
  ];
  const candidates = familyRelationSuggestions(people,links);
  assert.equal(candidates.length,1);
  assert.deepEqual(authoredFamilyRelationSuggestions(candidates,[]),[]);
  assert.deepEqual(authoredFamilyRelationSuggestions(candidates,['older']),[]);
  const owned = authoredFamilyRelationSuggestions(candidates,['newer']);
  assert.equal(owned[0].source_relation_id,'newer');
  assert.equal(familyRelationPrompt(owned,null),null);
  assert.equal(familyRelationPrompt(owned,'unrelated'),null);
  assert.equal(familyRelationPrompt(owned,'self'),owned[0]);
  const declined = [{kind:'shared_child_spouse',person_a_id:'father',person_b_id:'mother',status:'declined'}];
  assert.deepEqual(authoredFamilyRelationSuggestions(familyRelationSuggestions(people,links,declined),['newer']),[]);
});

test('a deferred suggestion is kept for authored review without opening a modal', () => {
  const links = [
    {id:'spouse',relation_type:'spouse',person_a_id:'self',person_b_id:'spouse',created_at:'2026-12-04T00:00:00Z'},
    {id:'child',relation_type:'parent_child',person_a_id:'self',person_b_id:'child',created_at:'2026-12-05T00:00:00Z'},
  ];
  const decisions = [{kind:'spouse_child_parent',person_a_id:'spouse',person_b_id:'child',status:'later'}];
  const owned = authoredFamilyRelationSuggestions(familyRelationSuggestions(people,links,decisions),['child']);
  assert.equal(owned.length,1);
  assert.equal(owned[0].status,'later');
  assert.equal(familyRelationPrompt(owned,'child'),null);
});

test('an adoptive parent’s spouse remains a candidate alongside two recorded biological parents', () => {
  const people = ['child','first','second','adopter','spouse'].map(id => ({id}));
  const parents = ['first','second','adopter'].map(id => ({
    id, relation_type:'parent_child', person_a_id:id, person_b_id:'child',
    parentage_kind:id === 'adopter' ? 'adoptive' : 'biological',
  }));
  const spouse = {id:'couple',relation_type:'spouse',person_a_id:'adopter',person_b_id:'spouse'};
  const [candidate] = familyRelationSuggestions(people,[...parents,spouse]);
  assert.equal(candidate.person_a_id,'spouse');
  assert.equal(candidate.person_b_id,'child');
  assert.equal(candidate.parentage_kind,'adoptive');
  assert.equal(familyRelationSuggestions(people,[...parents,spouse],
    [{kind:candidate.kind,person_a_id:'spouse',person_b_id:'child',status:'declined'}]).length,0);
});
