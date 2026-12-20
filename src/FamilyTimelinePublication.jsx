import React, {useEffect, useState} from 'react';
import {FamilyRecordEditor, FamilyRecordMetadata} from './FamilyRecordEditor.jsx';
import RecordMedia from './FamilyRecordMedia.jsx';

export function useFamilyTimelinePublication(client, personId, enabled) {
  const [current,setCurrent] = useState(null);
  useEffect(() => {
    if (!enabled || !personId) return;
    let active = true;
    client.rpc('family_timeline_publication_options',{input_person:personId})
      .then(({data,error}) => { if (active) setCurrent({personId,options:error ? null : data}); })
      .catch(() => { if (active) setCurrent({personId,options:null}); });
    return () => { active=false; };
  },[client,personId,enabled]);
  return enabled && current && current.personId===personId ? current.options : null;
}

export function TimelinePublicationForm({person, isSelf, canPublish, record, onClose, onSubmit}) {
  const [id] = useState(() => crypto.randomUUID());
  const [value,setValue] = useState({title:record?.title || '',memo:record?.memo || '',
    year:record?.year || '',month:record?.month || '',day:record?.day || ''});
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const target=isSelf ? '自分' : `${person.display_name}さん`;
  async function submit(event) {
    event.preventDefault();
    if (busy || !value.title.trim() || !value.year) return;
    setBusy(true);
    setError('');
    try {
      await onSubmit(id,{label:value.title,detail:value.memo,year:Number(value.year),
        month:Number(value.month)||null,day:Number(value.day)||null},record ? [record.id] : []);
      onClose();
    } catch (cause) {setError(cause.message || '保存できませんでした。');}
    finally {setBusy(false);}
  }
  return <section className="frs fp-card" aria-label={`${target}の年表`}>
    <FamilyRecordEditor onSubmit={submit}>
      <h3>{canPublish ? `${target}の年表に残す` : `${target}の年表への掲載をお願いする`}</h3>
      {record && <p>掲載が決まると、写真・動画と出来事は{target}自身の記録として保存されます。</p>}
      <FamilyRecordMetadata value={value} onChange={patch=>setValue(current=>({...current,...patch}))}
        titleLabel="出来事名" titleLimit={100} hasRequiredTitle requireYear disabled={busy}/>
      {error && <p role="alert">{error}</p>}
      <button type="submit" className="fp-primary" disabled={busy || !value.title.trim() || !value.year}>
        {canPublish ? '年表に掲載する' : '掲載リクエストを送る'}
      </button>
      <button type="button" className="fp-outline" disabled={busy} onClick={onClose}>閉じる</button>
    </FamilyRecordEditor>
  </section>;
}

export function TimelinePublicationInbox({client, person, store, onChanged}) {
  const [items,setItems] = useState([]);
  const [reload,refresh] = useState(0);
  const [busy,setBusy] = useState(null);
  const [error,setError] = useState('');
  useEffect(() => {
    let active=true;
    client.rpc('family_timeline_publication_inbox',{input_person:person.id}).then(({data,error})=>{
      if (!active) return;
      if (error) setError('掲載リクエストを読み込めませんでした。');
      else setItems(data);
    }).catch(()=>{if (active) setError('掲載リクエストを読み込めませんでした。');});
    return ()=>{active=false;};
  },[client,person.id,reload]);
  async function review(item, approve) {
    setBusy(item.id);
    setError('');
    try {
      const {error}=await client.rpc('review_family_timeline_publication',{input_id:item.id,input_approve:approve});
      if (error) throw error;
      refresh(value=>value+1);
      onChanged();
    } catch (cause) {setError(cause.message || '処理できませんでした。');}
    finally {setBusy(null);}
  }
  if (!items.length && !error) return null;
  return <section className="frs fp-card fp-form" aria-label="年表の掲載リクエスト">
    <h3>年表の掲載リクエスト</h3>
    {items.map(item=><article key={item.id} className="fp-form">
      <strong>{item.label}{item.year ? `（${item.year}年）` : ''}</strong>
      {item.memo && <p>{item.memo}</p>}
      {item.assets.map(record=><div className="frs-media" key={record.id}>
        <RecordMedia record={record} mediaCache={store.mediaCache} mediaScope={person.id}
          loadMedia={store.loadMedia} openVideo={store.openVideo}/>
      </div>)}
      {!item.ready && <p>元の記録か共有範囲が変わりました。掲載するには再度リクエストが必要です。</p>}
      <button type="button" className="fp-primary" disabled={busy!==null || !item.ready} onClick={()=>review(item,true)}>承認して年表に残す</button>
      <button type="button" className="fp-outline" disabled={busy!==null} onClick={()=>review(item,false)}>見送る</button>
    </article>)}
    {error && <p role="alert">{error}</p>}
  </section>;
}
