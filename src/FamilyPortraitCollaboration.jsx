import React, { useEffect, useState } from 'react';
import FamilyPortraitField from './FamilyPortraitField.jsx';
import PortraitCropEditor from './PortraitCropEditor.jsx';
import { familyPlacePortraitUrl, uploadFamilyPlacePortrait } from './lib/familyPlaceData.js';
import { preparePortraitSource } from './lib/portraitSource.js';

const historyText = {
  changed:'写真を変更', approved:'提案を承認', removed:'プロフィール写真を削除',
  approved_removal:'削除の提案を承認', delegated:'家族に任せる', protected:'本人が管理',
};
const formatTime = new Intl.DateTimeFormat('ja-JP',{ dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Tokyo' });

function ProposalPhoto({client,path}) {
  const [preview,setPreview] = useState(undefined);
  useEffect(() => {
    let active = true;
    let current;
    void familyPlacePortraitUrl(client,path).then(value => {
      if (active) { current=value; setPreview(value); }
      else if (value) URL.revokeObjectURL(value);
    }).catch(() => { if (active) setPreview(null); });
    return () => { active=false; if (current) URL.revokeObjectURL(current); };
  },[client,path]);
  return preview ? <img className="fp-portrait-proposal-photo" src={preview} alt="提案されたプロフィール写真"/> :
    <span className="fp-note">{preview === undefined ? '写真を読み込んでいます…' : '写真を確認できませんでした。'}</span>;
}

export default function FamilyPortraitCollaboration({ client, person, userId, renderEditor, disabled, onSaved }) {
  const [state,setState] = useState(null);
  const [version,refresh] = useState(0);
  const [candidate,setCandidate] = useState(null);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const [error,setError] = useState('');
  useEffect(() => {
    let active = true;
    void client.rpc('get_family_profile_portrait',{input_person:person.id}).then(result => {
      if (!active) return;
      if (result.error) setError('写真の変更状況を読み込めませんでした。');
      else setState(result.data);
    }).catch(() => { if (active) setError('写真の変更状況を読み込めませんでした。'); });
    return () => { active=false; };
  },[client,person.id,person.portrait_storage_path,version]);

  async function change(action, prepare = async () => ({})) {
    if (busy || disabled) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const { removing, ...args } = await prepare();
      const result = await client.rpc('change_family_profile_portrait',{
        input_person:person.id,input_action:action,...args,
      });
      if (result.error) throw result.error;
      setCandidate(null);
      refresh(n=>n+1);
      if (['save','remove','approve'].includes(action)) await onSaved();
      setMessage({
        save:'プロフィール写真を変更しました。',propose:'ご本人に写真を提案しました。',
        remove:'プロフィール写真を削除しました。',
        propose_remove:'写真の削除を提案しました。承認されるまでは現在の写真が表示されます。',
        approve:removing ? '削除の提案を承認しました。' : '提案された写真を設定しました。',
        reject:'提案を取り下げました。',
        withdraw:'提案を取り消しました。',delegate:'家族が写真を変更できるようにしました。',
        protect:'写真を本人が管理します。',
      }[action]);
      return true;
    } catch (cause) { setError(cause.message || '写真を変更できませんでした。'); }
    finally { setBusy(false); }
  }

  const usePhoto = crop => change(state.mode==='propose' ? 'propose' : 'save', async () => {
    const source = await preparePortraitSource(candidate);
    const upload = file => uploadFamilyPlacePortrait(client,userId,person.id,file);
    const [input_crop,input_source] = await Promise.all([upload(crop),upload(source)]);
    return {input_crop,input_source};
  });
  const canRemove = person.portrait_storage_path && ['self','family','propose'].includes(state?.mode)
    && (state.mode !== 'propose' || !state.proposals.some(item => !item.crop_path));
  const removal = canRemove ? {
    proposal:state.mode==='propose',
    run:() => change(state.mode==='propose' ? 'propose_remove' : 'remove',
      async () => ({input_crop:person.portrait_storage_path})),
  } : null;
  const editor = renderEditor?.({removal,busy:busy || disabled});
  if ((!state || state.mode==='none') && !error) return editor || null;
  return <>{editor}<section className="fp-card fp-form fp-portrait-collaboration" aria-label="プロフィール写真の管理">
    <h2>プロフィール写真の管理</h2>
    {state && <p className="fp-note">{state.protected
      ? 'ご本人が管理している写真です。家族が送った候補は、本人の承認後に反映されます。'
      : '同じ家族グループの人が写真を変更できます。ご本人が設定すると、本人の管理になります。'}</p>}
    {state?.mode==='self' && person.portrait_storage_path && <button type="button" className="fp-outline" disabled={disabled || busy}
      onClick={()=>change(state.protected?'delegate':'protect')}>
      {state.protected ? '家族に任せる' : '本人が管理する'}
    </button>}
    {!renderEditor && ['propose','family'].includes(state?.mode) && <>
      <FamilyPortraitField url={person.portrait_url} busy={busy || disabled} canAdjust={false}
        chooseLabel={state.mode==='propose'?'写真の変更を提案':person.portrait_storage_path?'写真を変更':'写真を選ぶ'}
        person={person} removal={removal} onChoose={setCandidate} onError={setError}/>
      {candidate && <PortraitCropEditor file={candidate} onCancel={()=>setCandidate(null)} onConfirm={usePhoto}/>}
    </>}
    {state?.proposals.length > 0 && <div className="fp-form">
      <h3>{state.mode==='self' ? '家族からの写真の提案' : '承認待ちの提案'}</h3>
      {state.proposals.map(proposal => <div className="fp-portrait-proposal" key={proposal.id}>
        {proposal.crop_path ? <ProposalPhoto key={proposal.crop_path} client={client} path={proposal.crop_path}/> :
          <strong>プロフィール写真の削除</strong>}
        <p>{proposal.proposer_name}さんが提案 <small>{formatTime.format(new Date(proposal.created_at))}</small></p>
        {state.mode==='self' ? <div className="fp-portrait-proposal-actions">
          <button type="button" className="fp-primary" disabled={disabled || busy} onClick={()=>change('approve',async()=>({input_proposal:proposal.id,removing:!proposal.crop_path}))}>
            {proposal.crop_path ? '承認して設定' : '承認して削除'}
          </button>
          <button type="button" className="fp-outline" disabled={disabled || busy} onClick={()=>change('reject',async()=>({input_proposal:proposal.id}))}>見送る</button>
        </div> : <button type="button" className="fp-outline" disabled={disabled || busy}
          onClick={()=>change('withdraw',async()=>({input_proposal:proposal.id}))}>提案を取り消す</button>}
      </div>)}
    </div>}
    {state?.history.length > 0 && <details>
      <summary>写真の変更履歴</summary>
      <ol className="fp-portrait-history">{state.history.map(item => <li key={item.id}>
        <time dateTime={item.created_at}>{formatTime.format(new Date(item.created_at))}</time>
        <span>{item.actor_name}さん · {historyText[item.action]}{item.proposed_by && `（${item.proposed_by}さんの提案）`}</span>
      </li>)}</ol>
    </details>}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
  </section></>;
}
