const parentKinds=['親','実親','養親','継親','里親'];
const partnerKinds=['配偶者','元配偶者','パートナー','元パートナー'];
const person=(id,display_name,birth_year,gender)=>({id,display_name,birth_year,gender});
const self=person('self','紡木 誠',1981,'male');
const mother=person('mother','紡木 文子',1956,'female');
const grandmother=person('grandmother','小川 春',1932,'female');
const father=person('father','紡木 修',1954,'male');
const step=person('step','小川 和夫',1959,'male');
const sister=person('sister','紡木 彩',1985,'female');
function edge(a,b,kind){
  return {id:[a,b,kind].join('-'),person_a_id:a,person_b_id:b,relation_type:partnerKinds.includes(kind)?'spouse':'parent_child',kind};
}
const scenarios={
  start:{title:'本人だけ',people:[self],relations:[]},
  join:{title:'登録済みの母をつなぐ',people:[self,mother,grandmother],relations:[edge('grandmother','mother','親')]},
  blended:{title:'再婚した家族',people:[self,father,mother,step,sister],relations:[
    edge('mother','self','実親'),edge('father','self','実親'),edge('mother','sister','実親'),
    edge('father','mother','元配偶者'),edge('mother','step','配偶者')]}
};
const parentsAndChildren=[edge('father','self','実親'),edge('mother','self','実親'),
  edge('father','sister','実親'),edge('mother','sister','実親')];
Object.assign(scenarios,{
  siblings:{title:'夫婦ときょうだい',people:[father,mother,self,sister],relations:[edge('father','mother','配偶者'),...parentsAndChildren]},
  single:{title:'片親と子ども',people:[mother,self,sister],relations:[edge('mother','self','親'),edge('mother','sister','親')]},
  separate:{title:'婚姻未登録の両親',people:[father,mother,self],relations:parentsAndChildren.slice(0,2)},
  divorced:{title:'元夫婦と子ども',people:[father,mother,self],relations:[edge('father','mother','元配偶者'),...parentsAndChildren.slice(0,2)]},
  half:{title:'片方の親を共有するきょうだい',people:scenarios.blended.people,relations:[...scenarios.blended.relations,edge('step','sister','実親')]},
  multiple:{title:'三つの婚姻関係',people:[...scenarios.blended.people,person('other','森 健',1957,'male')],relations:[...scenarios.blended.relations,edge('other','mother','元配偶者')]},
  generations:{title:'祖父母を含む三世代',people:[grandmother,father,mother,self,sister],relations:[edge('grandmother','mother','親'),edge('father','mother','配偶者'),...parentsAndChildren]},
});
export { scenarios, parentKinds, partnerKinds, person, edge };
