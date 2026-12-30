import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareStorySharing, soloGroupHint } from '../../src/lib/prepareStorySharing.js';

const groups = [{ id:'a', solo_admin:true }, { id:'b', solo_admin:false }];
test('only a verified solo selection shows the invitation hint', () => {
  assert.match(soloGroupHint(groups,['a']), /あなたのみ/);
  for (const ids of [[],['b'],['a','b'],['c']]) assert.equal(soloGroupHint(groups,ids),'');
});
test('failed setup reads once without rewriting preferences', async () => {
  for (const configured of [false,true]) {
    const calls = [];
    const client = { async rpc(name,args) {
      calls.push(name);
      assert.deepEqual(args,{input_person:'person'});
      if (name==='prepare_story_sharing') {
        if (configured) throw new Error('network');
        return {error:'setup'};
      }
      return { data:{configured,groups,scope:'group',group_ids:['b']} };
    }};
    const {data} = await prepareStorySharing(client,'person');
    assert.deepEqual(calls,['prepare_story_sharing','family_person_ring_area']);
    assert.equal(data.setupFailed,true);
    assert.equal(data.scope,configured?'group':'private');
    assert.deepEqual(data.group_ids,configured?['b']:[]);
  }
});
test('unavailable person never triggers another lookup', async () => {
  const result = await prepareStorySharing({rpc(name) {
    assert.equal(name,'prepare_story_sharing');
    return {data:null};
  }},'other');
  assert.equal(result.data,null);
});
