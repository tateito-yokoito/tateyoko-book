import React,{useState,useEffect} from 'react'
import {choices,validateIntake,waitText} from '../supabase/functions/_shared/bookIntake.js'
import {bookIntakeDefaults} from './lib/bookIntakeDefaults.js'
import './book-intake.css'

export default function BookIntake({client,projectId,personId,own=false,gift=false,consultationId,purchaserName,subjectName,onChange,busy,preview=false}){
  const [defaults,setDefaults]=useState({})
  const [edit,setEdit]=useState({})
  const [touched,touch]=useState({})
  const [fields,set]=useState({})
  useEffect(()=>{
    let active=true
    if(!preview) bookIntakeDefaults(client,{projectId,personId,own,gift,consultationId}).then(v=>{
      if(active)setDefaults(v)
    })
    return ()=>{active=false}
  },[client,projectId,personId,own,gift,consultationId,preview])
  const v={format:'相談して決めたい',time:'いつでも',...defaults,
    name:defaults.name||purchaserName||'',...fields}
  if(fields.relation && fields.relation!==defaults.relation){
    v.age=fields.age||''
    v.area=fields.area||''
  }
  const {data,errors}=validateIntake(v)
  const serialized=JSON.stringify(data)
  useEffect(()=>{onChange(JSON.parse(serialized))},[serialized,onChange])
  const change=(k,value)=>set(old=>{
    if(k!=='relation' || !v.relation || v.relation===value) return {...old,[k]:value}
    const {age,area,...kept}=old
    return {...kept,relation:value}
  })
  const item=(k,title,type='select',hint='')=>{
    const id='book-intake-'+k
    const error=touched[k] && errors[k]
    const props={id,value:v[k]||'',required:k!=='time',onChange:e=>change(k,e.target.value),
      onBlur:()=>touch(old=>({...old,[k]:true})),'aria-invalid':Boolean(error)}
    const simple=v[k] && (defaults[k] || (k==='name' && purchaserName)) && !Object.hasOwn(fields,k) && !edit[k] && !errors[k] && !['format','time'].includes(k)
    return <div className="bi-item">
      {simple?<div className="bi-summary"><div><small>{title}</small><strong>{v[k]}</strong></div>
        <button type="button" aria-label={title+'を変更'} onClick={()=>setEdit(old=>({...old,[k]:true}))}>変更</button></div>
      :<><label htmlFor={id}>{title}</label>
        {type==='select'?<select {...props}><option value="" disabled>選択してください</option>
          {choices[k].map(x=><option key={x}>{x}</option>)}</select>:
          <input {...props} type={type} maxLength={type==='email'?254:100} placeholder={hint}
            autoComplete={type==='text'?'off':type}/>}
        {error&&<small role="alert">{error}</small>}</>}
    </div>
  }
  return <fieldset className="book-intake" disabled={busy}>
    <legend>おまかせプランについて</legend>
    <small>登録内容を確認し、必要なところだけご入力ください。</small>
    {item('relation','どなたの人生史ですか？'+(subjectName||defaults.subjectName?'　'+(subjectName||defaults.subjectName):''))}
    {item('age','その方の年代')}
    {item('format','インタビュー方法のご希望')}
    {v.format==='対面'&&item('area','対面をご希望のエリア','text','例　東京都世田谷区')}
    <h3>スタッフからのご連絡</h3>
    <small>お支払い後、ご指定の方法で購入者に日程のご連絡をします。</small>
    {item('name','購入者のお名前','text')}
    {item('contact','最初のご連絡方法')}
    {v.contact==='どちらでも'&&<small>電話とメールの両方をご確認ください。</small>}
    {v.contact && v.contact!=='メール'&&item('phone','電話番号','tel','例　090-1234-5678')}
    {v.contact && v.contact!=='電話'&&item('email','メールアドレス','email','例　taro@example.com')}
    {v.contact && v.contact!=='メール'&&item('time','ご連絡のつきやすい時間帯（任意）')}
    <div className="bi-item"><label htmlFor="bi-notes">その他（任意）</label>
      <textarea id="bi-notes" rows={3} maxLength={500} value={v.notes||''} onChange={e=>change('notes',e.target.value)}
        placeholder="ご質問や気になっていることなどがあれば、ご記入ください。"/></div>
  </fieldset>
}

export function ContactWaiting({client,projectId}){
  const [method,setMethod]=useState(null)
  useEffect(()=>{
    let active=true
    setMethod(null)
    if(projectId) client.functions.invoke('get-commerce-v2-consultation',
      {body:{action:'intake_defaults',projectId,statusOnly:true}})
      .then(({data})=>{if(active)setMethod(data?.projectContact)}).catch(()=>{})
    return ()=>{active=false}
  },[client,projectId])
  return waitText(method)
}
