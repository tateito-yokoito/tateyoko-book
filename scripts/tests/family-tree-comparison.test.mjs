import { formalTree } from '../../src/lib/treePaper.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { scenarios } from '../previews/tree-comparison/scenarios.js';
import { familyTreeScope, parentageKind } from '../../src/lib/familyTreeModel.js';
import { createFamilyTreeBranches } from '../../src/lib/familyTreeBranches.js';
import { layoutTreeOverview, centerTreeOverview, ancestorBranchOrder, layoutWholeFamily, TREE_NODE_WIDTH, TREE_NODE_HEIGHT } from '../../src/lib/familyTreeLayout.js';

const centerId = 'self';
function fixturePlan(name, mode, improved = true) {
  const { people, relations } = scenarios[name];
  const branchOrder = improved ? ancestorBranchOrder(people,relations,centerId) : undefined;
  const layoutMode = improved ? mode : undefined;
  const layout = layoutWholeFamily(people,relations,{ centerId,branchOrder,layoutMode });
  const generations = new Map(layout.nodes.map(node => [node.person.id,node.generation]));
  const model = createFamilyTreeBranches(people,relations);
  const base = familyTreeScope(mode,centerId,people,relations);
  const visible = model.resolve(mode,centerId,{},base);
  if (visible.size === people.length) return layout;
  const scope = model.scope(visible);
  return layoutWholeFamily(scope.people,scope.relations,{ centerId,generations,branchOrder,layoutMode });
}

for (const [name,{ relations }] of Object.entries(scenarios)) {
  test(`${name}: all three comparison modes preserve recorded relationships and separate people`, () => {
    for (const mode of ['focus','lineage','whole']) {
      const plan = fixturePlan(name,mode);
      assert.deepEqual(plan,fixturePlan(name,mode));
      const ids = new Set(plan.nodes.map(node => node.person.id));
      assert.equal(ids.size,plan.nodes.length);
      for (const [index,node] of plan.nodes.entries()) {
        for (const other of plan.nodes.slice(index+1)) {
          assert.ok(Math.abs(node.x-other.x)>=TREE_NODE_WIDTH || Math.abs(node.y-other.y)>=TREE_NODE_HEIGHT);
          if (other.generation === node.generation) assert.equal(node.y,other.y);
        }
      }
      const visibleRelations = relations.filter(edge => ids.has(edge.person_a_id) && ids.has(edge.person_b_id));
      assert.deepEqual(plan.paths.filter(path => path.kind==='spouse').map(path => path.id).sort(),
        visibleRelations.filter(edge => edge.relation_type==='spouse').map(edge => edge.id).sort());
      for (const { parentIds,childIds,kind } of plan.childJunctions) {
        for (const parent of parentIds) for (const child of childIds) {
          assert.ok(visibleRelations.some(edge => edge.relation_type==='parent_child'
            && edge.person_a_id===parent && edge.person_b_id===child && parentageKind(edge)===kind));
        }
        if (parentIds.length === 2) assert.ok(visibleRelations.some(edge => edge.relation_type==='spouse'
          && parentIds.includes(edge.person_a_id) && parentIds.includes(edge.person_b_id)));
      }
      for (const edge of visibleRelations.filter(edge => edge.relation_type==='parent_child')) {
        assert.ok(plan.childJunctions.some(junction => junction.parentIds.includes(edge.person_a_id)
          && junction.childIds.has(edge.person_b_id) && junction.kind===parentageKind(edge)));
      }
    }
  });
}

test('the four ancestor lines use fewer bridges and the large sample exceeds 200 people', () => {
  const bridges = plan => plan.paths.reduce((sum,path) => sum+(path.bridges?.length || 0),0);
  assert.ok(bridges(fixturePlan('four','lineage')) < bridges(fixturePlan('four','lineage',false)));
  assert.ok(fixturePlan('large','whole').nodes.length > 200);
});

test('siblings follow registered birth order and leave unknown dates in place', () => {
  const people = [{ id:'parent',gender:'female' },{ id:'young',birth_year:2020 },
    { id:'undated' },{ id:'old',birth_year:2010 }];
  const relations = people.slice(1).map(person => ({ id:person.id,relation_type:'parent_child',
    person_a_id:'parent',person_b_id:person.id }));
  const plan = layoutWholeFamily(people,relations,{ centerId:'parent',layoutMode:'focus' });
  assert.deepEqual(plan.nodes.filter(node=>node.generation===1).sort((a,b)=>a.x-b.x).map(node=>node.person.id),
    ['young','undated','old']);
});

