import React, {useEffect, useState} from 'react';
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
