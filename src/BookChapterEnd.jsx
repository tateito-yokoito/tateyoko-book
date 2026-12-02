import React, {useRef, useState} from 'react';
import {Scene_ThemeComplete} from './App.jsx';
import StoryRequestComposer from './StoryRequestComposer.jsx';
import ThemeMorePicker from './ThemeMorePicker.jsx';
import {bookChapter, chapterQuestions} from './lib/bookChapter.js';
import {STORY_THEMES} from './lib/storyThemes.js';
import {themeExtraOptions} from './lib/themeExtras.js';

export default function BookChapterEnd({client,projectId,current,questions,onOpenExtra,canRequest,onBack,onContinue,continueLabel,onHome,error}) {
  const [view,setView] = useState('menu');
  const [selected,setSelected] = useState([]);
  const [busy,setBusy] = useState(false);
  const [failure,setFailure] = useState('');
  const lock = useRef(false);
  const chapter = bookChapter(current);
  const group = chapterQuestions(questions,current);
  const theme = STORY_THEMES.find(t => t.code === chapter.code);
  const opening = chapter.code === 'starting_conversation';
  const options = opening
    ? [{id:'opening-free',kind:'free',text:'「はじめの会話」について気ままに語る'}]
    : themeExtraOptions(theme?.code,questions);

  async function startExtras() {
    if (lock.current || !selected.length) return;
    lock.current = true;
    setBusy(true);
    setFailure('');
    try {
      const args = {input_book_project_id:projectId};
      const result = opening ? await client.rpc('select_opening_free_question',args)
        : await client.rpc('select_theme_extra_questions',{...args,input_theme_code:theme.code,
          input_selected:options.filter(o=>selected.includes(o.id)).map(({id,text})=>({id,text}))});
      if (result.error) throw result.error;
      const first = opening ? result.data : result.data?.[0];
      if (!first) throw Error('Missing question');
      await onOpenExtra(first);
    } catch {
      setFailure('追加の問いを開けませんでした。選んだ内容は保持しています。');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  if (view==='more') return <ThemeMorePicker theme={theme || chapter} options={options} selectedIds={selected}
    onSelectionChange={setSelected} onBack={()=>setView('menu')}/>;
  if (view==='request') return <StoryRequestComposer client={client} bookProjectId={projectId} theme={theme}
    questions={group.map(q=>({...q,user_question_id:q.id,content:q.text,theme_code:chapter.code,status:q.answered?'answered':'pending'}))}
    onBack={()=>setView('menu')} onHome={onHome}/>;
  return <Scene_ThemeComplete completedTheme={theme || chapter} hasNextTheme onContinue={onContinue}
    continueLabel={continueLabel} onBack={onBack} error={failure || error}
    selectedExtraCount={selected.length} extraStartBusy={busy} onStartExtras={startExtras}
    onMore={onOpenExtra && options.length ? ()=>setView('more') : undefined}
    onRequestFamilyMemory={canRequest && theme ? ()=>setView('request') : undefined}/>;
}
