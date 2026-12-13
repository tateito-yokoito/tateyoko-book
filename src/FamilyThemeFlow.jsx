import { BOOK_CURRICULUM_VERSION, BOOK_MAIN_THEMES } from './lib/bookCurriculum.js';
import React,{useEffect,useRef,useState} from 'react';
import {Scene_HajimariComplete,Scene_ThemeComplete,Scene_ThemeIntro,formatBookDeliveryDate} from './App.jsx';
import {STORY_THEMES} from './lib/storyThemes.js';

// Existing screens, with persisted Person-scoped navigation instead of local
// chapter counters. Delivery settings remain a caller-owned existing screen.
export default function FamilyThemeFlow({api,workspace,notificationLabel,deliveryPreference,deliveryEmailAvailable,deliveryStatus,onDeliverySettings,onNavigate}) {
  const [current,setCurrent]=useState(workspace),[error,setError]=useState('');
  const lock=useRef(false),live=useRef(true);
  useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
  const act=async(action,destination)=>{
    if(lock.current)return;lock.current=true;setError('');
    try {
      if(action==='delivery'){await onDeliverySettings(current);return;}
      if(action==='main') {
        if(!canProduce(current))throw Error('Production access required');
        await api.startMain(current.project_id);
      } else await api.themeNavigate(current.project_id,current.theme_navigation,action);
      const fresh=await api.workspace(current.project_id);
      if(!live.current)return;
      if(fresh.project_id!==current.project_id || fresh.person_id!==current.person_id || fresh.role!==current.role)throw Error('Context changed');
      if(destination)await onNavigate(fresh,destination);
      else setCurrent(fresh);
    }catch{if(live.current)setError('次の画面へ進めませんでした。もう一度お試しください。');}
    finally{lock.current=false;}
  };
  const nav=current.theme_navigation;
  const themes=current.curriculum_version === BOOK_CURRICULUM_VERSION ? BOOK_MAIN_THEMES : STORY_THEMES;
  const completed=themes.find(t=>t.order===nav?.order);
  const intro=themes.find(t=>t.order===(nav?.phase==='first_intro'?1:Number(nav?.order)+1));
  return <div className="fixed inset-0 family-book-theme text-white overflow-y-auto"><div className="mx-auto min-h-[100dvh]">
    {error && <p role="alert" className="text-rose-200 text-sm py-3">{error}</p>}
    {!current.access?.main_started_at && canProduce(current)
      ? <Scene_HajimariComplete themeCount={themes.length} onContinue={()=>act('main')}/>
      : nav?.phase==='complete'
        ? <Scene_ThemeComplete completedTheme={completed} hasNextTheme={nav.order<themes.length} onContinue={()=>act('next')} onFinish={()=>act('finish','stories')}/>
        : intro && ['intro','first_intro'].includes(nav?.phase)
          ? <Scene_ThemeIntro theme={intro} isFirstTheme={nav.phase==='first_intro'} notificationLabel={notificationLabel ?? formatBookDeliveryDate(deliveryPreference,deliveryEmailAvailable)} deliveryStatus={deliveryStatus}
              onChangeDelivery={onDeliverySettings ? ()=>act('delivery') : undefined} onWait={()=>act('enter','home')} onContinue={()=>act('enter','question')}/>
          : <p role="alert">テーマを開けませんでした。ホームからもう一度お試しください。</p>}
  </div></div>;
}
import {canProduce} from './lib/familyConnection.js';
