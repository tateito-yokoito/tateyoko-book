import test from 'node:test';
import assert from 'node:assert/strict';
import { ancestorBranchOrder, layoutWholeFamily, TREE_NODE_WIDTH } from '../../src/lib/familyTreeLayout.js';
import { extendedPublicFamilyDemoTree } from '../../src/lib/familyTreeDemoData.js';
import { createFamilyTreeBranches } from '../../src/lib/familyTreeBranches.js';
import { familyTreeBranchMarks } from '../../src/lib/familyTreeBranchMarks.js';
import { treeOrderReview } from '../previews/tree-order/scenarios.js';

const people = ['grandfather','grandmother','father','mother','self','sister','partner','child','unlinked']
  .map(id => ({ id, display_name:id }));
const link = (id, type, a, b) => ({ id, relation_type:type, person_a_id:a, person_b_id:b });
const flipGender = person => ({...person,gender:person.gender==='male'?'female':person.gender==='female'?'male':person.gender});
const relations = [
  link('g1','spouse','grandfather','grandmother'),
  link('g2','parent_child','grandfather','father'),
  link('g3','parent_child','grandmother','father'),
  link('f1','parent_child','father','self'),
  link('f2','parent_child','mother','self'),
  link('f3','parent_child','father','sister'),
  link('f4','parent_child','mother','sister'),
  link('s1','spouse','self','partner'),
  link('c1','parent_child','self','child'),
  link('c2','parent_child','partner','child'),
];

test('whole family and print plan include every saved person and only saved spouse lines', () => {
  const plan = layoutWholeFamily(people, relations);
  assert.deepEqual(new Set(plan.nodes.map(node => node.person.id)), new Set(people.map(person => person.id)));
  assert.equal(plan.paths.filter(path => path.kind === 'spouse').length, 2);
  assert.ok(!plan.paths.some(path => path.id === 'father:mother'));
  const levels = new Map(plan.nodes.map(node => [node.person.id, node.generation]));
  assert.ok(levels.get('grandfather') < levels.get('father'));
  assert.ok(levels.get('father') < levels.get('self'));
  assert.ok(levels.get('self') < levels.get('child'));
  assert.equal(levels.get('self'), levels.get('partner'));
  assert.ok(plan.paths.some(path => path.id.startsWith('trunk:couple:partner:self')));
});

test('whole and lineage views keep a spouse’s shorter family branch beside their side of the tree', () => {
  const members = [
    ['ancestor','male'], ['father','male'], ['mother','female'], ['self','male'], ['partner','female'],
    ['partner-father','male'], ['partner-mother','female'], ['partner-sister','female'],
  ].map(([id,gender]) => ({ id,gender }));
  const links = [
    link('a','parent_child','ancestor','mother'),
    link('m','spouse','father','mother'),
    link('f','parent_child','father','self'), link('m-self','parent_child','mother','self'),
    link('couple','spouse','self','partner'),
    link('p','spouse','partner-father','partner-mother'),
    link('pm','parent_child','partner-mother','partner'), link('pf','parent_child','partner-father','partner'),
    link('pms','parent_child','partner-mother','partner-sister'), link('pfs','parent_child','partner-father','partner-sister'),
  ];
  const branchOrder = ancestorBranchOrder(members,links,'self');
  for (const layoutMode of ['whole','lineage']) for (const style of ['photo','classic']) {
    const plan = layoutWholeFamily(members,links,{ centerId:'self',branchOrder,layoutMode,style });
    const x = id => plan.nodes.find(node => node.person.id === id).x;
    const gap = x('mother') - x('partner-father') - TREE_NODE_WIDTH;
    assert.ok(gap >= 0 && gap <= plan.metrics.columnGap+1);
    const partnerBranch = plan.childJunctions.find(branch => branch.childIds.has('partner'));
    assert.deepEqual(new Set(partnerBranch.parentIds),new Set(['partner-father','partner-mother']));
  }
});

test('both sides align to the selected person, even when one branch is much older', () => {
  const { people,relations } = extendedPublicFamilyDemoTree();
  const tree = createFamilyTreeBranches(people,relations);
  const full = layoutWholeFamily(people,relations,{ centerId:'self' });
  const generations = new Map(full.nodes.map(node => [node.person.id,node.generation]));
  const grandfatherIds = ['fathers-father','fathers-mother','mother-father','mother-mother'];
  assert.equal(generations.get('edo'),-7);
  assert.equal(generations.get('self'),0);
  assert.ok(grandfatherIds.every(id => generations.get(id) === -2));
  const siblingBranch = tree.byPerson.get('great-grandfather').find(group => group.direction === 'down');
  for (const changes of [{},{ [siblingBranch.key]:'open' }]) {
    const scope = tree.scope(tree.resolve('lineage','self',changes));
    const plan = layoutWholeFamily(scope.people,scope.relations,{ generations });
    assert.equal(new Set(grandfatherIds.map(id => plan.nodes.find(node => node.person.id === id).y)).size,1);
  }
  const visible = tree.scope(tree.resolve('lineage','self',{}));
  const plan = layoutWholeFamily(visible.people,visible.relations,{ generations });
  const junction = plan.childJunctions.find(item => item.childIds.has('fathers-father'));
  assert.deepEqual(junction.parentIds,['great-grandfather','great-grandmother']);
  assert.ok(plan.paths.some(path => path.id.startsWith('trunk:couple:great-grandfather:great-grandmother')
    && path.d.endsWith(`V ${junction.y}`)));
  const shifted = layoutWholeFamily(people,relations,{ centerId:'father' });
  assert.equal(shifted.nodes.find(node => node.person.id === 'father').generation,0);
  assert.equal(shifted.nodes.find(node => node.person.id === 'edo').generation,-6);
});

