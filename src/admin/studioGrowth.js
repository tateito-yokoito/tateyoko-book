import {familyHomeGrowth} from '../lib/familyHomeGrowth.js';

// The operator inventory is household-wide. It has dates, not a viewer's read receipts.
export async function readInventory(api,recipient,familyId){
  const report=async id=>{
    const {data,error}=await api.rpc('family_usage_report',{
      input_family:id,input_include_excluded:true,input_grain:'day',input_from:null,input_through:null
    });
    if(error)throw error;
    const matches=data.rows.filter(r=>r.account_id===recipient&&(!id||r.id===id));
    if(matches.length!==1)throw Error('対象の家系図を特定できません。');
    return {...matches[0],history:data.history||[],through:data.through};
  };
  return report(familyId||(await report(null)).id);
}

export function studioGrowth(data,relations,row,stories){
  const people=data.people;
  const graph={people:people.map(p=>({id:p.id,at:"1970-01-01"})),links:relations.filter(r=>r.relation_type==='parent_child')
    .map(r=>({parent:r.person_a_id,child:r.person_b_id,at:"1970-01-01"}))};
  const stats={people:{total:people.length},stories:{total:stories?.length}};
  if(!row)return {status:'loading',stats,news:[]};
  if(row.failed)return {status:'error',stats,news:[],message:'運営の集計を取得できませんでした。'};
  const updates={trees:'家系図の作成',people:'人物の登録',joined:'参加',photo:'写真',video:'動画',
    story_saved:'語りの保存',timeline_saved:'年表の保存',record_saved:'記録の保存',completed:'BOOKの完成'};
  const recent=row.history.filter(e=>updates[e.kind]&&e.day<=row.through&&Date.parse(row.through)-Date.parse(e.day)<30*86400000);
  const increase=kind=>recent.filter(e=>e.kind===kind).reduce((n,e)=>n+Number(e.count),0);
  const news=recent.map(e=>({kind:'inventory',key:e.kind+e.day,at:e.day,label:updates[e.kind]+' '+e.count+'件'}));
  const result=familyHomeGrowth({graph,asOf:new Date().toISOString(),stats,news});
  result.summary.count=recent.reduce((n,e)=>n+Number(e.count),0);
  result.stats.participants={total:row.participants,increase:increase('joined')};
  result.stats.memories={total:Number(row.photos)+Number(row.videos),increase:increase('photo')+increase('video')};
  result.stats.stories={total:stories ? stories.length+(data.locked?1:0)+(data.setup?.rings?.length||0)+Number(row.saved_family_stories||0) : null};
  result.stats.books={total:row.completed?1:null};
  result.summary.note='運営集計・過去30日間の登録と保存。非公開の制作分は更新に含みません。';
  return result;
}
