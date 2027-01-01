import { useState } from 'react';
import { checkoutErrorMessage } from '../lib/checkoutErrorMessage.js';

const initial = { orderNumber: '', scope: 'book', requestedAt: '', deliveredAt: '', bookingConfirmedAt: '',
  scheduledAt: '', noBooking: false, note: '' };
const toTimestamp = value => value ? new Date(value + '+09:00').toISOString() : null;
const states = { eligible: '返金対象です。金額を確認してください。', approved: '返金承認済みです。',
  pending: 'Stripeの返金処理中です。', succeeded: '返金を確認しました。',
  failed: 'Stripeの返金処理が失敗しました。運営でご確認ください。' };
const yen = amount => Number(amount).toLocaleString('ja-JP') + '円';

export default function VersionedBookRefundReview({ client }) {
  const [draft, setDraft] = useState(initial);
  const [review, setReview] = useState(null);
  const [amount, setAmount] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [intake, setIntake] = useState(null);
  const [subjectMethod, setSubjectMethod] = useState('email');
  const [subjectBirthDate, setSubjectBirthDate] = useState('');
  const [subjectEmail, setSubjectEmail] = useState('');
  const [subjectNote, setSubjectNote] = useState('');
  const [subjectMatch, setSubjectMatch] = useState(null);
  const set = (key, value) => {
    setDraft(current => ({ ...current, [key]: value }));
    if (key === 'note') return;
    if (key === 'orderNumber' || key === 'scope') setIntake(null);
    setReview(null);
    setSubjectEmail('');
    setSubjectBirthDate('');
    setSubjectNote('');
    setSubjectMatch(null);
    setMessage('');
  };
  const subjectWaiting = review?.subject?.status === 'required';
  const subjectUnavailable = review?.subject?.status === 'unavailable';
  const canRecordIntake = draft.scope === 'book' && !draft.deliveredAt && !intake && !['linked', 'unavailable'].includes(review?.subject?.status);
  const useTree = subjectMethod === 'tree';

  const run = async action => {
    if (busy) return;
    const subjectAction = action === 'lookup_subject' || action === 'confirm_subject';
    if (action === 'lookup_subject') setSubjectMatch(null);
    if (action === 'refund' && !window.confirm(`注文 ${draft.orderNumber} の返金 ${yen(amount)} を処理しますか？`)) return;
    setBusy(true);
    setMessage('');
    try {
      const { data, error } = await client.functions.invoke('admin-versioned-book-refund', { body: {
        action, orderNumber: draft.orderNumber, scope: draft.scope,
        requestedAt: intake?.requestedAt || toTimestamp(draft.requestedAt), amount: Number(amount),
        evidence: { delivered_at: toTimestamp(draft.deliveredAt), booking_confirmed_at: toTimestamp(draft.bookingConfirmedAt),
          scheduled_at: toTimestamp(draft.scheduledAt), no_booking: draft.noBooking, note: draft.note.trim() },
        ...(subjectAction ? {
          subjectEmail: useTree ? null : subjectEmail.trim(), subjectBirthDate: useTree ? subjectBirthDate : null,
          subjectId: subjectMatch?.id, subjectNote: subjectNote.trim(),
        } : {}),
      } });
      if (error || data?.error) {
        const recorded = data?.intake || await error?.context?.clone?.().json().then(result => result.intake).catch(() => null);
        if (recorded) setIntake(recorded);
        throw new Error(await checkoutErrorMessage(error, data, '返金条件を確認できませんでした。'));
      }
      if (data.intake) setIntake(data.intake);
      if (action === 'record_intake') return;
      if (subjectAction) {
        if (data.subject.status === 'matched') setSubjectMatch(data.subject);
        else {
          setReview(current => ({ ...current, subject: data.subject }));
          setSubjectEmail('');
          setSubjectNote('');
          setSubjectMatch(null);
        }
      } else {
        setReview(data);
        setSubjectMatch(null);
        setAmount(String(data.amount ?? data.maximum ?? ''));
      }
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  };

  return <section className="max-w-xl space-y-4 rounded-xl bg-white p-5 text-slate-900">
    <h2 className="text-lg font-medium">新しい契約のキャンセル・返金</h2>
    <fieldset disabled={busy} className="space-y-4">
    <label className="block">注文番号<input className="ml-2 rounded border p-2" value={draft.orderNumber}
      onChange={event => set('orderNumber', event.target.value)} /></label>
    <label className="block">返金する明細<select className="ml-2 rounded border p-2" value={draft.scope}
      onChange={event => set('scope', event.target.value)}>
      <option value="book">ギフトのBOOK代金</option><option value="support">聞き取り制作サポート料</option>
    </select></label>
    {[['requestedAt', 'お申し出を受けた日時'], ['deliveredAt', '外部での贈呈が確認できた日時（任意）'],
      ['bookingConfirmedAt', '初回日程を双方で確定した日時（任意）'],
      ['scheduledAt', '合意済みの初回予定日時（任意）']].map(([key, label]) =>
      <label className="block" key={key}>{label}（日本時間）<input type="datetime-local"
        className="mt-1 block rounded border p-2" value={key === 'requestedAt' && intake ? '' : draft[key]}
          disabled={key === 'requestedAt' && Boolean(intake)} onChange={event => set(key, event.target.value)} /></label>)}
    {draft.scope === 'support' && <label className="block"><input className="mr-2" type="checkbox" checked={draft.noBooking}
      onChange={event => set('noBooking', event.target.checked)} /> 初回が未予約であることを確認した</label>}
    <label className="block">確認した根拠・申し出内容<textarea className="mt-1 block w-full rounded border p-2" maxLength={1000}
      value={draft.note} onChange={event => set('note', event.target.value)} /></label>
    </fieldset>
    {intake && <p role="status">記録した申出日時 {new Date(intake.requestedAt).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })}（日本時間）
      {(!review || subjectWaiting) && ' · 本人確認待ち'}</p>}
    {canRecordIntake && <button type="button" disabled={busy || !draft.orderNumber.trim() || !draft.requestedAt}
      onClick={() => run('record_intake')} className="min-h-11 rounded border px-4 disabled:opacity-50">申出日時を記録する</button>}
    <button type="button" disabled={busy || !draft.orderNumber.trim() || (draft.scope !== 'book' && !draft.requestedAt)}
      onClick={() => run('quote')} className="min-h-11 rounded border px-4 disabled:opacity-50">返金条件を確認する</button>
    {message && <p role="alert">{message}</p>}
    {review && <div className="space-y-3 border-t pt-4">
      <p role="status">{subjectWaiting ? '主人公の本人確認を終えると、未贈呈のままこの注文の返金を進められます。'
        : subjectUnavailable ? 'この注文は主人公を個別に確認してください。' : states[review.status]}</p>
      {review.maximum !== undefined && (subjectWaiting || subjectUnavailable) && <p>条件上の返金対象額 {yen(review.maximum)}</p>}
      {subjectWaiting && <fieldset disabled={busy} className="space-y-3 rounded border p-3">
        <legend>未贈呈ギフトの主人公確認</legend>
        <label className="block">照合方法<select className="ml-2 rounded border p-2" value={subjectMethod}
          onChange={event => { setSubjectMethod(event.target.value); setSubjectMatch(null); }}>
          <option value="email">認証済みの登録メール</option>
          <option value="tree">購入者の家系図にある既存の人物</option>
        </select></label>
        {useTree ? <>
          <p>購入者に確認した生年月日と、注文の贈り先氏名を購入者本人が管理する家系図で照合します。</p>
          {!intake && <p>照合する前に上の「申出日時を記録する」で申し出た日時を保存してください。</p>}
          <label className="block">確認した主人公の生年月日
            <input type="date" className="ml-2 rounded border p-2" value={subjectBirthDate}
              onChange={event => { setSubjectBirthDate(event.target.value); setSubjectMatch(null); }} />
          </label>
        </> : <label className="block">主人公の登録メール
          <input type="email" autoComplete="off" className="ml-2 rounded border p-2" value={subjectEmail}
            onChange={event => { setSubjectEmail(event.target.value); setSubjectMatch(null); }} />
        </label>}
        <button type="button" disabled={useTree ? !intake || !subjectBirthDate : !subjectEmail.trim()}
          onClick={() => run('lookup_subject')}>主人公を照合する</button>
        {subjectMatch && <>
          <p role="status">照合結果 {subjectMatch.name}</p>
          <label className="block">本人確認の方法・照合記録
            <textarea className="mt-1 block w-full rounded border p-2" maxLength={1000}
              value={subjectNote} onChange={event => setSubjectNote(event.target.value)} />
          </label>
          <button type="button" disabled={subjectNote.trim().length < 8} onClick={() => run('confirm_subject')}>
            主人公の確認を記録する
          </button>
        </>}
      </fieldset>}
      {review.subject?.status === 'confirmed' && <p role="status">主人公確認済み {review.subject.name}</p>}
      {review.deadline && <p>保証の期限 {new Date(review.deadline).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })}</p>}
      {review.maximum !== undefined && !subjectWaiting && !subjectUnavailable && <p>返金対象額 {yen(review.maximum)}</p>}
      {!subjectWaiting && !subjectUnavailable && ['eligible', 'approved', 'pending'].includes(review.status) && <>
        <label className="block">返金する額（円）<input type="number" min="1" max={review.maximum || review.amount}
          readOnly={review.status !== 'eligible' || draft.scope === 'book'} value={amount}
          onChange={event => setAmount(event.target.value)} className="ml-2 rounded border p-2" /></label>
        <button type="button" disabled={busy || draft.note.trim().length < 8 || Number(amount) < 1}
          onClick={() => run('refund')} className="min-h-11 rounded bg-[#315a49] px-4 text-white disabled:opacity-50">
          {review.status === 'eligible' ? 'Stripeで返金する' : 'Stripeの処理状況を確認する'}
        </button>
      </>}
    </div>}
  </section>;
}