test('classic disjoint parent lines align with room for the child stems and clear spouse controls', () => {
  const members = [
    ['mother','female'], ['father','male'], ['self','male'], ['partner','female'], ['adopter','male'],
    ['partner-mother','female'], ['partner-father','male'],
  ].map(([id,gender]) => ({ id,gender,display_name:id }));
  const links = [
    link('self-couple','spouse','partner','self'), link('parents','spouse','mother','father'),
    link('partner-parents','spouse','partner-mother','partner-father'),
    link('self-mother','parent_child','mother','self'), link('self-father','parent_child','father','self'),
    link('partner-mother','parent_child','partner-mother','partner'), link('partner-father','parent_child','partner-father','partner'),
    { ...link('adoption','parent_child','adopter','self'),parentage_kind:'adoptive' },
  ];
  const branchOrder = ancestorBranchOrder(members,links,'self');
  const plan = layoutWholeFamily(members,links,{ centerId:'self',branchOrder,layoutMode:'lineage',style:'classic' });
  const gap = (id,junction) => plan.nodes.find(node => node.person.id===id).y-junction.y;
  const selfBranches = plan.childJunctions.filter(junction => junction.childIds.has('self'));
  assert.ok(selfBranches.every(junction => gap('self',junction)>=20));
  const couple = plan.paths.find(path => path.id==='self-couple');
  const control = { group:{ direction:'side', anchors:['self','partner'], label:'配偶者' }, expanded:true };
  for (const zoom of [1,.42,1.5]) {
    const [mark] = familyTreeBranchMarks(plan,[control],'self',zoom);
    assert.ok(Math.abs(mark.y-couple.y)>15);
  }
});

test('classic child controls stay near short captions when branches open and close', () => {
  const members = [
    { id:'parent',display_name:'田中 幸一' },
    { id:'child',display_name:'田中 花子' },
  ];
  const edges = [link('parent-child','parent_child','parent','child')];
  for (const expanded of [false,true]) {
    const plan = layoutWholeFamily(expanded ? members : members.slice(0,1),expanded ? edges : [],
      { centerId:'parent',layoutMode:'lineage',style:'classic' });
    const parent = plan.nodes.find(node => node.person.id==='parent');
    const control = { expanded,group:{ direction:'down',anchors:['parent'],family:{ children:['child'] },label:'子ども' } };
    for (const zoom of [.69,1.26,1.88]) {
      const [mark] = familyTreeBranchMarks(plan,[control],'parent',zoom);
      assert.equal(mark.x,parent.x+TREE_NODE_WIDTH/2);
      assert.equal(mark.y-parent.y-parent.visibleCaptionHeight,22);
    }
  }
});

test('nearby ancestor and sibling controls stay distinct while the sibling mark stays on its branch', () => {
  const fixture = extendedPublicFamilyDemoTree();
  const { relations } = fixture;
  const people = fixture.people.map(flipGender);
  const tree = createFamilyTreeBranches(people,relations);
  const center = 'self';
  const full = layoutWholeFamily(people,relations,{ centerId:center });
  const generations = new Map(full.nodes.map(node => [node.person.id,node.generation]));
  const scenarios = {
    focus:[['up','father'],['up','mother'],['down','sister'],['side','sister']],
    lineage:[['side','self'],['up','spouse'],['down','spouse-father']],
  };
  for (const [mode,actions] of Object.entries(scenarios)) {
    let changes = {};
    for (const [direction,anchor] of actions) {
      const controls = tree.controls(mode,center,changes,tree.resolve(mode,center,changes));
      const control = controls.find(({ group }) => group.direction === direction && group.anchors.includes(anchor));
      changes = tree.toggle(changes,control);
    }
    const visible = tree.resolve(mode,center,changes);
    const scope = tree.scope(visible);
    const plan = layoutWholeFamily(scope.people,scope.relations,{ generations });
    const controls = tree.controls(mode,center,changes,visible);
    const portrait = plan.nodes.find(node => node.person.id === 'spouse-father');
    const junction = plan.childJunctions.find(group => group.childIds.has('mother'));
    const heights = new Set();
    for (const zoom of [1,.74,.58,.42]) {
      const marks = familyTreeBranchMarks(plan,controls,center,zoom);
      const parents = marks.find(mark => mark.group.direction === 'up' && mark.anchor === 'spouse-father');
      const sibling = marks.find(mark => mark.targets?.includes('mother-brother'));
      assert.equal(parents.x,portrait.x+TREE_NODE_WIDTH/2);
      assert.ok(parents.y < portrait.y);
      assert.equal(sibling.x,junction.x);
      assert.ok(sibling.y >= junction.trunkTop && sibling.y <= junction.y);
      assert.equal(sibling.guide,undefined);
      assert.ok(Math.hypot(parents.x-sibling.x,parents.y-sibling.y)*zoom >= 47.9);
      heights.add(sibling.y);
    }
    assert.equal(heights.size,1);
  }
});

test('a partner control stays beside the same portrait when zooming next to the center controls', () => {
  const { people,relations } = extendedPublicFamilyDemoTree();
  const center = 'self', mode = 'lineage';
  const tree = createFamilyTreeBranches(people,relations);
  const full = layoutWholeFamily(people,relations,{ centerId:center });
  const generations = new Map(full.nodes.map(node => [node.person.id,node.generation]));
  const initial = tree.resolve(mode,center,{});
  const sibling = tree.controls(mode,center,{},initial).find(mark => mark.targets?.includes('sister'));
  const changes = tree.toggle({},sibling);
  const visible = tree.resolve(mode,center,changes);
  const scope = tree.scope(visible);
  const plan = layoutWholeFamily(scope.people,scope.relations,{ generations });
  const portrait = plan.nodes.find(node => node.person.id === 'sister');
  const controls = tree.controls(mode,center,changes,visible);
  for (const zoom of [1,.58,.42,.3]) {
    const mark = familyTreeBranchMarks(plan,controls,center,zoom)
      .find(item => item.group.direction === 'side' && item.anchor === 'sister');
    assert.equal(mark.x,portrait.x+TREE_NODE_WIDTH+8);
    assert.equal(mark.y,portrait.y+53);
    assert.equal(mark.guide,undefined);
  }
});

