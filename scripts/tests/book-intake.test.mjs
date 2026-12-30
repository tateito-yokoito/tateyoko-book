import test from 'node:test'
import assert from 'node:assert/strict'
import {validateIntake, ageBand, relationOf, consultationDefaults, waitText} from '../../supabase/functions/_shared/bookIntake.js'
import {bookIntakeDefaults} from '../../src/lib/bookIntakeDefaults.js'
const example = {name:'山田',age:'70代',relation:'父',format:'電話',contact:'電話',phone:'０９０ー１２３４ー５６７８'}
test('対面のみエリア必須・非表示項目は決済リクエストから除外',()=>{
  assert.ok(validateIntake({...example,format:'対面',area:' '}).errors.area)
  assert.equal(validateIntake(example).data.phone,'09012345678')
  const {data}=validateIntake({...example,format:'オンライン',area:'京都',contact:'メール',email:'demo@example.invalid',time:'午前中'})
  assert.ok(data && !('area' in data || 'phone' in data || 'time' in data))
  assert.match(waitText(data.contact),/メール/)
})
test('連絡先・選択肢・長さをサーバーでも検証',()=>{
  for (const patch of [{name:' '},{phone:'1234'},{contact:'どちらでも'},{age:'130代'},{notes:'あ'.repeat(501)},{contact:'メール',email:'x@'}])
    assert.equal(validateIntake({...example,...patch}).data,null)
  assert.ok(validateIntake({...example,contact:'どちらでも',email:'test@example.invalid'}).data)
})
test('誕生日不明で年代が確定しない場合は推測しない',()=>{
  const now=new Date('2026-06-01')
  assert.equal(ageBand({birth_year:1956},now),'')
  assert.equal(ageBand({birth_year:1956,birth_month:5},now),'70代')
  assert.equal(ageBand({birth_year:1956,birth_month:7},now),'60代')
})
test('確認済みの関係だけを使用',()=>{
  const edge=(a,b)=>({person_a_id:a,person_b_id:b,relation_type:'parent_child'})
  const person={id:1,gender:'female'}
  assert.equal(relationOf(person,[3],[edge(1,2),edge(2,3)]),'祖母')
  assert.equal(relationOf(person,[3],[{...edge(1,3),parentage_kind:'unconfirmed'}]),'')
})
test('相談内容の自由欄を初期入力に使わない',()=>{
  assert.deepEqual(consultationDefaults({consultation_text:'Q2 年代：60代\nQ10 ご希望の連絡方法：メール\nQ11 その他\nQ8 ご本人との関係：ご本人'}),{age:'60代',contact:'メール'})
})
test('ギフトでは本人の家系図や別のBOOKの対象情報を使わない',async()=>{
  const reads=[]
  const client={auth:{getUser:async()=>({data:{user:{id:'abc',email:'demo@example.invalid'}}})},
    from:t=>{reads.push(t);throw Error('not available')},functions:{invoke:async(n,{body})=>{reads.push(body.projectId);return {data:{defaults:{phone:'0312345678'}}}}}}
  const d=await bookIntakeDefaults(client,{gift:true,projectId:'own'})
  assert.deepEqual(reads,[null,'profiles'])
  assert.equal(d.age+d.relation,'')
  assert.equal(d.email,'demo@example.invalid')
  assert.equal(d.phone,'0312345678')
})
