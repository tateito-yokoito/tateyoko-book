const people = [
  ['self','夫','male',1985],['spouse','妻','female',1980],
  ['son','長男','male',2016],['daughter','長女','female',2020],
  ['father','夫の父','male',1955],['mother','夫の母','female',1956],
  ['uncle1','父の弟（上）','male',1958],['uncle2','父の弟（下）','male',1961],
  ['sibling1','夫の兄','male',1978],['sibling2','夫の姉','female',1982],
  ['paternalGrandfather','父方の祖父','male',1930],['paternalGrandmother','父方の祖母','female',1932],
  ['maternalGrandfather','母方の祖父','male',1931],['maternalGrandmother','母方の祖母','female',1933],
  ['spouseFather','妻の父','male',1948],['spouseMother','妻の母','female',1949],
  ['spouseSibling1','妻のきょうだい①','female'],['spouseSibling2','妻のきょうだい②','female'],
].map(([id,display_name,gender,birth_year]) => ({id,display_name,gender,birth_year}));

const couples = [
  ['self','spouse'],['father','mother'],['paternalGrandfather','paternalGrandmother'],
  ['maternalGrandfather','maternalGrandmother'],['spouseFather','spouseMother'],
];
const families = [
  [['paternalGrandfather','paternalGrandmother'],['father','uncle1','uncle2']],
  [['maternalGrandfather','maternalGrandmother'],['mother']],
  [['spouseFather','spouseMother'],['spouse','spouseSibling1','spouseSibling2']],
  [['father','mother'],['self','sibling1','sibling2']],
  [['self','spouse'],['son','daughter']],
];

const relation = (relation_type,a,b) => ({id:`${a}-${b}`,relation_type,person_a_id:a,person_b_id:b});
export const treeOrderReview = {
  people,
  relations: [
    ...couples.map(([a,b]) => relation('spouse',a,b)),
    ...families.flatMap(([parents,children]) => parents.flatMap(parent =>
      children.map(child => relation('parent_child',parent,child)))),
  ],
  couples,
};