test('a cross-generation marriage keeps the existing link and the parent ranks', () => {
  const members = ['a','b','c'].map(id => ({ id }));
  const links = [link('ab','parent_child','a','b'),link('bc','parent_child','b','c'),link('ac','spouse','a','c')];
  const plan = layoutWholeFamily(members,links,{ centerId:'c' });
  assert.deepEqual(plan.nodes.map(node => node.generation),[-2,-1,0]);
  assert.ok(plan.paths.some(path => path.id === 'ac' && path.kind === 'spouse'));
  assert.equal(plan.paths.filter(path => path.id.startsWith('child:')).length,2);
});

test('a shared child without a spouse link retains two separate parent trunks', () => {
  const withoutSpouse = relations.filter(row => row.id !== 's1');
  const plan = layoutWholeFamily(people, withoutSpouse);
  assert.ok(plan.paths.some(path => path.id.startsWith('trunk:parent:self')));
  assert.ok(plan.paths.some(path => path.id.startsWith('trunk:parent:partner')));
  assert.ok(!plan.paths.some(path => path.kind === 'spouse' && path.id === 's1'));
});

test('crossing parent branches stay distinct even when a child sits directly under another couple', () => {
  const fixture = extendedPublicFamilyDemoTree();
  const { relations } = fixture;
  const people = fixture.people.map(flipGender);
  const { paths,childJunctions,nodes } = layoutWholeFamily(people,relations,{ centerId:'self' });
  const mizuno = childJunctions.find(fork => fork.childIds.has('spouse'));
  const tsumugi = childJunctions.find(fork => fork.childIds.has('cousins-child'));
  assert.deepEqual(mizuno.parentIds,['spouse-father','spouse-mother']);
  assert.deepEqual([...mizuno.childIds],['spouse','spouse-sibling']);
  assert.deepEqual(tsumugi.parentIds,['cousins-partner','fathers-cousin']);
  assert.deepEqual([...tsumugi.childIds],['cousins-child']);
  assert.ok(Math.abs(tsumugi.y-mizuno.y)>=16);
  const byEdge = new Map(paths.map(path => [path.id,path]));
  const [entry,joinY] = byEdge.get('child:couple:spouse-father:spouse-mother|0:spouse').d.split(' ').slice(1,3).map(Number);
  const portrait = nodes.find(node => node.person.id === 'spouse');
  assert.equal(joinY,mizuno.y);
  assert.ok(Math.abs(entry-tsumugi.x)>=12);
  assert.ok(Math.abs(entry-(portrait.x+TREE_NODE_WIDTH/2))<=30);
  const horizontal = byEdge.get('branch:couple:spouse-father:spouse-mother|0');
  const vertical = byEdge.get('trunk:couple:cousins-partner:fathers-cousin|0');
  assert.equal(vertical.bridges,undefined);
  assert.equal(horizontal.bridges.length,1);
  const [{d:arc,gap}] = horizontal.bridges;
  const [start,y,end,endY] = [1,2,9,10].map(index=>Number(arc.split(' ')[index]));
  assert.equal(y,mizuno.y);
  assert.equal(endY,y);
  assert.ok(start<tsumugi.x && end>tsumugi.x);
  assert.equal(gap,arc);
  assert.ok(horizontal.d.includes(arc.slice(arc.indexOf('A '))));
  assert.ok(vertical.d.endsWith(`V ${tsumugi.y}`));
  assert.equal(byEdge.get('child:couple:cousins-partner:fathers-cousin|0:cousins-child').bridges,undefined);
});

test('both endings keep the parent branch, while only divorce uses a dashed line', () => {
  const baseline = layoutWholeFamily(people, relations);
  const parentBranch = paths => paths.find(path => path.id.startsWith('trunk:couple:partner:self')).d;
  for (const reason of ['divorced','widowed']) {
    const edited = relations.map(row => row.id === 's1' ? { ...row, spouse_end_reason:reason } : row);
    const { paths } = layoutWholeFamily(people, edited);
    const spouse = paths.find(path => path.id === 's1');
    assert.equal(spouse.endReason, reason);
    assert.equal(spouse.past, reason === 'divorced');
    assert.equal(parentBranch(paths), parentBranch(baseline.paths));
  }
});

test('classic widowhood labels have space from the previous generation’s parent lines', () => {
  const options = { style:'classic' };
  const edited = relations.map(row => row.id === 's1' ? { ...row, spouse_end_reason:'widowed' } : row);
  const baseline = layoutWholeFamily(people,relations,options);
  const plan = layoutWholeFamily(people,edited,options);
  const gap = tree => {
    const spouse = tree.paths.find(path => path.id === 's1');
    const incoming = tree.childJunctions.find(branch => branch.childIds.has('self'));
    return spouse.y - incoming.y;
  };
  assert.ok(gap(plan) >= 30);
  assert.ok(gap(plan) > gap(baseline));
});

