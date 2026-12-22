import { extendedPublicFamilyDemoTree } from '../../../src/lib/familyTreeDemoData.js';

const portraits = {
  self:'makoto', spouse:'yumi', father:'kenichi', daughter:'aoi',
  'fathers-father':'giichi', 'fathers-mother':'shizue',
  'great-grandfather':'konosuke', 'great-grandmother':'toki',
};

function demo() {
  const { people, relations } = extendedPublicFamilyDemoTree();
  for (const person of people) {
    if (person.id === 'self') person.is_deceased = false;
    if (person.id === 'great-grandfather') {
      Object.assign(person,{ birth_month:2,birth_day:4,death_month:9,death_day:12 });
    }
    if (portraits[person.id]) person.portrait_url = `/site/tsumugi-demo-${portraits[person.id]}.jpg`;
  }
  return { people, relations };
}

function person(tree, id, family, name, gender, year) {
  tree.people.push({ id, family_id:'demo-family', family_name:family, given_name:name,
    display_name:family+' '+name, gender, birth_year:year });
}

function edge(tree, type, a, b, fields) {
  tree.relations.push({ id:`preview-${tree.relations.length+1}`, family_id:'demo-family',
    relation_type:type, person_a_id:a, person_b_id:b, ...fields });
}

function parents(tree, child, pair, fields) {
  for (const parent of pair) edge(tree,'parent_child',parent,child,fields);
}

const grandparents = [
  ['mother-mother','倉本'], ['mother-father','朝倉'],
  ['fathers-mother','北沢'], ['fathers-father','紡木'],
];

function fourBranches() {
  const tree = demo();
  for (const [id, family] of grandparents.slice(0,-1)) {
    person(tree,id+'-mother',family,'はる','female',1905);
    person(tree,id+'-father',family,'誠一','male',1900);
    const pair = [id+'-mother',id+'-father'];
    edge(tree,'spouse',...pair);
    parents(tree,id,pair);
  }
  return tree;
}

function largeTree() {
  const tree = fourBranches();
  const given = ['春江','文子','亮一','健太','明子','雄次','治夫','和江','秀一','義子','澄子','悟','光','歩','柊'];
  for (const [line, [grandparent, family]] of grandparents.entries()) {
    const initial = tree.relations.filter(link => link.relation_type==='parent_child' && link.person_b_id===grandparent);
    let frontier = initial.map(link => tree.people.find(person => person.id===link.person_a_id));
    for (let step=0;step<5;step++) {
      const next = [];
      for (const [index, child] of frontier.entries()) {
        const recorded = tree.relations.filter(link => link.relation_type==='parent_child' && link.person_b_id===child.id);
        if (recorded.length) {
          next.push(...recorded.map(link => tree.people.find(person => person.id===link.person_a_id)));
          continue;
        }
        const id = `ancestor-${line}-${step}-${index}`;
        const pair = [id+'a',id+'b'];
        person(tree,pair[0],family,given[(index+3*step+line)%given.length],'female',child.birth_year-24);
        person(tree,pair[1],family,given[(2*index+step+line+2)%given.length],'male',child.birth_year-29);
        edge(tree,'spouse',...pair);
        parents(tree,child.id,pair);
        const others = tree.people.slice(-2);
        next.push(...((step === 0 || (index+line)%4 === 0) ? others : others.slice(0,1)));
      }
      frontier = next;
    }
  }
  return tree;
}

function blended() {
  const tree = demo();
  person(tree,'former','浅野','沙織','female',1980);
  person(tree,'half-sibling','紡木','海','male',2009);
  person(tree,'late-partner','佐伯','春人','male',1978);
  person(tree,'maternal-half','佐伯','楓','female',2011);
  edge(tree,'spouse','former','self',{ spouse_end_reason:'divorced' });
  edge(tree,'spouse','spouse','late-partner',{ spouse_end_reason:'widowed' });
  tree.people.find(person => person.id==='late-partner').death_year = 2014;
  parents(tree,'half-sibling',['former','self']);
  parents(tree,'maternal-half',['spouse','late-partner']);
  return tree;
}

function adoptive() {
  const tree = fourBranches();
  person(tree,'adoptive-mother','桐山','春代','female',1957);
  person(tree,'adoptive-father','桐山','義雄','male',1954);
  edge(tree,'spouse','adoptive-mother','adoptive-father');
  parents(tree,'self',['adoptive-mother','adoptive-father'],{ parentage_kind:'adoptive' });
  person(tree,'adoptive-grandmother','桐山','千代','female',1929);
  person(tree,'adoptive-grandfather','桐山','源左衛門','male',1925);
  edge(tree,'spouse','adoptive-grandmother','adoptive-grandfather');
  parents(tree,'adoptive-father',['adoptive-grandmother','adoptive-grandfather']);
  person(tree,'single-adoptive-parent','桐山','義継','male',1925);
  parents(tree,'adoptive-father',['single-adoptive-parent'],{ parentage_kind:'adoptive' });
  return tree;
}

function oneParent() {
  const tree = demo();
  tree.relations = tree.relations.filter(link => !(link.person_a_id==='father' && link.person_b_id==='self'));
  return tree;
}

export const scenarios = {
  close:{ label:'身近な家族', ...demo() },
  four:{ label:'祖父母からたどる4系統', ...fourBranches() },
  large:{ label:'多世代の家系図', ...largeTree() },
  blended:{ label:'再婚・異父母きょうだい', ...blended() },
  adoptive:{ label:'養子縁組（実親・養親）', ...adoptive() },
  oneParent:{ label:'判明している親が一人', ...oneParent() },
};
