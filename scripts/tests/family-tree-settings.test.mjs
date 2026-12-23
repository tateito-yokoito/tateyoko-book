import test from 'node:test';
import assert from 'node:assert/strict';
import {readPreferences,updatePreferences,styleDefaults,treeStyles} from '../../src/lib/treeDisplay.js';
import {personTreeLifeCaption} from '../../src/lib/personAge.js';

test('separate screen and print defaults and round-trip per-style choices',()=>{
  let state=readPreferences(null);
  const print=readPreferences(null,'formal');
  assert.equal(state.style,'photo');
  assert.equal(print.style,'formal');
  assert.deepEqual(state.profiles.photo,{showUnion:false,birth:'date',death:'date',nameMode:'full',showAge:true,showMaiden:false,era:'gregorian'});
  assert.deepEqual(state.profiles.formal,{showUnion:false,birth:'year',death:'year',nameMode:'auto',showAge:false,showMaiden:true,era:'japanese'});
  assert.equal(state.profiles.classic.birth,'year');
  for(const [k,v] of [['birth','date'],['style','formal'],['showAge',true],['death','year']])
    state=updatePreferences(state,k,v);
  const loaded=readPreferences(JSON.parse(JSON.stringify(state)));
  assert.deepEqual(state,loaded);
  assert.equal(loaded.profiles.photo.birth,'date');
  assert.equal(loaded.profiles.formal.showAge,true);
  assert.equal(print.profiles.formal.showAge,false);
  assert.deepEqual(updatePreferences(loaded,'reset').profiles.formal,styleDefaults('formal'));
  assert.equal(updatePreferences(loaded,'reset').profiles.photo.birth,'date');
});
test('flat legacy settings migrate only to the selected style',()=>{
  const s=readPreferences({style:'classic',nameMode:'given',era:'japanese',birth:'invalid'});
  assert.equal(s.style,'photo');
  assert.equal(s.profiles.classic.nameMode,'given');
  assert.equal(s.profiles.classic.birth,'year');
  assert.deepEqual(s.profiles.photo,styleDefaults('photo'));
});
test('retired classic falls back by context without overwriting other profiles',()=>{
  assert.deepEqual(Object.keys(treeStyles),['photo','formal']);
  const legacy={style:'classic',profiles:{classic:{birth:'year'},photo:{showAge:false},formal:{paperSize:'A2'}}};
  for(const initial of ['photo','formal']){
    const restored=readPreferences(legacy,initial);
    assert.equal(restored.style,initial);
    assert.equal(restored.profiles.photo.showAge,false);
    assert.equal(restored.profiles.formal.paperSize,'A2');
    assert.equal(restored.profiles.classic.birth,'year');
    assert.equal(updatePreferences(restored,'style','classic'),restored);
    const other=initial==='photo'?'formal':'photo';
    assert.equal(readPreferences({...legacy,style:other},initial).style,other);
  }
});
test('dates and age are independent, partial dates never imply exact birthdays',()=>{
  const p={birth_year:1950,birth_month:6,birth_day:5,death_year:2020,death_month:5,death_day:4,is_deceased:true};
  const info=overrides=>personTreeLifeCaption({...p,...overrides},styleDefaults('classic'));
  assert.deepEqual(info(),{birth:'1950年',death:'2020年',age:'享年69歳'});
  assert.equal(info({birth_month:null,birth_day:null}).age,'');
  assert.equal(info({death_year:null,death_month:null,death_day:null}).age,'');
  assert.deepEqual(personTreeLifeCaption(p,{birth:'off',death:'date',showAge:false}),{birth:'',death:'2020.5.4',age:''});
  assert.equal(personTreeLifeCaption(p,{birth:'date',era:'japanese'}).birth,'昭和25年6月5日');
});

test('vertical life columns use positional western years, counted era years and half spaces',async()=>{
  const {verticalLifeText,formalTree,columnAdvance}=await import('../../src/lib/treePaper.js');
  assert.equal(verticalLifeText('1980.11.10'),'一九八〇年十一月十日');
  assert.equal(verticalLifeText('昭和55年11月10日'),'昭和五十五年十一月十日');
  assert.equal(verticalLifeText('平成元年1月8日'),'平成元年一月八日');
  assert.equal(verticalLifeText('令和元年・平成31年'),'令和元年・平成三十一年');
  assert.equal(verticalLifeText('享年101歳'),'享年百一歳');
  assert.equal(verticalLifeText('天保7年閏2月（旧暦）'),'天保七年閏二月（旧暦）');
  const person={id:'a',display_name:'春',birth_year:1950,death_year:2020};
  const plan={metrics:{personGap:22},width:180,nodes:[{person,x:20,y:20}],childJunctions:[],paths:[],partnerPairs:[]};
  const tree=formalTree(plan,'a','auto',false,{era:'japanese',birth:'date',death:'year'});
  assert.deepEqual(tree.nodes[0].info.map(a=>a.join('')),['生 昭和二十五年','没 令和二年']);
  assert.equal(columnAdvance(' ',true),.5);
});