test('the shared partner sits between both partners and a child branches from its registered parents', () => {
  const family = ['former','partner','mother','child'].map(id=>({id}));
  const plan = layoutWholeFamily(family,[link('old','spouse','former','mother'),
    link('current','spouse','partner','mother'),link('p1','parent_child','former','child'),
    link('p2','parent_child','mother','child')]);
  const old = plan.paths.find(p=>p.id==='old');
  const middle = plan.nodes.find(n=>n.person.id==='partner');
  assert.equal(old.detour,false);
  const common=plan.nodes.find(n=>n.person.id==='mother');
  const former=plan.nodes.find(n=>n.person.id==='former');
  assert.ok(former.x < common.x && common.x < middle.x);
  assert.ok(!plan.paths.find(p=>p.id==='current').detour);
  assert.ok(plan.paths.find(p=>p.id.startsWith('trunk:couple:')).d.startsWith(`M ${old.x} ${old.y} V`));
});

test('three marriages prioritize child and current partner with clear overhead lanes', async()=>{
  const {scenarios}=await import('../previews/tree-review/scenarios.js');
  for(const key of ['multiple','four','past','network']){
    const {people,relations}=scenarios[key];
    const {nodes,paths}=layoutWholeFamily(people,relations);
    const positions=new Map(nodes.map(n=>[n.person.id,n]));
    const spouses=paths.filter(p=>p.kind==='spouse');
    assert.equal(spouses.length,relations.filter(r=>r.relation_type==='spouse').length);
    for(const route of spouses){
      const link=relations.find(r=>r.id===route.id);
      assert.equal(route.past,link.kind==='元配偶者');
      if(route.detour)assert.ok(route.y>0 && route.y<positions.get(link.person_a_id).y);
    }
    for(const node of nodes)for(const other of nodes){
      if(node!==other && node.generation===other.generation)assert.ok(Math.abs(node.x-other.x)>=146);
    }
    if(key==='multiple'){
      assert.equal(spouses.find(s=>s.id.startsWith('father-')).detour,false);
      assert.equal(spouses.find(s=>s.id.startsWith('mother-step')).detour,true);
      for (const partner of ['father','step','other']) assert.ok(positions.get('mother').x < positions.get(partner).x);
      assert.equal(positions.get('self').x,(positions.get('mother').x+positions.get('father').x)/2);
      assert.equal(positions.get('sister').x,positions.get('mother').x);
    }
  }
});

test('four marriages across four generations keep the overhead child junction clear',async()=>{
  const {scenarios}=await import('../previews/tree-review/scenarios.js');
  const {people,relations}=scenarios.extendedFour;
  const {nodes,paths}=layoutWholeFamily(people,relations);
  const byId=new Map(nodes.map(n=>[n.person.id,n]));
  const edges=new Map(paths.map(p=>[p.id,p]));
  const couple=edges.get('mother-father-元配偶者') || edges.get('father-mother-元配偶者');
  const child=byId.get('self');
  assert.ok(couple.detour);
  assert.deepEqual(edges.get('trunk:couple:father:mother|2').junction,{x:couple.x,y:couple.y});
  assert.equal(child.x+56,couple.x);
  assert.equal(byId.get('grandchild').x,byId.get('thirdChild').x);
  for(const node of nodes.filter(n=>n.generation===1)){
    assert.ok(couple.x<node.x || couple.x>node.x+112);
  }
  for(const link of relations.filter(r=>r.relation_type==='spouse')){
    const route=edges.get(link.id);
    if(route!==couple && !route.detour){
      const [a,b]=[byId.get(link.person_a_id).x+56,byId.get(link.person_b_id).x+56].sort((x,y)=>x-y);
      assert.ok(couple.x<a || couple.x>b);
    }
  }
  assert.ok(edges.has('child:parent:grandmother|1:mother'));
  assert.ok(edges.has('child:parent:thirdChild|3:grandchild'));
});

test('Tsumugi parents follow the couple in the close view regardless of input order', () => {
  const fixture = extendedPublicFamilyDemoTree();
  const otherSide = new Set(['spouse-father','spouse-mother']);
  const people = [...fixture.people.filter(person => otherSide.has(person.id)),
    ...fixture.people.filter(person => !otherSide.has(person.id))];
  const full = layoutWholeFamily(people, fixture.relations, {centerId:'self'});
  const generations = new Map(full.nodes.map(node => [node.person.id, node.generation]));
  const tree = createFamilyTreeBranches(people, fixture.relations);
  for (const center of ['self', 'spouse']) {
    const scope = tree.scope(tree.resolve('focus', center, {}));
    const plan = layoutWholeFamily(scope.people, scope.relations, {generations});
    const x = id => plan.nodes.find(node => node.person.id === id).x;
    assert.ok(x('spouse') < x('self'));
    assert.ok(x('spouse-father') < x('mother'));
    assert.ok(x('spouse-mother') < x('spouse-father'));
    assert.ok(x('mother') < x('father'));
    assert.ok(plan.paths.every(path => !path.bridges?.length));
  }
});

test('independent parents align with a couple whose genders are unrecorded', () => {
  const people = ['right-parent','left-parent','a','b'].map(id => ({id}));
  const relations = [
    link('p1','parent_child','left-parent','a'),
    link('p2','parent_child','right-parent','b'),
    link('m1','spouse','a','b'),
  ];
  const plan = layoutWholeFamily(people,relations);
  const x = id => plan.nodes.find(node => node.person.id === id).x;
  assert.ok(x('a') < x('b'));
  assert.ok(x('left-parent') < x('right-parent'));
});

test('remarriage keeps the parent row available to the existing layout', () => {
  const people = ['right-parent','left-parent','a','b','former'].map(id => ({id}));
  const relations = [
    link('p1','parent_child','left-parent','a'),
    link('p2','parent_child','right-parent','b'),
    link('m1','spouse','a','b'),
    {...link('m2','spouse','a','former'), spouse_end_reason:'divorced'},
  ];
  const plan = layoutWholeFamily(people,relations);
  const x = id => plan.nodes.find(node => node.person.id === id).x;
  assert.ok(x('right-parent') < x('left-parent'));
  assert.equal(plan.paths.filter(path => path.kind === 'spouse').length, 2);
});

