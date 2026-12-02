import React,{useState} from 'react';
import {Scene_ThemeComplete} from './App.jsx';
import StoryRequestComposer from './StoryRequestComposer.jsx';
import {bookChapter,chapterQuestions} from './lib/bookChapter.js';
import {STORY_THEMES} from './lib/storyThemes.js';

export default function BookChapterEnd({client,projectId,current,questions,answers,onAdd,canRequest,onBack,onContinue,continueLabel,onHome,error}) {
  const [view,setView]=useState('menu');
  const chapter=bookChapter(current);
  const group=chapterQuestions(questions,current);
  const additions=group.filter(q=>answers.some(a=>a.question_id===q.id));
  const theme=STORY_THEMES.find(t=>t.code===chapter.code);
  if(view==='request') return <StoryRequestComposer client={client} bookProjectId={projectId} theme={theme}
    questions={group.map(q=>({...q,user_question_id:q.id,content:q.text,theme_code:chapter.code,status:q.answered?'answered':'pending'}))}
    onBack={()=>setView('menu')} onHome={onHome}/>;
  if(view==='add') return <section className="family-test"><button onClick={()=>setView('menu')}>← 戻る</button>
    <h2>どの問いに語りを追加しますか？</h2>{additions.map(q=><button className="secondary" key={q.id}
      onClick={()=>onAdd(q,answers.find(a=>a.question_id===q.id).id)}>{q.text}</button>)}</section>;
  return <Scene_ThemeComplete completedTheme={theme || chapter} hasNextTheme onContinue={onContinue}
    continueLabel={continueLabel} onBack={onBack} error={error}
    onAdd={onAdd && additions.length ? ()=>setView('add') : undefined}
    onRequestFamilyMemory={canRequest && theme ? ()=>setView('request') : undefined}/>;
}