test('a long ancestral line stays in its column as neighboring branches end', () => {
  const plan = fixturePlan('four','lineage');
  const x = new Map(plan.nodes.map(({ person,x }) => [person.id,x]));
  const right = ['great-grandfather','late-meiji','late-edo','edo-next','edo'];
  const left = ['great-grandmother','late-meiji-partner','late-edo-partner','edo-next-partner','edo-partner'];
  assert.equal(new Set(right.map(id => x.get(id))).size,1);
  assert.equal(new Set(left.map(id => x.get(id))).size,1);
  const branches = ['mother-mother','mother-father','fathers-mother'].map(id => [id+'-mother',id+'-father']);
  branches.push([...left,...right]);
  for (const [index,branch] of branches.slice(1).entries()) {
    assert.ok(Math.min(...branch.map(id => x.get(id)))
      - Math.max(...branches[index].map(id => x.get(id))) >= TREE_NODE_WIDTH + 56);
  }
  assert.equal(plan.paths.flatMap(path => path.bridges || []).length,0);
});

test('the adoption sample has both kinds of parentage and a linked adoptive grandparent generation', () => {
  const plan = fixturePlan('adoptive','lineage');
  const incoming = plan.childJunctions.filter(branch => branch.childIds.has('self'));
  assert.deepEqual(incoming.map(branch => branch.kind).sort(),['adoptive','biological']);
  assert.ok(plan.childJunctions.some(branch => branch.childIds.has('adoptive-father')
    && branch.parentIds.includes('adoptive-grandfather')));
  assert.equal(plan.paths.flatMap(path => path.bridges || []).length,0);
});

test('the current couple stays adjacent with the former spouse outside when routes allow it', () => {
  const people = [{ id:'current',gender:'female' },{ id:'former',gender:'female' },{ id:'self',gender:'male' }];
  const relations = [
    { id:'active',relation_type:'spouse',person_a_id:'current',person_b_id:'self' },
    { id:'past',relation_type:'spouse',person_a_id:'former',person_b_id:'self',spouse_end_reason:'divorced' },
  ];
  const plan = layoutWholeFamily(people,relations,{ centerId,layoutMode:'whole' });
  const order = plan.nodes.map(node=>node.person.id);
  assert.equal(order.indexOf('self')-order.indexOf('current'),1);
  assert.ok([0,2].includes(order.indexOf('former')));
  assert.equal(plan.paths.find(path=>path.id==='active').detour,false);
});

test('spacing settings and classic geometry compact the chart with valid paths and the same family', () => {
  const { people, relations } = scenarios.four;
  const options = { centerId,layoutMode:'lineage',branchOrder:ancestorBranchOrder(people,relations,centerId) };
  const full = layoutWholeFamily(people,relations,options);
  const ninety = layoutWholeFamily(people,relations,{ ...options,spacing:90 });
  const eightyFive = layoutWholeFamily(people,relations,{ ...options,spacing:85 });
  const classic = layoutWholeFamily(people,relations,{ ...options,style:'classic',spacing:85 });
  assert.ok(full.height>ninety.height && ninety.height>eightyFive.height && eightyFive.height>classic.height);
  assert.equal(classic.metrics.classic,true);
  assert.deepEqual(classic.childJunctions.map(branch=>[branch.parentIds,branch.childIds,branch.kind]),
    full.childJunctions.map(branch=>[branch.parentIds,branch.childIds,branch.kind]));
  for (const path of classic.paths) assert.doesNotMatch(path.d,/NaN|Infinity/);
});

test('classic routing keeps a biological parent line clear of the adoptive line at the child', () => {
  const { people, relations } = scenarios.adoptive;
  const model = createFamilyTreeBranches(people,relations);
  const visible = model.resolve('lineage',centerId,{},familyTreeScope('lineage',centerId,people,relations));
  const scope = model.scope(visible);
  const plan = layoutWholeFamily(scope.people,scope.relations,{
    centerId,layoutMode:'lineage',style:'classic',branchOrder:ancestorBranchOrder(people,relations,centerId),
  });
  const entries = plan.paths.filter(path => path.id.startsWith('child:') && path.id.endsWith(':'+centerId))
    .map(path => ({ kind:path.parentage, x:Number(path.d.split(' ')[1]) }));
  assert.deepEqual(entries.map(entry=>entry.kind).sort(),['adoptive','biological']);
  assert.ok(Math.abs(entries[0].x-entries[1].x)>=20);
  assert.equal(plan.paths.flatMap(path => path.bridges || []).length,0);
});

