import React,{useState,useEffect} from 'react';

export default function InterviewFamilySetup({api,pid,recipient,data,onSave,busy,onCancel}){
 const [work,set]=useState({rings:[],portraits:{},groups:[],...data.setup})
 const [urls,setUrls]=useState({}),[error,warn]=useState(''),[loading,wait]=useState(false)
 const disabled=busy||loading||data.stage!=='editing'
 useEffect(()=>{
   let live=true
   const next={}
   for(const [id,path] of Object.entries(work.portraits)){
     if(!path.startsWith(pid+'/'+id+'/interview-'))continue
     api.storage.from('family-person-portraits').download(path).then(({data,error})=>{
       if(!live)return
       if(error){warn('顔写真を表示できません');return}
       next[path]=URL.createObjectURL(data);setUrls({...next})
     })
   }
   return ()=>{live=false;Object.values(next).forEach(url=>URL.revokeObjectURL(url))}
 },[work.portraits])
 const photo=async(id,file)=>{
   if(!file)return
   wait(true);warn('')
   try{
     const img=await createImageBitmap(file)
     const canvas=document.createElement('canvas'),size=Math.min(img.width,img.height)
     canvas.width=canvas.height=Math.min(1024,size)
     canvas.getContext('2d').drawImage(img,(img.width-size)/2,(img.height-size)/2,size,size,0,0,canvas.width,canvas.height);img.close()
     const blob=await new Promise(done=>canvas.toBlob(done,'image/jpeg',.92))
     const path=pid+'/'+id+'/interview-'+crypto.randomUUID()+'.jpg'
     const res=await api.storage.from('family-person-portraits').upload(path,blob,{contentType:'image/jpeg'})
     if(res.error)throw res.error
     set({...work,portraits:{...work.portraits,[id]:path}})
   }catch{warn('顔写真を保存できませんでした。画像と通信をご確認ください')}finally{wait(false)}
 }
 const change=(key,i,patch)=>set({...work,[key]:work[key].map((v,j)=>i===j?{...v,...patch}:v)})
 const remove=(key,i)=>set({...work,[key]:work[key].filter((_,j)=>j!==i)})
 const field='block w-full border rounded-lg p-3 my-2 bg-white text-slate-900'
 const btn='border rounded-xl px-4 py-2 my-2 disabled:opacity-50'
 return <main style={{maxWidth:760,margin:'auto',padding:20,lineHeight:1.7}}>
 <fieldset disabled={disabled}>
 <h2 className="text-xl font-bold">顔写真</h2>
 {data.people.map(p=><div key={p.id} className="my-3 bg-white p-4 rounded-xl">
 <label>{p.display_name}<input className={field} type="file" accept="image/*" onChange={e=>photo(p.id,e.target.files[0])}/></label>
 {work.portraits[p.id]&&<>{urls[work.portraits[p.id]]&&<img width="96" alt="顔写真" src={urls[work.portraits[p.id]]}/>}
 <button className={btn} onClick={()=>{const portraits={...work.portraits};delete portraits[p.id];set({...work,portraits})}}>写真を外す</button></>}</div>)}
 <h2 className="text-xl font-bold mt-6">年輪にだけ残す語り</h2>
 <p>本人限定・冊子には掲載しません。空き枠は最大3件です。</p>
 {work.rings.map((r,i)=><div className="my-3 bg-white p-4 rounded-xl" key={i}>
 <label>見出し<input className={field} maxLength={500} value={r.title} onChange={e=>change('rings',i,{title:e.target.value})}/></label>
 <label>本文<textarea className={field} rows={5} value={r.body} onChange={e=>change('rings',i,{body:e.target.value})}/></label>
 <button onClick={()=>remove('rings',i)}>下書きから外す</button></div>)}
 <button className={btn} disabled={work.rings.length>=3} onClick={()=>set({...work,rings:[...work.rings,{title:'',body:''}]})}>＋ 年輪に追加</button>
 <h2 className="text-xl font-bold mt-6">家族グループ</h2>
 <p>ホームに表示する人物を選びます。招待は送信されません。</p>
 {work.groups.map((g,i)=><div className="my-3 bg-white p-4 rounded-xl" key={i}>
 <label>グループ名<input className={field} maxLength={80} value={g.name} onChange={e=>change('groups',i,{name:e.target.value})}/></label>
 {data.people.map(p=><label key={p.id} className="block my-2"><input type="checkbox" checked={g.ids.includes(p.id)} onChange={e=>change('groups',i,{ids:e.target.checked?[...g.ids,p.id]:g.ids.filter(id=>id!==p.id)})}/> {p.display_name}</label>)}
 <button onClick={()=>remove('groups',i)}>下書きから外す</button></div>)}
 <button className={btn} onClick={()=>set({...work,groups:[...work.groups,{name:'',ids:[data.self]}]})}>＋ グループを追加</button>
 </fieldset>
 <footer style={{position:'sticky',bottom:0,background:'#f7f6ef',padding:12}}>
 {error&&<p role="alert">{error}</p>}
 <button disabled={disabled} className="bg-[#225641] text-white px-4 py-3 rounded-xl disabled:opacity-50" onClick={()=>onSave(work)}>{loading?'写真を準備中…':'家族設定を非公開で保存'}</button>　
 <button disabled={busy||loading} onClick={onCancel}>戻る</button></footer></main>
}
