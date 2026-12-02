import React, {useEffect, useState} from 'react';
import {familyInvitationEntry} from './FamilyInvitation.jsx';

const roles = [['facilitator','制作管理者'],['co_manager','共同管理者'],['helper','お手伝い']];

export default function BookParticipantRoles({client,projectId,onBack}) {
  const [result,setResult]=useState(null);
  useEffect(()=>{
    let active=true;
    const refresh=async()=>{
      setResult(null);
      try {
        const {data,error}=await client.rpc('book_participant_roles',{p:projectId});
        if(active)setResult(error ? {error:true} : data);
      } catch {if(active)setResult({error:true});}
    };
    refresh();
    window.addEventListener('focus',refresh);
    return ()=>{active=false;window.removeEventListener('focus',refresh);};
  },[client,projectId]);
  return <section className="fp-section fp-card">
    <button type="button" onClick={onBack}>← 戻る</button>
    <h2>参加者と役割</h2>
    {!result ? <p role="status">読み込み中…</p> : result.error ? <p role="alert">このBOOKの参加者を確認できませんでした。</p> : <>
      {roles.map(([role,label])=>{
        const members=result.members.filter(m=>m.role===role);
        return <section key={role}><h3>{label}</h3>{members.length ? members.map((m,i)=><p key={i}>
          {m.name}{m.self && '（あなた）'}<small> · 招待{m.may_invite ? '可' : '不可'} · 追加決済{m.may_pay ? '可' : '不可'}</small></p>) : <p>まだいません</p>}</section>;
      })}
      <p className="fp-note">このBOOKの制作管理者・共同管理者は非公開の語りも閲覧・編集できます。お手伝いには表示されません。</p>
      {result.can_invite && <a className="fp-primary" href={familyInvitationEntry({projectId,kind:'collaborator'})}>このBOOKに招待する</a>}
    </>}
  </section>;
}

export function BookParticipantEntry({client,projectId}) {
  const [open,setOpen]=useState(false);
  if(import.meta.env.VITE_PUBLIC_TEST_MODE!=='true')return null;
  return open ? <BookParticipantRoles client={client} projectId={projectId} onBack={()=>setOpen(false)}/>
    : <button type="button" className="fp-secondary" onClick={()=>setOpen(true)}>参加者と役割</button>;
}