test('a third adoptive parent keeps the biological couple connected and has a separate double-line path', () => {
  const people = [['father','male'],['mother','female'],['adoptive','male'],['child','male']]
    .map(([id,gender])=>({id,gender}));
  const relations = [link('couple','spouse','father','mother'),link('f','parent_child','father','child'),
    link('m','parent_child','mother','child'),{...link('a','parent_child','adoptive','child'),parentage_kind:'adoptive'}];
  const plan = layoutWholeFamily(people,relations,{centerId:'child'});
  const biological=plan.paths.find(row=>row.id==='trunk:couple:father:mother|0');
  const adoptive=plan.paths.find(row=>row.id==='trunk:parent:adoptive:adoptive|0');
  assert.equal(biological.parentage,'biological');
  assert.equal(adoptive,undefined);
  assert.equal(plan.adoptiveRoutes.length,1);
  assert.equal(plan.adoptiveRoutes[0].parentage,'adoptive');
  const childPaths=plan.paths.filter(row=>row.id.startsWith('child:'));
  assert.equal(childPaths.length,2);
  assert.notEqual(childPaths[0].d.split(' ')[1],childPaths[1].d.split(' ')[1]);
});

test('child branches keep separate lanes where they overlap with a partner shown or folded', () => {
  const people=[
   ['parent','田中 太郎','male',1884],['partner','田中 花子','female',1894],['other','田中 文子','female',1889],
   ['first','田中 光雄','male',1928],['second','田中 正男','male',1930],
   ['third','田中 英一','male',1931],['fourth','田中 次郎','male',1932],['center','田中 健一','male',1954],['firstPartner','田中 光子','female',1928],
  ].map(([id,display_name,gender,birth_year])=>({id,display_name,gender,birth_year}));
  const relation=(a,b,relation_type='parent_child')=>({id:`${a}-${b}`,person_a_id:a,person_b_id:b,relation_type});
  const relations=[
   relation('parent','partner','spouse'),{...relation('parent','other','spouse'),spouse_end_reason:'widowed'},
   ...['first','second'].flatMap(child=>[relation('parent',child),relation('partner',child)]),
   ...['third','fourth'].flatMap(child=>[relation('parent',child),relation('other',child)]),
   relation('firstPartner','first','spouse'), relation('firstPartner','center'), relation('first','center'),
  ];
  const options={centerId:'center',branchOrder:ancestorBranchOrder(people,relations,'center'),layoutMode:'lineage',style:'classic'};
  const whole=layoutWholeFamily(people,relations,{...options,layoutMode:'whole'});
  const generations=new Map(whole.nodes.map(node=>[node.person.id,node.generation]));
  const model=createFamilyTreeBranches(people,relations);
  for(const showOther of [true,false]){
   const visible=new Set(people.map(row=>row.id).filter(id=>showOther||id!=='other'));
   const {people:group,relations:edges}=model.scope(visible);
   for(const spacing of [85,90,100]){
    const plan=layoutWholeFamily(group,edges,{...options,spacing,generations,allRelations:relations});
    const branches=plan.childJunctions.filter(branch=>branch.parentIds.includes('parent'));
    assert.equal(branches.length,2);
    assert.deepEqual(branches.map(branch=>[...branch.childIds]),[['first','second'],['third','fourth']]);
    const spans = branches.map(branch => {
      const kind = branch.parentIds.length===2
        ? 'couple:'+branch.parentIds.join(':') : 'parent:parent:with:other';
      const rail = plan.paths.find(path => path.id===`branch:${kind}|-1`);
      const [,left,,right] = rail.d.match(/^M ([\d.]+) ([\d.]+) H ([\d.]+)$/);
      return [Number(left),Number(right)];
    });
    const overlap = spans[0][0]<spans[1][1]+4 && spans[1][0]<spans[0][1]+4;
    if (overlap) assert.ok(Math.abs(branches[0].y-branches[1].y)>=16);
   }
  }
});

test('dense branch controls keep expanded children on their junctions and limit overlapping hit targets', () => {
  const { people,relations } = extendedPublicFamilyDemoTree();
  const center = 'self', layoutMode = 'lineage';
  const model = createFamilyTreeBranches(people,relations);
  const branchOrder = ancestorBranchOrder(people,relations,center);
  const options = { centerId:center,layoutMode,branchOrder };
  const full = layoutWholeFamily(people,relations,options);
  const generations = new Map(full.nodes.map(node => [node.person.id,node.generation]));
  const initial = model.resolve(layoutMode,center,{});
  const changes = model.controls(layoutMode,center,{},initial).slice(0,7)
    .filter(control => !control.expanded).reduce((state,control) => model.toggle(state,control),{});
  const visible = model.resolve(layoutMode,center,changes);
  const scope = model.scope(visible);
  const plan = layoutWholeFamily(scope.people,scope.relations,{ ...options,generations,allRelations:relations });
  const controls = model.controls(layoutMode,center,changes,visible);
  const marks = familyTreeBranchMarks(plan,controls,center,.76);
  assert.deepEqual(marks,familyTreeBranchMarks(plan,controls,center,.43));
  const junctionMarks = marks.filter(mark => mark.expanded && mark.group.direction==='down' && !mark.stub);
  assert.ok(junctionMarks.length > 0);
  for (const mark of junctionMarks) {
    assert.equal(mark.guide,undefined);
    assert.ok(plan.childJunctions.some(junction => junction.x===mark.x && junction.y>=mark.y && mark.y>=junction.trunkTop
      && junction.parentIds.every(id => mark.group.anchors.includes(id))
      && mark.group.family.children.some(id => junction.childIds.has(id))));
  }
  assert.ok(marks.some(mark => mark.hitClearance * .43 < 44));
  for (const [index,mark] of marks.entries()) {
    assert.ok(mark.hitClearance > 0);
    for (const other of marks.slice(index+1)) {
      assert.ok((mark.hitClearance+other.hitClearance)/2 <= Math.hypot(mark.x-other.x,mark.y-other.y));
    }
  }
});