test('classic defaults to 85 percent and reserves extra room for long names and era dates', () => {
  const person = { id:'parent',display_name:'一条院 桐山蔵人文吉正親之助',birth_year:1912,death_year:1989 };
  const people = [person,{ id:'self',display_name:'紡木 誠' }];
  const relations = [{ id:'parent-child',relation_type:'parent_child',person_a_id:'parent',person_b_id:'self' }];
  const options = { centerId,style:'classic',layoutMode:'focus',era:'japanese' };
  const plan = layoutWholeFamily(people,relations,options);
  assert.deepEqual(plan,layoutWholeFamily(people,relations,{ ...options,spacing:85 }));
  const parent = plan.nodes.find(node=>node.person.id===person.id);
  const child = plan.nodes.find(node=>node.person.id===centerId);
  assert.ok(parent.captionHeight>plan.metrics.height);
  assert.ok(child.y-parent.y>=parent.captionHeight+23);
  assert.ok(plan.childJunctions[0].y>parent.y+parent.stem);
  assert.ok(plan.childJunctions[0].y<child.y);
});

test('only the child legs are doubled when all siblings are adopted', () => {
  const people = [{ id:'mother',gender:'female' },{ id:'father',gender:'male' },{ id:'self' },{ id:'sibling' }];
  const relations = [{ id:'pair',relation_type:'spouse',person_a_id:'mother',person_b_id:'father' },
    ...['mother','father'].flatMap(parent => ['self','sibling'].map(child => ({
      id:parent+child,relation_type:'parent_child',person_a_id:parent,person_b_id:child,parentage_kind:'adoptive',
    })))];
  for (const style of ['photo','classic']) {
    const plan = layoutWholeFamily(people,relations,{ centerId,style,layoutMode:'focus' });
    const spouse = plan.paths.find(path=>path.id==='pair');
    assert.equal(plan.adoptiveRoutes.length,2);
    const trunk=plan.paths.find(p=>p.id.startsWith('trunk:'));
    assert.equal(Number(trunk.spouseD.split(' ')[2]),spouse.y+2.5);
    for (const route of plan.adoptiveRoutes) {
      assert.match(route.id,/^child:/);
      assert.match(route.d,/^M [^ ]+ [^ ]+ V [^ ]+$/);
      assert.equal(Number(route.d.split(' ')[2]),plan.childJunctions[0].y);
    }
  }
});

test('biological and adoptive siblings share one trunk and a single horizontal rail', () => {
  const people = [{ id:'mother',gender:'female' },{ id:'father',gender:'male' },{ id:'self' },{ id:'sibling' }];
  const relations = [{ id:'pair',relation_type:'spouse',person_a_id:'mother',person_b_id:'father' },
    ...['mother','father'].flatMap(parent => ['self','sibling'].map(child => ({
      id:parent+child,relation_type:'parent_child',person_a_id:parent,person_b_id:child,
      parentage_kind:child==='self' ? 'adoptive' : 'biological',
    })))];
  for (const style of ['photo','classic']) {
    const plan = layoutWholeFamily(people,relations,{ centerId,style,layoutMode:'focus' });
    const spouse = plan.paths.find(path=>path.id==='pair');
    const biological = plan.paths.find(path=>path.id.startsWith('trunk:') && path.parentage==='biological');
    const adoptive = plan.adoptiveRoutes[0];
    assert.equal(plan.paths.filter(p=>p.id.startsWith('trunk:')).length,1);
    assert.equal(plan.paths.filter(p=>p.id.startsWith('branch:')).length,1);
    assert.equal(plan.adoptiveRoutes.length,1);
    assert.equal(Number(biological.spouseD.split(' ')[2]),spouse.y+2.5);
    assert.equal(Number(adoptive.d.split(' ')[2]),plan.drawingJunctions[0].y);
    assert.match(adoptive.id,/:self$/);
    const paper=formalTree(plan,centerId);
    const [leg]=paper.lines.filter(l=>l.kind==='adoptive');
    assert.equal(paper.lines.filter(l=>l.kind==='adoptive').length,1);
    assert.ok(paper.lines.some(l=>l.y===leg.y1 && l.x1<leg.x && l.x2>leg.x));
  }
});

