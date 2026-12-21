import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';

function Attachment({client,recipient,pid,row,index,item}){
  const [url,setUrl]=useState(''),[state,setState]=useState('');
  const active=useRef(false),audio=useRef(null),object=useRef(null);
  useEffect(()=>{
    active.current=true;
    return ()=>{active.current=false;if(object.current)URL.revokeObjectURL(object.current)};
  },[]);
  async function play(){
    setState('読込中');
    try{
      const {data,error}=await client.functions.invoke('studio-story-media',{
        body:{recipient,pid,source:row.source,id:row.id,index,path:item.path}
      });
      if(!active.current)return;
      if(error||!data?.size)throw Error();
      const ext=item.path.split('.').pop().toLowerCase();
      const type=({aac:'audio/aac',mp4:'audio/mp4',m4a:'audio/mp4',mp3:'audio/mpeg',webm:'audio/webm',wav:'audio/wav',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp'})[ext];
      object.current=URL.createObjectURL(data.slice(0,data.size,type||data.type));
      setUrl(object.current);
    }catch{if(active.current)setState('開けませんでした。再試行')}
  }
  if(!url)return <button className="studio-action studio-action--outline m-1" disabled={state==='読込中'} onClick={play}>
    {state||(item.type==='audio'?'肉声を聴く':'写真を見る')}</button>;
  return item.type==='audio'?<audio ref={node=>{if(!node)audio.current?.pause();audio.current=node}} controls autoPlay src={url} style={{maxWidth:'100%'}}/>:<img src={url} alt={row.title} style={{maxWidth:'100%'}}/>;
}

function ReviewDialog({client,pid,recipient,close}){
  const dialog=useRef(null);
  const [rows,setRows]=useState(null);
  useEffect(()=>{
    let active=true;
    const node=dialog.current;
    node.showModal();
    async function load(){
      try{
        const {data,error}=await client.rpc('studio_story_review',{pid,recipient});
        if(error||!Array.isArray(data))throw Error();
        if(active)setRows(data);
      }catch{if(active)setRows(false)}
    }
    load();
    return ()=>{active=false;node.close()};
  },[client,pid,recipient]);
  return <dialog ref={dialog} onCancel={close} aria-label="鍵付きの語り" className="studio-stories">
    <header><strong>鍵付きの語り</strong><button className="studio-action" onClick={close}>閉じる</button></header>
    {rows===null?'読込中…':rows===false?'読み込めませんでした。制作権限と案件の状態をご確認ください。':
      !rows.length?'鍵付きの語りはありません。':rows.map(row=><article key={row.source+row.id}>
        <small>{row.source}</small><h2>{row.title}</h2><p>{row.body}</p>
        {row.edition&&row.edition!==row.body&&<><strong>年輪の本文</strong><p>{row.edition}</p></>}
        {row.media?.map((item,index)=><Attachment key={item.path} {...{client,recipient,pid,row,index,item}}/>)}
      </article>)}
  </dialog>;
}
export default function StudioStoryReview(props){
  const [open,setOpen]=useState(false);
  return <><button type="button" className="studio-action studio-action--outline" onClick={()=>setOpen(true)}>鍵付きの語り</button>
    {open&&createPortal(<ReviewDialog key={props.pid+props.recipient} {...props} close={()=>setOpen(false)}/>,document.body)}</>;
}