test('folded child controls in the photo tree use the height of the visible caption', () => {
  const plain = { id:'parent',display_name:'山田 花子' };
  const dated = { ...plain,display_name:'とても長い名前の人物',birth_year:1960,birth_month:2,birth_day:12,is_deceased:false };
  const control = { expanded:false,group:{ direction:'down',anchors:['parent'],family:{ children:['child'] },label:'子ども' } };
  const markFor = person => {
    const plan = layoutWholeFamily([person],[],{ centerId:'parent',layoutMode:'lineage',style:'photo' });
    const [mark] = familyTreeBranchMarks(plan,[control],'parent');
    assert.equal(mark.y-plan.nodes[0].y-plan.nodes[0].photoCaptionHeight,26);
    assert.equal(mark.hitClearance,52);
    assert.equal(mark.stub,true);
    return mark;
  };
  assert.ok(markFor(plain).y < markFor(dated).y);
});

test('a married sibling moves with their partner when the two families nest on the same row', () => {
  const members = ['partner','self','am','af','bm','bf','older','younger','brother','married','old','child','aa','bb','cc']
    .map(id => ({ id,gender:['partner','am','bm','old'].includes(id) ? 'female'
      : ['self','af','bf','married'].includes(id) ? 'male' : undefined }));
  const edges = [
    ['partner','self'],['am','af'],['bm','bf'],['old','married'],
  ].map(([a,b])=>link(a+b,'spouse',a,b));
  for (const [a,b] of [
    ...['partner','older','younger'].flatMap(child=>['am','af'].map(parent=>[parent,child])),
    ...['self','married','brother'].flatMap(child=>['bm','bf'].map(parent=>[parent,child])),
    ['self','child'],['partner','child'],['cc','bf'],['cc','af'],['aa','af'],
  ]) edges.push(link(a+b,'parent_child',a,b));
  const centerId = 'older';
  const plan = layoutWholeFamily(members,edges,{ centerId,layoutMode:'lineage',
    branchOrder:ancestorBranchOrder(members,edges,centerId) });
  const x = id => plan.nodes.find(node=>node.person.id===id).x;
  assert.ok(x('younger') < x('partner'));
  assert.ok(x('partner') < x('self') && x('self') < x('old') && x('old') < x('married'));
  assert.equal(plan.paths.find(path=>path.id==='oldmarried').detour,false);
});

test('the close view moves one side of siblings outside the couple only when crossings decrease', () => {
  const people = ['wm','wf','hm','hf','husband','wife','younger','older','child','half','two','three','four','six']
    .map(id => ({ id,gender:['wife','wm','hm','three'].includes(id) ? 'female' : 'male',
      birth_year:id==='older' ? 1957 : id==='younger' ? 1960 : undefined }));
  const relations = [['wife','husband'],['wm','wf'],['hm','hf']].map(([a,b])=>link(a+':'+b,'spouse',a,b));
  for (const [a,b] of [
    ['wm','wife'],['wf','wife'],['wife','child'],['husband','child'],
    ...['husband','older','younger'].flatMap(child=>['hm','hf'].map(parent=>[parent,child])),
    ['wf','half'],['two','wm'],['three','hf'],['four','hf'],['six','wf'],
  ]) relations.push(link(a+':'+b,'parent_child',a,b));
  const sharedAncestor = link('two:half','parent_child','two','half');
  for (const [style,expectedCrossings] of [['photo',7],['classic',6]]) {
    const planFor = edges => layoutWholeFamily(people,edges,{ centerId:'child',layoutMode:'focus',style,
      branchOrder:ancestorBranchOrder(people,edges,'child') });
    const reordered = planFor([...relations,sharedAncestor]);
    const row = plan => plan.nodes.filter(node => node.generation===-1).map(node=>node.person.id);
    assert.deepEqual(row(reordered),['wife','husband','younger','older','half']);
    assert.equal(reordered.paths.find(path=>path.id==='wife:husband').detour,false);
    assert.ok(reordered.paths.reduce((count,path)=>count+(path.bridges?.length||0),0)<=expectedCrossings);
    assert.deepEqual(row(planFor(relations)),['younger','older','wife','husband','half']);
  }
});

test('move the couple to the sibling boundary to remove a crossing, keeping other siblings in birth order', () => {
  const {people,relations,couples} = treeOrderReview;
  const centerId = 'self';
  const branchOrder = ancestorBranchOrder(people,relations,centerId);
  for (const layoutMode of ['focus','lineage','whole']) for (const style of ['classic','photo']) {
    const plan = layoutWholeFamily(people,relations,{centerId,branchOrder,layoutMode,style});
    const rows = generation => plan.nodes.filter(node => node.generation===generation).map(node => node.person.id);
    for (const [generation,ids] of [
      [0,['spouse','self','sibling2','sibling1']],
      [-1,['mother','father','uncle2','uncle1']],
      [1,['daughter','son']],
    ]) {
      assert.deepEqual(rows(generation).filter(id => ids.includes(id)),ids);
    }
    for (const [husband,wife] of couples) {
      const generation = plan.nodes.find(node => node.person.id===husband).generation;
      const row = rows(generation);
      assert.equal(row[row.indexOf(wife)+1],husband);
      assert.equal(plan.paths.find(path => path.id===husband+'-'+wife).detour,false);
    }
    assert.equal(plan.paths.reduce((sum,path) => sum+(path.bridges?.length ?? 0),0),0,`${layoutMode}/${style}`);
  }
});

