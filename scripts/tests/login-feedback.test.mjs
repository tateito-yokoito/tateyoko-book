import test from 'node:test';
import assert from 'node:assert/strict';
import { emailFeedback, secondsLeft, watchFamilyLogin } from '../../src/lib/loginFeedback.js';

test('OTP uses the provider deadline and no invented wait on generic throttling',()=>{
  for(const seconds of [45,28,1]){
    assert.deepEqual(emailFeedback({status:429,message:'For security purposes, you can only request this after '+seconds+' seconds.'}),{kind:'limited',seconds});
  }
  assert.equal(emailFeedback({status:429,message:'email rate limit exceeded'}).seconds,0);
  assert.equal(emailFeedback(null).seconds,60);
  assert.equal(secondsLeft(45000,16999),29);
  assert.equal(secondsLeft(45000,17000),28);
  assert.equal(secondsLeft(45000,90000),0);
});
test('delivery unknown and genuine errors never announce successful email',()=>{
  for(const status of [0,408,502,503,504]) assert.deepEqual(emailFeedback({status}),{kind:'uncertain',seconds:0});
  assert.equal(emailFeedback({status:400,message:'not found'}),null);
});
function observe(results) {
  const seen=[];
  let emit, calls=0;
  const stop=watchFamilyLogin({
    async getSession(){calls++;return results.shift()},
    onAuthStateChange(cb){emit=cb;return {data:{subscription:{unsubscribe(){}}}}}
  },user=>seen.push(user?.id||null),()=>seen.push('offline'));
  return {seen,emit,stop,calls:()=>calls};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const ok={data:{session:{user:{id:'a'}}}};
const offline={error:{status:503}};
test('ordinary visits do not wait or send a new OTP',async()=>{
  for(const [result,expected] of [[ok,'a'],[{data:{session:null}},null],[{error:{status:401}},null]]){
    const o=observe([result]);await tick();assert.deepEqual(o.seen,[expected]);assert.equal(o.calls(),1);o.stop();
  }
});
test('retry only a failed session read, respect logout and unmount',async()=>{
  const a=observe([offline,ok]),b=observe([offline,ok]),c=observe([offline,offline]),d=observe([offline,ok]);
  a.emit('INITIAL_SESSION',null);await tick();b.emit('SIGNED_OUT',null);d.stop();
  await new Promise(resolve=>setTimeout(resolve,700));
  assert.deepEqual(a.seen,['a']);assert.deepEqual(b.seen,[null]);assert.deepEqual(c.seen,['offline']);assert.deepEqual(d.seen,[]);
  assert.equal(b.calls(),1);assert.equal(d.calls(),1);
  for(const o of [a,b,c])o.stop();
});
test('a late read does not replace a newer sign-in',async()=>{
  const o=observe([ok]);o.emit('SIGNED_IN',{user:{id:'b'}});await tick();assert.deepEqual(o.seen,['b']);o.stop();
});
