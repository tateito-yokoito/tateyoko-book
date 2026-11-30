import { publicFamilyDemoTree } from './familyPlacePublicDemo.js';

export function extendedPublicFamilyDemoTree() {
  const { people, relations } = publicFamilyDemoTree();
  const familyId = people[0].family_id;
  const members = [
    ['sister','紡木','美穂','female',1986],
    ['sister-partner','藤崎','航','male',1984],
    ['niece','藤崎','凛','female',2014],
    ['daughter','紡木','葵','female',2019],
    ['fathers-father','紡木','義一','male',1929,2007],
    ['fathers-mother','紡木','静江','female',1934,2018],
    ['fathers-sister','紡木','直子','female',1963],
    ['aunts-partner','黒沢','正志','male',1962],
    ['first-cousin','黒沢','拓海','male',1992],
    ['great-grandfather','紡木','幸之助','male',1898,1974],
    ['great-grandmother','紡木','トキ','female',1905,1981],
    ['grandfathers-brother','紡木','直吉','male',1931,2014],
    ['grandfathers-sister-in-law','紡木','久代','female',1935,2009],
    ['fathers-cousin','紡木','修平','male',1960],
    ['cousins-partner','紡木','遥子','female',1966],
    ['cousins-child','紡木','千尋','female',1993],
    ['cousins-grandchild','紡木','灯','female',2021],
    ['late-meiji','紡木','清之助','male',1870,1942],
    ['late-meiji-partner','紡木','ふさ','female',1878,1949],
    ['late-edo','紡木','重蔵','male',1841,1914],
    ['late-edo-partner','紡木','きぬ','female',1848,1917],
    ['edo-next','紡木','吉兵衛','male',1815,1881],
    ['edo-next-partner','紡木','なみ','female',1819,1886],
    ['edo','紡木','源右衛門','male',1789,1858],
    ['edo-partner','紡木','お春','female',1794,1861],
    ['mother-father','朝倉','茂','male',1931,2014],
    ['mother-mother','朝倉','文','female',1937,2021],
    ['mother-brother','朝倉','勇','male',1964],
    ['spouse-father','水野','英夫','male',1955],
    ['spouse-mother','水野','澄江','female',1959],
    ['spouse-sibling','水野','優斗','male',1988],
    ['spouse-grandfather','水野','孝一','male',1927,2001],
    ['spouse-grandmother','水野','和江','female',1931,2012],
    ['spouse-uncle','水野','直樹','male',1957],
    ['spouse-cousin','水野','夏帆','female',1989],
  ];
  people.push(...members.map(([id,family_name,given_name,gender,birth_year,death_year]) => ({
    id, family_id:familyId, family_name, given_name, display_name:`${family_name} ${given_name}`,
    gender, birth_year, death_year:death_year || null,
    notes:id === 'edo' ? '江戸時代後期に生まれた、紡木家のご先祖です。' : null,
  })));

  const add = (relation_type,person_a_id,person_b_id) => relations.push({
    id:`demo-${relations.length + 1}`, family_id:familyId, relation_type, person_a_id, person_b_id,
  });
  const family = (first,second,children) => {
    add('spouse',first,second);
    for (const child of children) {
      add('parent_child',first,child);
      add('parent_child',second,child);
    }
  };
  add('parent_child','father','sister');
  add('parent_child','mother','sister');
  add('parent_child','self','daughter');
  add('parent_child','spouse','daughter');
  family('sister','sister-partner',['niece']);
  family('fathers-father','fathers-mother',['father','fathers-sister']);
  family('fathers-sister','aunts-partner',['first-cousin']);
  family('great-grandfather','great-grandmother',['fathers-father','grandfathers-brother']);
  family('grandfathers-brother','grandfathers-sister-in-law',['fathers-cousin']);
  family('fathers-cousin','cousins-partner',['cousins-child']);
  add('parent_child','cousins-child','cousins-grandchild');
  family('late-meiji','late-meiji-partner',['great-grandfather']);
  family('late-edo','late-edo-partner',['late-meiji']);
  family('edo-next','edo-next-partner',['late-edo']);
  family('edo','edo-partner',['edo-next']);
  family('mother-father','mother-mother',['mother','mother-brother']);
  family('spouse-father','spouse-mother',['spouse','spouse-sibling']);
  family('spouse-grandfather','spouse-grandmother',['spouse-father','spouse-uncle']);
  add('parent_child','spouse-uncle','spouse-cousin');

  return { people, relations };
}