test('a central couple keeps the siblings on both sides at a single stride', () => {
  const members = ['a','b','c','d','left','right','s1','s2','s3','s4','child']
    .map(id=>({ id,gender:['left','a','c'].includes(id)?'female':'male' }));
  const edges = [['left','right'],['a','b'],['c','d']].map(([a,b])=>link(a+b,'spouse',a,b));
  for (const [parents,children] of [
    [['a','b'],['left','s1','s2','s3']], [['c','d'],['right','s4']], [['left','right'],['child']],
  ]) for (const parent of parents) for (const child of children)
    edges.push(link(parent+child,'parent_child',parent,child));
  for (const style of ['photo','classic']) {
    const plan=layoutWholeFamily(members,edges,{centerId:'child',layoutMode:'whole',style});
    const xs=plan.nodes.filter(n=>['left','right','s1','s2','s3','s4'].includes(n.person.id))
      .map(n=>n.x).sort((a,b)=>a-b);
    for (let i=1;i<xs.length;i++) assert.equal(xs[i]-xs[i-1],TREE_NODE_WIDTH+plan.metrics.personGap);
  }
});

test('married children with two sets of parents keep independent branches clear of the adoption line', () => {
  const pairs=[['wife','husband'],['a','b'],['c','d'],['e','f'],['g','h']];
  const people=pairs.flatMap(pair=>pair.map((id,i)=>({id,gender:i?'male':'female'})))
    .concat(['child','sib1','sib2','sib3','sib4','sib5'].map(id=>({id})));
  const edges=pairs.map(([a,b])=>link(a+b,'spouse',a,b));
  for (const [index,children] of [['child'],['husband'],['wife'],['husband'],['b','sib1','sib2','sib3','sib4','sib5']].entries())
    for(const parent of pairs[index]) for(const child of children)
      edges.push({...link(parent+child,'parent_child',parent,child),parentage_kind:index===1?'adoptive':'standard'});
  for (const style of ['photo','classic']) {
    const centerId='child';
    const plan=layoutWholeFamily(people,edges,{centerId,style,layoutMode:'whole',
      branchOrder:ancestorBranchOrder(people,edges,centerId)});
    assert.equal(plan.nodes.length,people.length);
    assert.equal(plan.adoptiveRoutes.length,1);
    assert.equal(plan.paths.flatMap(p=>p.bridges||[]).length,0);
    assert.equal(plan.shortBends,0);
  }
});

import { siblingGaps } from '../../src/lib/familyTreeLayout.js';

test('join siblings across an independent couple without breaking spouse or adoptive ties',()=>{
  const family = JSON.stringify([['parent','biological']]);
  const adoption = JSON.stringify([['parent','biological'],['guardian','adoptive']]);
  function block(...keys) {
    const members=keys.map(()=>({}));
    const siblingFamilies=new Map(members.flatMap((m,i)=>keys[i]?[[m,keys[i]]]:[]));
    return {members,siblingFamilies,families:new Set(siblingFamilies.values()),family:keys.length===1?keys[0]:null};
  }
  for(const reverse of [false,true]){
    const a=block(family),b=block(family),pair=block(null,null);
    const married=reverse?block(null,family):block(family,null);
    const order=[a,b,pair,married],expected=[pair,a,b,married];
    if(reverse){order.reverse();expected.reverse();}
    assert.equal(siblingGaps(order),1);
    siblingGaps(order,true);
    assert.equal(siblingGaps(order),0);
    order.forEach((value,i)=>assert.equal(value,expected[i]));
  }
  for(const row of [
    [block(adoption),block(null,null),block(adoption,null)],
    [block(family),block(adoption),block(family,null)],
    [block(family),block(null,null),block(null,family)]
  ]){
    const before=row.slice();
    assert.equal(siblingGaps(row,true),0);
    row.forEach((value,i)=>assert.equal(value,before[i]));
  }
});

import {closeRails,railShift} from '../../src/lib/familyTreeLayout.js';

test('nearby unrelated rails allow an intact couple and children to follow a parent stem',()=>{
  const rail=(parent,child,left,right,x)=>({parentIds:[parent],childIds:new Set([child]),
    left,right,x,originX:x,y:100,kind:'biological'});
  const a=rail('p','a',0,390,0), b=rail('q','b',400,524,400);
  const nodes=['a','b','c','d'].map((id,i)=>({person:{id},x:334+i%2*134,y:i<2?200:400}));
  const plan={metrics:{personGap:22},nodes,partnerPairs:[['b','a']],drawingJunctions:[a,b],
    childJunctions:[a,b,{parentIds:['a','b'],childIds:new Set(['c','d'])}]};
  const [pair]=closeRails(plan);
  const shift=railShift(plan,pair);
  assert.equal(shift.dx,-124);
  assert.deepEqual(shift.ids,new Set(['a','b','c','d']));
  nodes.push({person:{id:'neighbor'},x:180,y:400});
  assert.equal(railShift(plan,pair),undefined);
  nodes.pop();
  b.kind='adoptive';
  assert.equal(railShift(plan,pair),undefined);
  b.childIds.add('a');
  assert.equal(closeRails(plan).length,0);
});

import {refineKinSpacing,separateStemJoints} from '../../src/lib/familyTreeLayout.js';

