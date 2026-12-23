import test from 'node:test';
import assert from 'node:assert/strict';
import {readPreferences,updatePreferences,styleDefaults} from '../../src/lib/treeDisplay.js';
import {personTreeLifeCaption} from '../../src/lib/personAge.js';

test('separate screen and print defaults and round-trip per-style choices',()=>{
  let state=readPreferences(null);
  const print=readPreferences(null,'formal');
  assert.equal(state.style,'photo');
  assert.equal(print.style,'formal');
  assert.deepEqual(state.profiles.photo,{birth:'off',death:'off',nameMode:'full',showAge:true,showMaiden:false,era:'gregorian'});
  assert.deepEqual(state.profiles.formal,{birth:'off',death:'off',nameMode:'auto',showAge:false,showMaiden:true,era:'japanese'});
  assert.equal(state.profiles.classic.birth,'year');
  for(const [k,v] of [['birth','date'],['style','formal'],['showAge',true],['style','classic'],['death','off']])
    state=updatePreferences(state,k,v);
  const loaded=readPreferences(JSON.parse(JSON.stringify(state)));
  assert.deepEqual(state,loaded);
  assert.equal(loaded.profiles.photo.birth,'date');
  assert.equal(loaded.profiles.formal.showAge,true);
  assert.equal(print.profiles.formal.showAge,false);
  assert.deepEqual(updatePreferences(loaded,'reset').profiles.classic,styleDefaults('classic'));
  assert.equal(updatePreferences(loaded,'reset').profiles.photo.birth,'date');
});
test('flat legacy settings migrate only to the selected style',()=>{
  const s=readPreferences({style:'classic',nameMode:'given',era:'japanese',birth:'invalid'});
  assert.equal(s.profiles.classic.nameMode,'given');
  assert.equal(s.profiles.classic.birth,'year');
  assert.deepEqual(s.profiles.photo,styleDefaults('photo'));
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
