import BookLoading from './BookLoading.jsx';
import React, {useEffect,useState} from 'react';
import {Scene_BookBuilder} from './App.jsx';
import {canProduce} from './lib/familyConnection.js';
import {familyBookShelfHref} from './lib/bookProductionEntry.js';

// Reuse production book selection, immutable proof, shipping and order screens.
export default function FamilyBookFlow({workspace,session,client,onOpenStories,onBack,finishedBookHref,recordFamilyId}) {
  const [bookContext,setBookContext]=useState(null);
  const [contextError,setContextError]=useState('');
  useEffect(()=>{
    let cancelled=false;
    setBookContext(null);setContextError('');
    if(!canProduce(workspace) || !workspace?.project_id)return;
    client.rpc('get_supported_book_purchase_context',{input_book_project_id:workspace.project_id})
      .then(({data,error})=>{
        if(cancelled)return;
        if(error || !data)throw error || Error('BOOKを開けませんでした');
        setBookContext(data);
      }).catch(error=>{if(!cancelled)setContextError(error.message||'BOOKを開けませんでした');});
    return()=>{cancelled=true;};
  },[client,workspace?.project_id,workspace?.role,workspace?.can_produce]);
  const viewer=client.operator==='view';
  const customerMayFinalize=bookContext?.can_finalize_book===true && bookContext.may_pay_for_book===true;
  const mayFinalize=!client.operator && customerMayFinalize;
  const purchase=async ({checkoutWindow,...options})=>{
    if(!mayFinalize)throw Error('BOOKの完成は制作管理者か共同管理者にご依頼ください。');
    const {data:fresh,error:accessError}=await client.rpc('family_journey',{p:workspace.project_id});
    if(accessError || !canProduce(fresh))throw Error('制作権限を確認できませんでした。');
    const {data,error}=await client.functions.invoke('create-checkout-session',{body:{
      ...options,projectId:workspace.project_id,expectedPolicyVersion:'2.0',returnContext:'book_builder',
    }});
    if(error || !data?.success)throw Error(data?.error || '注文を完了できませんでした。');
    if(data.checkoutUrl){
      const url=new URL(data.checkoutUrl);
      if(url.protocol!=='https:' || url.hostname!=='checkout.stripe.com')throw Error('決済先を確認できませんでした。');
      if(checkoutWindow && !checkoutWindow.closed)checkoutWindow.location.href=url.href;
      else location.assign(url.href);
    } else checkoutWindow?.close();
    return true;
  };
  if(!canProduce(workspace))return <p role="alert">制作権限を確認してください。</p>;
  return <div className="fixed inset-0 app-container--book-light overflow-y-auto">
    {contextError ? <p role="alert">{contextError}</p> : !bookContext
      ? <BookLoading/>
      : <Scene_BookBuilder key={workspace.project_id} user={session.user} bookProjectId={workspace.project_id}
          finishedBookHref={finishedBookHref || familyBookShelfHref(workspace.person_id)}
          project={{...bookContext,subject_name:workspace.name,
                    subject_person_id:workspace.person_id || bookContext.subject_person_id,
                    family_id:recordFamilyId || bookContext.family_id,
                    production_started_at:workspace.access?.production_started_at || bookContext.production_started_at}}
          questionSet={workspace.questions||[]}
          readOnly={viewer} mayFinalize={mayFinalize} mayPay={mayFinalize}
          mayViewShipping={customerMayFinalize || client.operator === "studio"}
          productionContext onOpenStories={onOpenStories} onPurchase={purchase} onBack={onBack} adminPreviewClient={client}/>}
  </div>;
}