test('a through stem must not split at a foreign sibling rail',()=>{
  const stem={x:100,left:100,right:100,trunkTop:10,y:70,children:[{entry:100,top:100}]};
  const branch={left:30,right:140,y:70,children:[]};
  separateStemJoints([stem,branch]);
  assert.ok(Math.abs(stem.y-branch.y)>=10);
  assert.equal(stem.x,stem.children[0].entry);
  assert.equal(branch.y,70);
});

test('center parents and reduce excess spouse and sibling spacing without disturbing a straight stem',()=>{
  const nodes=[['a',0,0],['b',2,0],['c',2,1],['d',3,1],['e',6,1],['f',3,2]]
    .map(([id,x,y])=>({person:{id},x:24+x*134,y}));
  const family=(parentIds,kids)=>({parentIds,childIds:new Set(kids)});
  const x=refineKinSpacing({nodes,width:6*134+160,metrics:{personGap:22},
    partnerPairs:[['a','b']],drawingJunctions:[family(['a','b'],['c','d','e']),family(['d'],['f'])]});
  assert.ok(x.get('b')-x.get('a')<2*134);
  assert.ok(x.get('e')-x.get('d')<3*134);
  assert.ok(Math.abs(x.get('c')+x.get('e')-x.get('a')-x.get('b'))<6*134);
  assert.equal(x.get('d'),x.get('f'));
  assert.ok(x.get('d')-x.get('c')>=134-.001);
});

test('a shared ancestor occurs once, under a single continuous adoption for the only adopted child',()=>{
  const people=['self','ma','pa','a','b','c','d','s','t','u','v'].map(id=>({id,display_name:id}));
  const links=[];
  function family(a,b,children,kind='biological'){
    links.push(link(a+b,'spouse',a,b));
    for(const child of children) for(const p of [a,b])
      links.push({...link(p+child,'parent_child',p,child),parentage_kind:kind});
  }
  family('ma','pa',['self'],'adoptive');
  family('a','b',['ma']);
  family('c','d',['pa']);
  family('s','t',['b','c']);
  family('u','v',['s']);
  for(const style of ['photo','formal'])for(const layoutMode of ['lineage','whole']){
    const plan=layoutWholeFamily(people,links,{style,layoutMode,centerId:'self',branchOrder:ancestorBranchOrder(people,links,'self')});
    assert.equal(new Set(plan.nodes.map(n=>n.person.id)).size,people.length);
    assert.equal(plan.nodes.length,people.length);
    assert.equal(plan.adoptiveRoutes.length,1);
    const adoption=plan.adoptiveRoutes[0];
    assert.equal(Number(adoption.d.split(' ')[2]),plan.paths.find(p=>p.id==='mapa').y);
    assert.match(adoption.spouseD,/^M [\d.]+ [\d.]+ V /);
    assert.ok(plan.paths.filter(p=>p.bridges?.length).every(p=>p.d.includes(' H ')));
    for(const n of plan.nodes)for(const m of plan.nodes)
      if(n!==m && n.generation===m.generation)assert.ok(Math.abs(n.x-m.x)>=TREE_NODE_WIDTH);
  }
});

test('adjacent sibling families keep separate stems through a shared pair of grandparents',()=>{
  const people='root p q a b c d e f g h i j k l'.split(' ').map(id=>({id,display_name:id}));
  const links=[];
  function family(a,b,...children){
    links.push(link(a+b,'spouse',a,b));
    for(const id of children)for(const parent of [a,b])links.push(link(parent+id,'parent_child',parent,id));
  }
  family('p','q','root');
  family('a','b','p');
  family('c','d','q');
  family('e','f','b','c');
  family('g','h','a');
  family('i','j','d');
  links.push(link('kg','parent_child','k','g'),link('lh','parent_child','l','h'));
  for(const layoutMode of ['lineage','whole']){
    const plan=layoutWholeFamily(people,links,{layoutMode,style:'photo',centerId:'root',
      branchOrder:ancestorBranchOrder(people,links,'root')});
    const x=new Map(plan.nodes.map(n=>[n.person.id,n.x]));
    assert.equal(x.size,people.length);
    assert.equal(plan.paths.flatMap(p=>p.bridges??[]).length,0);
    for(const n of plan.nodes)for(const m of plan.nodes)
      if(n!==m && n.generation===m.generation)assert.ok(Math.abs(n.x-m.x)>=TREE_NODE_WIDTH);
    assert.equal(x.get('k'),x.get('g'));
    assert.equal(x.get('l'),x.get('h'));
  }
});

test('a shorter branch keeps headroom and neighbouring single-child stems share their child axis',()=>{
  const people='x y z a b d e m f c'.split(' ').map(id=>({id,display_name:id}));
  const links=[];
  function family(a,b,child){
    links.push(link(a+b,'spouse',a,b));
    for(const id of [a,b])links.push(link(id+child,'parent_child',id,child));
  }
  family('m','f','c');
  family('a','b','m');
  family('d','e','f');
  family('x','y','d');
  links.push(link('ze','parent_child','z','e'));
  for(const layoutMode of ['lineage','whole']){
    const plan=layoutWholeFamily(people,links,{style:'photo',layoutMode,centerId:'c',
      branchOrder:ancestorBranchOrder(people,links,'c')});
    const x=id=>plan.nodes.find(n=>n.person.id===id).x;
    assert.ok(x('x')-x('b')>=80);
    assert.ok(Math.abs((x('x')+x('y'))/2-x('d'))<.001);
    assert.ok(Math.abs(x('z')-x('e'))<.001);
    assert.ok(Math.abs((x('m')+x('f'))/2-x('c'))<.001);
    assert.ok(plan.paths.every(p=>!p.bridges?.length));
  }
});
