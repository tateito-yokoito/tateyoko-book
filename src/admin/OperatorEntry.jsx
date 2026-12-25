import React,{useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {resumableUpload} from '../lib/resumableMediaUpload.js'
import {createOperatorClient} from './operatorClient.js'
import saveDraftBookPdf from '../lib/saveDraftBookPdf.js'
const testing=import.meta.env.VITE_PUBLIC_TEST_MODE==='true'
export const sharedOperator=import.meta.env.VITE_SUPABASE_URL===(testing?'https://zpswxefgfabzvxdbtyvq.supabase.co':'https://wquxjeqkumossjxehdop.supabase.co')
const labels={studio:'制作代行',support:'代理編集',view:'閲覧専用'}
export default function OperatorEntry({client,account,name,project,editing=true,onClose}){
 const [session,set]=useState(null),[message,notice]=useState(''),[busy,wait]=useState(false)
 const frame=useRef(),live=useRef(null),mounted=useRef(true)
 const request=async body=>{
  if(body.file){
   const {file,moreFiles=[],...options}=body
   body=new FormData()
   body.append('options',JSON.stringify(options))
   body.append('file',file,'attachment')
   for(const extra of moreFiles)body.append('file',extra,'attachment')
  }
  const {data,error}=await client.functions.invoke(testing?'operator-test':'operator-workspace',{body})
  if(error)throw error
  return data
 }
 const close=()=>{
  const id=live.current
  live.current=null
  if(id)void request({op:'close',id}).catch(()=>notice('接続を終了しました。サーバーの権限は期限で失効します。'))
  set(null);onClose?.()
 }
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;if(live.current)void request({op:'close',id:live.current}).catch(()=>{});live.current=null}},[])
 useEffect(()=>{
  if(!session)return
  const timer=setTimeout(close,Math.max(0,session.deadline-performance.now()))
  const old=document.body.style.overflow
  document.body.style.overflow='hidden'
  return()=>{clearTimeout(timer);document.body.style.overflow=old}
 },[session])
 const open=async (mode,assisted=false)=>{
  if(assisted&&!confirm(name+' さんと対面収録を開始しますか？ 音声はAI文字起こしのためOpenAIへ送信されます。回答を保存すると本人のBOOKが進みます。未保存の編集は破棄されます。'))return
  if(busy)return
  if(mode==='support'&&!session&&!confirm(name+' さんのデータを代理編集します。保存すると本人の画面にも反映されます。続けますか？'))return
  wait(true);notice('')
  try{
   // Server enforces its own expiry. Avoid client wall-clock skew.
   const deadline=performance.now()+15*60_000
   const s=await request({op:'open',mode,account,project,assisted})
   if(!mounted.current){await request({op:'close',id:s.id});return}
   if(session&&live.current!==session.id){await request({op:'close',id:s.id});return}
   if(live.current)await request({op:'close',id:live.current})
   live.current=s.id
   const api=createOperatorClient(s,body=>{
    if(live.current!==s.id||performance.now()>=deadline)throw Error('expired')
    return request({...body,id:s.id})
   },notice,{supabaseUrl:client.supabaseUrl,
    saveDraftBookPdf:pdf=>{
     if(live.current!==s.id||performance.now()>=deadline)throw Error('制作代行の画面を開き直してください。')
     saveDraftBookPdf(pdf)
    },
    readDailySky:()=>client.rpc('get_daily_sky',{p_delivery_token:null}),
    uploadStudioRecord:async(path,file)=>{
     const bucket='family-record-media'
     if(file.size>6*1024*1024){
      await resumableUpload({supabaseClient:client,bucket,path,file,cacheControl:'0'})
      return
     }
     const {error}=await client.storage.from(bucket).upload(path,file,{
      upsert:false,
      contentType:file.type.split(';')[0].trim(),cacheControl:'0'
     })
     if(error)throw error
    }})
   set({...s,api,deadline})
  }catch{notice('権限と制作状態を確認してください。引き渡し前は「制作代行」から開きます。')}
  finally{wait(false)}
 }
 const button=(key,label)=> <button type="button" disabled={busy} style={{color:'#fff',background:'#21543f',padding:'9px 14px',borderRadius:9,margin:4}} onClick={()=>open(key)}>{label||labels[key]}</button>
 const edit=project?'studio':'support'
 return <>
 {editing&&project&&button(edit)}{button('view',project?'非公開の原稿を閲覧':'閲覧する')}{editing&&!project&&button(edit,'代理編集する')}
 {!session&&message&&<p role="alert">{message}</p>}
 {session&&createPortal(<div role="dialog" aria-modal="true" style={{display:'flex',flexDirection:'column',position:'fixed',inset:0,zIndex:99999,background:'white',color:'#163a2e'}} onKeyDown={e=>e.stopPropagation()} onMouseDown={e=>e.stopPropagation()}>
 <header style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap',padding:'4px 12px',borderBottom:'1px solid #cad9ce',fontSize:14}}>
 <b>{session.assisted?'対面収録':labels[session.mode]}　{name}</b><span style={{flex:1}}>{project?'引き渡し前・非公開':session.assisted?'回答を保存すると本人のBOOKが進みます':session.mode==='support'?'編集は本人に反映・録音オフ':'変更は保存されません'}</span>
 {session.mode==='support'&&<button type="button" disabled={busy} style={{background:'#21543f',color:'white',borderRadius:8,padding:'8px 12px'}} onClick={()=>{if(!session.assisted||confirm('対面収録を終了しますか？ 未保存の録音は破棄されます。'))open('support',!session.assisted)}}>{session.assisted?'対面収録を終了':'対面収録を開始'}</button>}
 {session.mode==='view'&&editing&&button(edit)}
 <button type="button" style={{padding:10,color:'#163a2e',textDecoration:'underline'}} onClick={close}>終了</button>
 {message&&<span role="alert">{message}</span>}
 </header>
 <iframe allow={session.assisted?"microphone 'self'":"microphone 'none'"} key={session.id} ref={node=>{if(node){frame.current=node;node.operatorClient=session.api}}} title="本人用アプリ" name="operator-workspace" sandbox="allow-same-origin allow-scripts allow-modals" src="/app" style={{flex:1,width:'100%',border:0}}/>
 </div>,document.body)}
 </>
}
