import React, { useLayoutEffect, useRef, useState } from 'react';
import { BookOpen, ChevronLeft, Mail } from 'lucide-react';
import { AnswerBodyEditor } from './AnswerInputUI.jsx';
import FamilyRingContent from './FamilyRingContent.jsx';
import ThemeMorePicker from './ThemeMorePicker.jsx';
import { SAMPLE_WEB_BOOK_ID } from './WebBookCover.jsx';
import { groupSampleWebBook } from './lib/sampleWebBookThemes.js';
import { STORY_THEMES } from './lib/storyThemes.js';
import { themeExtraOptions } from './lib/themeExtras.js';

const themeLabels = STORY_THEMES.map(theme => theme.label);

export default function FamilyDemoRing({ publication, people, person, client, onDetailChange,
  localStories = [], onLoadLocalMedia, onLoadLocalPhotos, ...storyActions }) {
  const storageKey = `tateyoko.demo-ring.${person.id}.v1`;
  const [flow, setFlow] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [draft, setDraft] = useState('');
  const [additions, setAdditions] = useState(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey));
      return Array.isArray(saved) ? saved : [];
    } catch { return []; }
  });
  const [notice, setNotice] = useState(null);
  const [recipientId, setRecipientId] = useState('');
  const listScroll = useRef(null);
  const step = flow?.step;
  useLayoutEffect(() => {
    if (step) window.scrollTo(0, 0);
    else if (listScroll.current !== null) {
      window.scrollTo(0, listScroll.current);
      listScroll.current = null;
    }
  }, [step]);
  const stories = groupSampleWebBook(publication).items.map(item => ({
    source:'published', readOnly:true, id:item.order, theme:item.chapterTitle, question:item.question,
    body:item.transcript, hasAudio:Boolean(item.audio?.length), photoCount:item.photos?.length || 0, item,
  })).concat(localStories, additions);

  const loadAssets = async (story, kind, assets) => {
    return Promise.all(assets.map(async (asset, index) => {
      const assetIndex = asset.assetIndex ?? index;
      const { data, error } = await client.functions.invoke('public-voice', { body:{
        action:'asset', publicId:SAMPLE_WEB_BOOK_ID, itemOrder:story.id, assetIndex, kind,
      } });
      if (error || !data?.asset?.url) throw new Error('素材を読み込めませんでした。');
      return { id:`${kind}-${assetIndex}`, kind, url:data.asset.url };
    }));
  };

  const begin = (theme, intent) => {
    listScroll.current = window.scrollY;
    setSelectedIds([]);
    setDraft('');
    setRecipientId('');
    setNotice(null);
    setFlow({ theme, intent, step:'pick' });
  };
  const options = flow ? themeExtraOptions(flow.theme.code, flow.intent === 'add' ? additions : [])
    .filter(option => flow.intent !== 'request' || option.kind === 'extra') : [];
  const finishAnswer = event => {
    event.preventDefault();
    const body = draft.trim();
    if (!body) return;
    const [question, ...remaining] = flow.questions;
    const next = [...additions, {
      source:'demo', readOnly:true, id:question.id, theme:flow.theme.label, question:question.text, body, theme_extra_id:question.id,
    }];
    setAdditions(next);
    try { sessionStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Keep the demo usable for this view. */ }
    setDraft('');
    if (remaining.length) setFlow({ ...flow, questions:remaining });
    else {
      setNotice({ theme:flow.theme.label, text:'デモの年輪に語りを追加しました。' });
      setFlow(null);
    }
  };
  const recipients = people.filter(candidate => candidate.id !== person.id);
  const recipient = recipients.find(candidate => candidate.id === recipientId);

  return <>
    <div hidden={Boolean(flow)}>
      <FamilyRingContent {...storyActions} stories={stories} themeLabels={themeLabels} onDetailChange={onDetailChange}
        onLoadListPhotos={story => story.source === 'published'
          ? loadAssets(story, 'photo', (story.item.photos || []).slice(0, 3))
          : onLoadLocalPhotos?.(story) || []}
        onLoadMedia={async story => story.source === 'published' ? (await Promise.all([
          loadAssets(story, 'photo', story.item?.photos || []),
          loadAssets(story, 'audio', story.item?.audio || []),
        ])).flat() : story.source === 'demo' ? [] : onLoadLocalMedia?.(story) || []}
        renderThemeActions={(label, count) => {
          const theme = STORY_THEMES.find(entry => entry.label === label);
          if (!theme) return null;
          return <div className="fp-demo-theme-actions">
            {!count && <p>このテーマにはまだ語りがありません。</p>}
            {themeExtraOptions(theme.code, additions).length > 0 &&
              <button type="button" onClick={() => begin(theme, 'add')}><BookOpen size={18} aria-hidden="true"/>追加の質問を見る</button>}
            {recipients.length > 0 &&
              <button type="button" onClick={() => begin(theme, 'request')}><Mail size={18} aria-hidden="true"/>他の人にも質問を送る</button>}
            {notice?.theme === label && <p role="status">{notice.text}</p>}
          </div>;
        }}/>
    </div>
    {flow?.step === 'pick' && <div className="fp-demo-theme-picker"><ThemeMorePicker theme={flow.theme} options={options}
      selectedIds={selectedIds} onSelectionChange={setSelectedIds} onBack={() => setFlow(null)}
      request={flow.intent === 'request'} selectionLimit={flow.intent === 'request' ? 3 : undefined}
      onConfirm={questions => setFlow({ ...flow, questions, step:flow.intent === 'request' ? 'recipient' : 'answer' })}/></div>}
    {flow?.step === 'answer' && <form className="fp-ring-editor fp-demo-theme-form" onSubmit={finishAnswer}>
      <button className="fp-ring-cancel" type="button" onClick={() => setFlow(null)}><ChevronLeft size={18} aria-hidden="true"/>年輪へ戻る</button>
      <p>{flow.theme.label}</p>
      <h2>{flow.questions[0].text}</h2>
      <AnswerBodyEditor value={draft} onChange={setDraft} label="語りの本文" placeholder="ここに思い出を書く"/>
      <button className="fp-ring-save" type="submit" disabled={!draft.trim()}>年輪に追加する</button>
    </form>}
    {flow?.step === 'recipient' && <form className="fp-ring-editor fp-demo-theme-form"
      onSubmit={event => {
        event.preventDefault();
        if (!recipient) return;
        setNotice({ theme:flow.theme.label, text:`${recipient.display_name}さんへの${flow.questions.length}問のリクエストを確認しました。デモのためメールは送信されません。` });
        setFlow(null);
      }}>
      <button className="fp-ring-cancel" type="button" onClick={() => setFlow({ ...flow, step:'pick' })}><ChevronLeft size={18} aria-hidden="true"/>質問を選び直す</button>
      <p>{flow.theme.label}</p>
      <h2>誰に聞きますか？</h2>
      <label>送り先
        <select value={recipientId} onChange={event => setRecipientId(event.target.value)}>
          <option value="">家族を選ぶ</option>
          {recipients.map(candidate => <option key={candidate.id} value={candidate.id}>{candidate.display_name}</option>)}
        </select>
      </label>
      <ul>{flow.questions.map(question => <li key={question.id}>{question.text}</li>)}</ul>
      <p>デモのため、メールは送信されません。</p>
      <button className="fp-ring-save" type="submit" disabled={!recipient}>この内容でお願いする</button>
    </form>}
  </>;
}
