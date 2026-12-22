import React,{useState} from 'react'

// Shared by the family ring and the BOOK editor. A file attachment never replaces text.
export default function StoryAudioFile({onSave,disabled}){
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 if(!onSave)return null
 async function add(e){
  const file=e.target.files?.[0]
  e.target.value=''
  if(!file||busy||disabled)return
  setBusy(true);setNotice('音声を確認しています…')
  const audio=new Audio(),url=URL.createObjectURL(file)
  try{
   if(file.size>25000000)throw Error('25MB以内の音声を選んでください。')
   const seconds=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('音声を読み込めません。')),12000)
    audio.onloadedmetadata=()=>{clearTimeout(timer);resolve(Math.ceil(audio.duration))}
    audio.onerror=()=>{clearTimeout(timer);reject(Error('音声を再生できません。'))}
    audio.src=url
   })
   if(!Number.isFinite(seconds)||seconds<1)throw Error('録音時間を確認できません。')
   setNotice('音声を保存しています…')
   await onSave(file,seconds)
   setNotice('音声を追加しました。本文はそのままです。')
  }catch(e){setNotice(e.message||'音声を保存できませんでした。')}
  finally{audio.removeAttribute('src');URL.revokeObjectURL(url);setBusy(false)}
 }
 return <div style={{margin:'10px 0'}}><label style={{display:'inline-block',padding:'8px 14px',border:'1px solid #9da',borderRadius:10,cursor:'pointer'}}>
 音声ファイルを添付<input type="file" accept="audio/mp4,audio/x-m4a,.m4a" disabled={busy||disabled} onChange={add} className="sr-only"/></label>
 <small> M4A・25MB以内</small><div role="status">{notice}</div></div>
}
