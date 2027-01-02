import test from 'node:test';
import assert from 'node:assert/strict';
import {readHomeRoster,retryFamilyRead} from '../../src/lib/familyHomeReads.js';
import {familyPlaceRelations} from '../../src/lib/familyPlaceData.js';

test('transient timeout retries once, permissions never fall back', async () => {
  let calls=0;
  const timeout={code:'57014'};
  assert.equal(await retryFamilyRead(()=>++calls===1?{error:timeout}:42),42);
  assert.equal(calls,2);
  calls=0;
  await assert.rejects(retryFamilyRead(()=>{calls++;throw timeout}),timeout);
  assert.equal(calls,2);
  await assert.rejects(readHomeRoster({rpc:()=>({error:{code:'42501'}})},'id',()=>assert.fail()),{code:'42501'});
  assert.equal(await readHomeRoster({rpc:()=>({error:{code:'PGRST202'}})},'id',()=>42),42);
});

test('relations stay complete past the API cap and ties have a stable order',async()=>{
  const edges=Array.from({length:1301},(_,id)=>({id}));
  let calls=0;
  const client={from(){
    const orders=[];
    return {select(){return this},eq(){return this},order(key){orders.push(key);return this},
      range(a,b){calls++;assert.deepEqual(orders,['created_at','id']);return {data:edges.slice(a,b+1)}}};
  }};
  assert.deepEqual(await familyPlaceRelations(client,'family'),edges);
  assert.equal(calls,3);
});
