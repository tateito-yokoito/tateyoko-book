import React, { useEffect, useState } from 'react';
import BookRecordPhotoPicker from '../BookRecordPhotoPicker.jsx';

export default function StudioBookRecordPicker({ client, account, project, max = 1, onFiles, onClose }) {
  const [store, setStore] = useState(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    let session;
    const endpoint = import.meta.env.VITE_PUBLIC_TEST_MODE === 'true' ? 'operator-test' : 'operator-workspace';
    const request = async body => {
      const {data,error} = await client.functions.invoke(endpoint,{body});
      if (error) throw error;
      return data;
    };
    const close = () => {
      if (session) void request({op:'close',id:session}).catch(() => {});
    };
    async function open() {
      const opened = await request({op:'open',mode:'studio',account,project});
      session = opened.id;
      if (!active) { close(); return; }
      const scoped = body => request({...body,id:session});
      const draft = await scoped({op:'draft'});
      if (!draft?.self) throw Error('本人を確認できませんでした。');
      const personId = draft.self;
      if (!active) return;
      setStore({
        personId,
        load: async () => (await scoped({op:'studioRecords',person:personId})).map(record => ({
          id:record.id, kind:record.kind, title:record.title, memo:record.caption,
          adjustmentId:record.adjustment_id, personIds:[personId],
        })),
        loadMedia: async record => {
          const {signedUrl} = await scoped({op:'attachment',args:{kind:'person-record',personId,id:record.id}});
          const response = await fetch(signedUrl);
          if (!response.ok) throw Error('写真を読み込めませんでした。');
          return response.blob();
        },
      });
    }
    open().catch(() => { if (active) setError(true); });
    return () => { active = false; close(); };
  },[client,account,project]);

  return store ? <BookRecordPhotoPicker store={store} max={max} onFiles={onFiles} onClose={onClose}/>
    : <div className="mt-2 flex items-center gap-2" role="status">
      <span>{error ? 'この案件の記録を開けませんでした。' : '記録を読み込んでいます…'}</span>
      <button type="button" onClick={onClose}>閉じる</button>
    </div>;
}
