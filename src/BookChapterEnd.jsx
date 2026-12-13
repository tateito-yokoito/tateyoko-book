import React, {useRef, useState} from 'react';
import {Scene_ThemeComplete} from './App.jsx';
import StoryRequestComposer from './StoryRequestComposer.jsx';
import ThemeMorePicker from './ThemeMorePicker.jsx';
import {bookChapter, chapterQuestions} from './lib/bookChapter.js';
import { BOOK_APPENDIX, BOOK_MAIN_THEMES, curriculumQuestion, curriculumTheme, curriculumExtraGroups } from './lib/bookCurriculum.js';
import BookCurriculumExtras from './BookCurriculumExtras.jsx';
import {STORY_THEMES} from './lib/storyThemes.js';
import {themeExtraOptions} from './lib/themeExtras.js';

export default function BookChapterEnd({client,projectId,current,questions,onOpenExtra,canRequest,onBack,onContinue,continueLabel,onHome,onFree,error}) {
  const [view,setView] = useState('menu');
  const [requestTheme,setRequestTheme] = useState(null);
  const [selected,setSelected] = useState([]);
  const [busy,setBusy] = useState(false);
  const [failure,setFailure] = useState('');
  const lock = useRef(false);
  const chapter = bookChapter(current);
  const group = chapterQuestions(questions,current);
  const versioned = Boolean(curriculumQuestion(current));
  const theme = curriculumTheme(current.theme_code) || STORY_THEMES.find(t => t.code === chapter.code);
  const opening = chapter.code === 'starting_conversation';
  const afterMain = versioned && [BOOK_MAIN_THEMES.at(-1).code, BOOK_APPENDIX.code].includes(theme?.code);
  const requestOptions = [BOOK_APPENDIX,...BOOK_MAIN_THEMES];
  const options = opening
    ? versioned ? [] : [{id:'opening-free',kind:'free',text:'「はじめの会話」について気ままに語る'}]
    : themeExtraOptions(theme?.code,questions);

  async function startExtras(explicitOptions = null) {
    const selection = explicitOptions || options.filter(option => selected.includes(option.id));
    if (lock.current || !selection.length) return;
    lock.current = true;
    setBusy(true);
    setFailure('');
    try {
      const args = {input_book_project_id:projectId};
      const result = versioned ? await client.rpc('select_versioned_book_extras', {
        input_project_id: projectId, input_question_ids: selection.map(option => option.id),
        input_theme_code: afterMain ? null : theme.code,
      }) : opening ? await client.rpc('select_opening_free_question',args)
        : await client.rpc('select_theme_extra_questions',{...args,input_theme_code:theme.code,
          input_selected:selection.map(({id,text})=>({id,text}))});
      if (result.error) throw result.error;
      const first = opening && !versioned ? result.data : result.data?.[0];
      if (!first) throw Error('Missing question');
      await onOpenExtra(first);
    } catch {
      setFailure('追加の問いを開けませんでした。選んだ内容は保持しています。');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  if (view==='more' && afterMain) return <>{failure && <p role="alert">{failure}</p>}
    <BookCurriculumExtras groups={curriculumExtraGroups(questions)} busy={busy}
      onBack={()=>setView('menu')} onConfirm={startExtras} onFree={onFree}/></>;
  if (view==='more') return <ThemeMorePicker theme={theme || chapter} options={options} selectedIds={selected}
    onSelectionChange={setSelected} onBack={()=>setView('menu')}/>;
  if (view==='request' && afterMain && !requestTheme) return <main className="flow-scene-shell answer-light-page">
    <h1>リクエストするテーマ</h1>
    {requestOptions.map(item => <button key={item.code} className="question-mic-secondary"
      onClick={()=>setRequestTheme(item)}>{item.label}</button>)}
    <button className="question-mic-secondary" onClick={()=>setView('menu')}>戻る</button>
  </main>;
  if (view==='request') return <StoryRequestComposer client={client} bookProjectId={projectId} theme={requestTheme || theme}
    questions={(afterMain ? questions : group).map(q=>({...q,user_question_id:q.id,content:q.text,theme_code:chapter.code,status:q.answered?'answered':'pending'}))}
    onBack={()=>{setRequestTheme(null);setView('menu');}} onHome={onHome}/>;
  return <Scene_ThemeComplete completedTheme={theme || chapter} hasNextTheme={!afterMain} afterMain={afterMain} onFinish={onContinue} onContinue={onContinue}
    continueLabel={continueLabel} onBack={onBack} error={failure || error}
    selectedExtraCount={selected.length} extraStartBusy={busy} onStartExtras={()=>startExtras()}
    onMore={onOpenExtra && (afterMain || options.length) ? ()=>setView('more') : undefined}
    onRequestFamilyMemory={canRequest && theme && !opening ? ()=>setView('request') : undefined}/>;
}