test('biological and adoptive lines have separate entry points when an adoptive spouse is visible or folded', () => {
  const people = [
    { id:'self' }, { id:'mother',gender:'female' }, { id:'father',gender:'male' },
    { id:'adoptive-father',gender:'male' }, { id:'adoptive-mother',gender:'female' },
  ];
  const relations = [
    { id:'parents',relation_type:'spouse',person_a_id:'mother',person_b_id:'father' },
    { id:'adoptive-parents',relation_type:'spouse',person_a_id:'adoptive-mother',person_b_id:'adoptive-father' },
    ...people.slice(1).map(person => ({
      id:person.id,relation_type:'parent_child',person_a_id:person.id,person_b_id:'self',
      parentage_kind:person.id.startsWith('adoptive-') ? 'adoptive' : 'biological',
    })),
  ];
  const branchOrder = ancestorBranchOrder(people,relations,centerId);
  for (const style of ['photo','classic']) {
    const full = layoutWholeFamily(people,relations,{ centerId,branchOrder,style,layoutMode:'whole' });
    const generations = new Map(full.nodes.map(node => [node.person.id,node.generation]));
    assert.deepEqual(full.childJunctions.find(branch => branch.kind==='adoptive').parentIds,
      ['adoptive-father','adoptive-mother']);
    const visible = people.filter(person => person.id!=='adoptive-mother');
    const shown = relations.filter(edge => edge.person_a_id!=='adoptive-mother' && edge.person_b_id!=='adoptive-mother');
    const folded = layoutWholeFamily(visible,shown,{ centerId,branchOrder,generations,style,layoutMode:'whole',allRelations:relations });
    assert.deepEqual(folded.childJunctions.find(branch => branch.kind==='adoptive').parentIds,['adoptive-father']);
    for (const plan of [full,folded]) {
      const byKind = new Map(plan.paths.filter(path => path.id.startsWith('child:') && path.id.endsWith(':self'))
        .map(path => [path.parentage,Number(path.d.split(' ')[1])]));
      assert.ok(Math.abs(byKind.get('biological')-byKind.get('adoptive'))>=22);
      assert.equal(plan.adoptiveRoutes.length,1);
    }
  }
});

test('recentering an overview preserves adoption routing and reanchors generations', () => {
  const { people, relations } = scenarios.adoptive;
  for (const style of ['photo', 'classic']) {
    const overview = layoutTreeOverview(people, relations, { selfId: centerId, style });
    const positions = plan => plan.nodes.map(n => [n.person.id, n.x, n.y]);
    const original = positions(overview);
    for (const { id } of people) {
      const plan = centerTreeOverview(overview, id);
      assert.equal(plan.nodes.find(n => n.person.id === id).generation, 0);
      assert.deepEqual(positions(plan), original);
      assert.deepEqual(plan.paths, overview.paths);
    }
  }
});

test('outer ancestors follow their only child even across a wide row',()=>{
  const people=['a','b','c','d','e','f','g','h','i','j','k','l'].map(id=>({id}));
  const relations=[['a','d'],['b','j'],['c','k']].map(([a,b])=>({id:a+b,relation_type:'parent_child',person_a_id:a,person_b_id:b}));
  for(const style of ['photo','classic']){
    const plan=layoutTreeOverview(people,relations,{selfId:'d',style});
    const x=id=>plan.nodes.find(n=>n.person.id===id).x;
    for(const link of relations) assert.equal(x(link.person_a_id),x(link.person_b_id));
  }
});

test('closing a wide gap preserves the three single-child stems above the join', () => {
  const people='f9 f31 5 24 6 f17 f3 39 10 16 f48 f13 f0 4 f2 19 7 20 12 15 22 40 18 1'
    .split(' ').map(key=>({id:key.replace('f',''),display_name:key,gender:key.startsWith('f')?'female':'male'}));
  const relations=[];
  const add=(a,b,type='parent_child',kind='biological')=>relations.push({
    id:String(relations.length),relation_type:type,person_a_id:String(a),person_b_id:String(b),parentage_kind:kind
  });
  const couple=(a,b,c)=>{
    add(a,b,'spouse');
    add(a,c);
    add(b,c);
  };
  add(0,1); add(1,2); couple(2,3,7);
  add(4,10); couple(5,6,12); add(7,13); couple(9,10,16); add(12,18);
  add(13,19); couple(15,17,20); add(16,22,'parent_child','adoptive'); add(18,22);
  couple(19,20,24); add(22,31); add(24,39); add(31,40); couple(39,40,48);
  for(const style of ['photo','classic']) {
    const plan=layoutTreeOverview(people,relations,{selfId:'48',style});
    const paper=formalTree(plan,'48');
    for (const x of [id=>plan.nodes.find(n=>n.person.id===String(id)).x,
                     id=>paper.nodes.find(n=>n.id===String(id)).x]) {
      assert.equal(x(0),x(1));
      assert.equal(x(1),x(2));
      assert.ok(Math.abs((x(2)+x(3))/2-x(7))<.001);
      assert.equal(x(4),x(10));
      assert.ok(Math.abs((x(5)+x(6))/2-x(12))<.001);
    }
  }
});
