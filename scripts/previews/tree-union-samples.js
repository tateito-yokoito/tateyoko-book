// Fictional names. Orders are independent for each partner.
export const cases=['事実婚','事実婚の解消','離婚','死別','離婚後の再婚','死別後の再婚'];
export function unionSample(i){
  const people=[],relations=[];
  function person(id,display_name,gender){
    const [family_name,given_name]=display_name.split(' ');
    people.push({id,display_name,gender,family_name,given_name});
  }
  const link=(a,b,type='parent_child',extra={})=>relations.push({id:a+b,relation_type:type,person_a_id:a,person_b_id:b,...extra});
  person('a','青葉 直人','male');
  person('b',i<=2||i===4?'小川 春子':'青葉 春子','female');
  person('c','青葉 航','male');
  link('a','b','spouse',{union_kind:i<2?'partnership':'marriage',
    spouse_end_reason:[null,'separated','divorced','widowed','divorced','widowed'][i],
    union_order_a:i>=4?1:null,union_order_b:null});
  link('a','c');link('b','c');
  if(i>=4){
    person('d','青葉 美紀','female');person('e','青葉 葵','female');
    link('a','d','spouse',{union_kind:'marriage',union_order_a:2,union_order_b:null});
    link('a','e');link('d','e');
  }
  return {people,relations};
}
