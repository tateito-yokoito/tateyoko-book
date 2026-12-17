import { useEffect, useState } from 'react';
import { ChevronLeft, RefreshCw } from 'lucide-react';

const tabs = ['ダッシュボード','利用到達状況','家系図別の利用状況'];
const labels = {
  trees:'家系図作成', people:'人物登録', books:'有償BOOK購入', production_started:'BOOK制作開始', completed:'BOOK完成',
  story_saved:'語り保存', story_added:'初めて保存を計測した語り', record_saved:'写真・動画保存', timeline_saved:'年表の出来事を保存', story_opened:'語り閲覧', voice_played:'肉声再生',
  photo_opened:'写真閲覧', video_opened:'動画再生', photo:'写真追加', video:'動画追加',
  tree_opened:'家系図を開く', book_entry:'BOOK購入導線', trial_started:'無料3問開始',
  trial_completed:'無料3問完了', joined:'家族参加', invited:'招待',
};
const panel = 'rounded-2xl border border-slate-200 bg-white p-5';
const input = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800';
const button = input + ' hover:bg-slate-50';
const format = value => value == null ? '—' : new Intl.NumberFormat('ja-JP').format(value);
const rate = (n,d) => d > 0 ? `${(n/d*100).toFixed(1)}%` : '—';
const dayJst = value => new Intl.DateTimeFormat('sv-SE',{ timeZone:'Asia/Tokyo' }).format(new Date(value));
const offsetDay = (date,n) => new Date(Date.parse(date+'T00:00:00Z') + n*86400000).toISOString().slice(0,10);
const storageRate = row => row.quota_bytes ? row.used_bytes/row.quota_bytes : 0;
const bookStatus = row => {
  if (row.completed) return '完成済み';
  if (row.production_started) return '制作中';
  return row.paid ? '購入済み' : '未購入';
};

function RegistrationSummary({ client, revision }) {
  const [summary, setSummary] = useState(null);
  useEffect(() => {
    let active = true;
    void client.rpc('family_self_registration_summary').then(({data,error}) => {
      if (active) setSummary(error ? { failed:true } : data);
    });
    return () => { active = false; };
  }, [client, revision]);
  return <section className={panel}>
    <h3 className="font-semibold text-slate-900">認証後の本人登録</h3>
    <p className="mt-2 text-sm text-slate-600">計測開始以降に初回入力フォームを開いたアカウントの累計です。24時間以上の未完了は、最後にフォームを開いた時刻から数えます。</p>
    {!summary ? <p className="mt-3 text-sm" role="status">本人登録を集計中…</p> :
      summary.failed ? <p className="mt-3 text-sm" role="alert">本人登録の状況を読み込めませんでした。</p> :
      <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        {[
          ['フォームを開いた',summary.opened], ['登録完了',summary.completed],
          ['入力未完了',summary.pending], ['うち24時間以上',summary.pending_over_24h],
        ].map(([label,count]) => <div key={label}>
          <dt className="text-slate-600">{label}</dt>
          <dd className="mt-1 font-semibold tabular-nums">{format(count)}件</dd>
        </div>)}
      </dl>}
  </section>;
}

function Dashboard({ data, from, through, covered, grain, setGrain }) {
  const m = data.metrics;
  const today = data.through;
  const fullComparison = dayJst(data.startedAt)<offsetDay(today,-59);
  const hasData = dayJst(data.startedAt)<=today;
  const metrics = [
    ['累計家系図数',m.total,m.priorTotal,'家系図'],
    ['新規家系図数（30日）',m.new,m.priorNew,'家系図'],
    ['アクティブ家系図数（30日）',hasData ? m.active : null,fullComparison ? m.priorActive : null,'家系図'],
    ['複数人参加家系図数',m.joined,m.priorJoined,'家系図'],
    ['複数人利用家系図数（30日）',hasData ? m.shared : null,fullComparison ? m.priorShared : null,'家系図'],
    ['BOOK有償購入家系図数・率',m.paid,m.priorPaid,`家系図 / ${rate(m.paid,m.total)}`,rate(m.priorPaid,m.priorTotal)],
  ];
  const previousWindowCovered = from && dayJst(data.startedAt)<offsetDay(from, -Math.round((Date.parse(through)-Date.parse(from))/86400000)-1);
  const trendTotals = new Map();
  for (const row of data.trends) {
    if (!trendTotals.has(row.kind)) trendTotals.set(row.kind,[]);
    trendTotals.get(row.kind).push(row);
  }
  const trendCount = key => (trendTotals.get(key) || []).reduce((sum,row) => sum+row.count,0);
  const [series, setSeries] = useState('trees');
  return <>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {metrics.map(([label,value,previous,unit,priorRate]) => <div className={panel} key={label}>
        <h3 className="text-sm font-medium text-slate-600">{label}</h3>
        <p className="mt-3 text-3xl font-semibold tabular-nums text-slate-900">{format(value)} <span className="text-sm font-normal text-slate-500">{unit}</span></p>
        <p className="mt-2 text-xs text-slate-500">{previous == null ? '前期間は未計測' : `前30日比 ${value-previous>=0 ? '+' : ''}${value-previous}件${priorRate ? `（前回 ${priorRate}）` : ''}`}</p>
      </div>)}
    </div>
    <div className={panel}>
      <h3 className="font-semibold text-slate-900">選択期間の利用</h3>
      <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2 xl:grid-cols-4">
        {[
          ['新規家系図',m.periodNew,m.previousNew],
          ['アクティブ家系図',hasData ? m.periodActive : null,previousWindowCovered ? m.previousActive : null],
          ['複数人利用家系図',hasData ? m.periodShared : null,previousWindowCovered ? m.previousShared : null],
          ['有償購入家系図',m.periodPaid,m.previousPeriodPaid],
        ].map(([label,value,prior]) => <div key={label}>
          <dt className="text-slate-600">{label}</dt><dd className="mt-1 font-semibold">{format(value)} {from && prior != null && value != null &&
            <span className="font-normal text-slate-500">前期間 {format(prior)}件</span>}</dd>
        </div>)}
      </dl>
    </div>
    <div className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold text-slate-900">利用の推移</h3>
        <div className="flex flex-wrap gap-2">
          <select aria-label="推移の指標" className={input} value={series} onChange={e=>setSeries(e.target.value)}>
            {['trees','books','story_added','story_saved','photo','video','story_opened','voice_played','photo_opened','video_opened','tree_opened','book_entry'].map(kind=><option key={kind} value={kind}>{labels[kind]}</option>)}
          </select>
          <select aria-label="推移の単位" className={input} value={grain} onChange={e=>setGrain(e.target.value)}>
            <option value="day">日別</option><option value="week">週別</option><option value="month">月別</option>
          </select>
        </div>
      </div>
      <Trend points={trendTotals.get(series) || []} label={labels[series]} grain={grain}
        from={from || data.firstTree} through={through} coverage={['trees','books','photo','video'].includes(series) ? null : dayJst(data.startedAt)}/>
      <p className="mt-4 text-sm leading-6 text-slate-600">登録アカウント {format(data.accounts)}　人物 {format(data.rows.reduce((n,r)=>n+r.people,0))}　招待した家系図 {format(data.rows.filter(r=>r.invited).length)}<br/>
        初めて保存を計測した語り {hasData ? format(trendCount('story_added')) : '未計測'}　写真追加 {format(trendCount('photo'))}　動画追加 {format(trendCount('video'))}　語り閲覧 {hasData ? format(trendCount('story_opened')) : '未計測'}　肉声再生 {hasData ? format(trendCount('voice_played')) : '未計測'}
        {!covered && '（行動は計測開始以降）'}</p>
    </div>
  </>;
}

function Trend({ points, label, grain, from, through, coverage }) {
  if (!from || (coverage && through < coverage)) return <p className="my-8 text-sm text-slate-500">この期間の計測データはありません。</p>;
  const start = coverage && coverage>from ? coverage : from;
  const alignedStart = grain==='month' ? start.slice(0,7)+'-01' : grain==='week'
    ? offsetDay(start, -(new Date(start+'T00:00:00Z').getUTCDay()+6)%7) : start;
  const counts = new Map(points.map(point=>[point.day,point.count]));
  const buckets = [];
  for (let date=alignedStart; date<=through;) {
    buckets.push({ day:date, count:counts.get(date) || 0 });
    date = grain==='month' ? offsetDay(date,32).slice(0,7)+'-01' : offsetDay(date,grain==='week' ? 7 : 1);
  }
  const maximum = buckets.reduce((max,row)=>Math.max(max,row.count),1);
  return <div className="mt-6 overflow-x-auto" aria-label={label + 'の推移'}>
    <ol className="flex min-w-max gap-2 border-b border-slate-200 pb-2">
      {buckets.map(row=><li key={row.day} className="grid w-11 items-end text-center text-xs text-slate-500" title={`${row.day} ${row.count}件`}>
        <span className="font-medium tabular-nums">{row.count}</span>
        <span className="mx-auto block w-6 rounded-t bg-emerald-700" style={{ height:Math.max(1,118*row.count/maximum) }}/>
        <span>{row.day.slice(5)}</span>
      </li>)}
    </ol>
  </div>;
}

function Reach({ data, from, covered }) {
  const cohort = data.rows.filter(r=>!from || r.created>=from);
  const measured = dayJst(data.startedAt)<=data.through;
  const stages = [
    ['家系図を作成',()=>true],
    ['自分以外の人物を登録',r=>r.people>1],
    ['初回の記録・語りを保存',r=>r.last_record],
    ['無料3問の回答を開始',r=>r.trial_started],
    ['無料3問の回答を完了',r=>r.trial_completed],
    ['家族を招待',r=>r.invited],
    ['家族が参加',r=>r.participants>1],
    ['家族の記録を閲覧・再生',r=>r.received,true],
    ['複数人が記録を追加',r=>r.contributors>1,true],
  ];
  const books = [
    ['BOOKを有償購入',r=>r.paid],
    ['BOOKの制作を開始',r=>r.production_started],
    ['BOOKを完成',r=>r.completed],
    ['BOOK完成後に継続利用',r=>r.continued,true],
  ];
  const rows = items => items.map(([title,condition,eventOnly]) => {
    const n = cohort.filter(condition).length;
    return <li key={title} className="grid grid-cols-[minmax(0,1fr)_4.5rem_5rem] gap-4 border-t border-slate-100 py-3 text-sm">
      <span>{title}{eventOnly && !covered && <small className="ml-2 text-slate-500">計測開始以降</small>}</span>
      <strong className="text-right tabular-nums">{eventOnly && !measured ? '未計測' : `${n}家系図`}</strong>
      <span className="text-right tabular-nums">{eventOnly && !measured ? '—' : rate(n,cohort.length)}</span>
    </li>;
  });
  return <>
    <div className={panel}>
      <h3 className="font-semibold">利用の深まり</h3>
      <p className="my-3 text-sm text-slate-600">{from ? '選択期間に作成された' : '全'}家系図 {cohort.length}件が対象。順番にかかわらず各行動の到達状況を表示します。無料3問は家系図に引き継がれた回答が対象です。</p>
      <ul>{rows(stages)}</ul>
    </div>
    <div className={panel}>
      <h3 className="mb-3 font-semibold">BOOKの購入・完成</h3>
      <ul>{rows(books)}</ul>
    </div>
    <div className={panel}>
      <h3 className="font-semibold">再利用率</h3>
      <p className="my-3 text-sm text-slate-600">計測開始日の翌日以降に作成された家系図が対象です。最初の記録保存・閲覧・再生から所定の日数が経過した家系図のうち、別の日に再び利用があった割合です。</p>
      <div className="grid gap-3 sm:grid-cols-2">{[7,30].map(days=>{
        const row = data.retention.find(r=>r.days===days);
        return <div key={days} className="rounded-xl bg-slate-50 p-4 text-sm">{days}日以内 <strong className="ml-3 text-xl">{row ? rate(row.returned,row.eligible) : '観測待ち'}</strong>
          {row && <p className="mt-2 text-slate-500">{row.returned} / {row.eligible}家系図</p>}</div>;
      })}</div>
    </div>
  </>;
}

function Households({ data, onSelect }) {
  const [search,setSearch] = useState('');
  const [filter,setFilter] = useState('all');
  const query = search.normalize('NFKC').toLowerCase().trim();
  const covered = dayJst(data.startedAt)<offsetDay(data.through,-29);
  const rows = data.rows.filter(r=>{
    if (![r.name,r.owner].some(label=>(label || '').normalize('NFKC').toLowerCase().includes(query))) return false;
    switch (filter) {
      case 'first': return !r.last_record;
      case 'inactive': return covered && !r.active_people && r.created<=offsetDay(data.through,-30);
      case 'shared': return r.active_people>1;
      case 'paid': return Boolean(r.paid);
      case 'unpaid': return !r.paid;
      case 'continued': return r.continued;
      case 'storage': return storageRate(r)>=.8;
      default: return true;
    }
  });
  return <div className={panel}>
    <div className="mb-4 flex flex-wrap gap-2">
      <input type="search" aria-label="家系図名または登録者名" placeholder="家系図名・登録者名" value={search} className={input} onChange={e=>setSearch(e.target.value)}/>
      <select className={input} aria-label="家系図の絞り込み" value={filter} onChange={e=>setFilter(e.target.value)}>
        <option value="all">すべて</option><option value="first">記録の保存未確認</option>
        <option value="inactive" disabled={!covered}>利用停滞（30日）</option><option value="shared">複数人利用（30日）</option>
        <option value="paid">BOOK購入済み</option><option value="unpaid">BOOK未購入</option>
        <option value="continued">BOOK完成後に利用</option><option value="storage">容量80%以上</option>
      </select>
    </div>
    <div className="overflow-x-auto"><table className="w-full text-left text-sm">
      <thead className="bg-slate-50 text-slate-600"><tr>
        {['家系図・登録者','作成日','人物','参加 / 実利用30日','語り（家族アプリ）/ 写真 / 動画','最終利用','最終記録','BOOK','容量'].map(header=><th key={header} scope="col" className="whitespace-nowrap px-3 py-3">{header}</th>)}
      </tr></thead>
      <tbody>{rows.map(r=><tr className="border-b border-slate-100" key={r.id}>
        <td className="min-w-32 px-3 py-3"><button type="button" onClick={()=>onSelect(r.id)} className="text-left font-semibold text-emerald-800 hover:underline">{r.name || '名称未設定'}</button>
          <div className="text-xs text-slate-500">{r.owner}{r.excluded && '（集計除外）'}</div></td>
        <td className="whitespace-nowrap px-3">{r.created}</td><td className="px-3">{r.people}</td>
        <td className="whitespace-nowrap px-3">{r.participants} / {r.active_people || (covered ? '0' : '—')}</td>
        <td className="whitespace-nowrap px-3">{format(r.saved_family_stories)} / {r.photos} / {r.videos}</td>
        <td className="whitespace-nowrap px-3">{r.last_active || '—'}</td><td className="whitespace-nowrap px-3">{r.last_record || '—'}</td>
        <td className="whitespace-nowrap px-3">{bookStatus(r)}</td><td className="px-3">{rate(r.used_bytes,r.quota_bytes)}</td>
      </tr>)}</tbody>
    </table></div>
    {!rows.length && <p className="p-5 text-sm text-slate-500">該当する家系図がありません。</p>}
    <p className="mt-4 text-xs text-slate-500">語りは家族アプリに現存する記録の件数です。写真・動画は記録棚の保存件数です。ダッシュボードの保存・閲覧・再生は行動の件数です。</p>
  </div>;
}

function HouseholdDetail({ data, row, client, onAccount, onBook, onBack, onChanged }) {
  const [error,setError] = useState('');
  const [saving,setSaving] = useState(false);
  async function changeExclusion(kind,id,excluded) {
    setSaving(true); setError('');
    try {
      const result = await client.rpc('set_family_usage_exclusion', {
        input_kind:kind,input_subject:id,input_excluded:excluded,
      });
      if (result.error) throw result.error;
      onChanged();
    } catch { setError('集計対象を更新できませんでした。'); }
    finally { setSaving(false); }
  }
  return <div className={panel}>
    <button type="button" className="mb-3 inline-flex items-center gap-1 text-sm text-emerald-800" onClick={onBack}><ChevronLeft size={16}/>家系図一覧</button>
    <h3 className="text-xl font-semibold">{row.name || '名称未設定'}</h3>
    <p className="mt-2 text-sm text-slate-600">{row.owner}　作成 {row.created}　参加 {row.participants}人　BOOK {bookStatus(row)}</p>
    <div className="my-4 flex flex-wrap gap-2">
      {row.account_id && <button className={button} type="button" onClick={()=>onAccount(row.account_id)}>アカウント管理を開く</button>}
      {row.order_id && <button className={button} type="button" onClick={()=>onBook(row.order_id)}>BOOK進捗を開く</button>}
    </div>
    <div className="mb-5 flex flex-wrap gap-2">
      <button disabled={saving} type="button" className={button} onClick={()=>changeExclusion('family',row.id,!row.excluded_family)}>{row.excluded_family ? '家系図を集計に含める' : '家系図を集計から除外'}</button>
      {row.account_id && <button disabled={saving} type="button" className={button} onClick={()=>changeExclusion('account',row.account_id,!row.excluded_account)}>{row.excluded_account ? '登録者を集計に含める' : '登録者を集計から除外'}</button>}
      {row.order_id && <button disabled={saving} type="button" className={button} onClick={()=>changeExclusion('order',row.order_id,!row.excluded_order)}>{row.excluded_order ? '注文を集計に含める' : '注文を集計から除外'}</button>}
    </div>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    <h4 className="mb-2 font-semibold">利用履歴</h4>
    <ol>{data.history.map(item=><li key={item.day+':'+item.kind} className="grid grid-cols-[7rem_1fr_auto] gap-3 border-t border-slate-100 py-3 text-sm">
      <time dateTime={item.day} className="text-slate-500">{item.day}</time><span>{labels[item.kind] || item.kind}</span><span>{format(item.count)}件</span>
    </li>)}</ol>
  </div>;
}

export default function FamilyUsageMonitor({ client,onAccount,onBook }) {
  const today = dayJst(Date.now());
  const [tab,setTab] = useState(0);
  const [windowKey,setWindowKey] = useState('30');
  const [custom,setCustom] = useState({ from:offsetDay(today,-29),through:today });
  const [grain,setGrain] = useState('week');
  const [include,setInclude] = useState(false);
  const [selected,setSelected] = useState(null);
  const [revision,setRevision] = useState(0);
  const [state,setState] = useState({});
  const through = windowKey==='custom' ? custom.through : today;
  const from = windowKey==='custom' ? custom.from : windowKey==='all' ? null : offsetDay(today,1-Number(windowKey));
  const invalidWindow = !through || (windowKey==='custom' && (!from || from>through || through>today));
  const queryKey = JSON.stringify([selected,from,through,grain,include,revision]);
  useEffect(() => {
    if (invalidWindow) return;
    let current = true;
    void (async () => {
      try {
        const result = await client.rpc('family_usage_report',{
          input_from:selected ? null : from,input_through:selected ? today : through,
          input_grain:grain,input_include_excluded:selected ? true : include,input_family:selected,
        });
        if (result.error) throw result.error;
        if (current) setState({ data:result.data,key:queryKey });
      } catch { if (current) setState({ error:'利用状況を読み込めませんでした。',key:queryKey }); }
    })();
    return () => { current = false; };
  }, [client, queryKey, invalidWindow, selected, today, from, through, grain, include]);
  const data = state.key===queryKey ? state.data : null;
  const covered = from && data && dayJst(data.startedAt)<from;
  const selectedRow = data?.rows[0];
  return <section aria-label="家族アプリの利用状況" className="space-y-4">
    <div className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold text-slate-900">家族アプリの利用状況</h2>
        <button type="button" className={button} aria-label="利用状況を再読み込み" onClick={()=>setRevision(n=>n+1)}><RefreshCw size={16}/></button>
      </div>
      <nav aria-label="利用状況のメニュー" className="mt-4 flex flex-wrap gap-2">{tabs.map((title,index)=>
        <button type="button" key={title} aria-current={tab===index ? 'page' : undefined} onClick={()=>{setTab(index);setSelected(null);}}
          className={tab===index ? 'rounded-lg bg-emerald-900 px-3 py-2 text-sm text-white' : button}>{title}</button>)}</nav>
      {!selected && <div className="mt-4 flex flex-wrap items-center gap-2">
        <select aria-label="集計期間" className={input} value={windowKey} onChange={e=>setWindowKey(e.target.value)}>
          <option value="7">直近7日</option><option value="30">直近30日</option><option value="90">直近90日</option>
          <option value="all">全期間</option><option value="custom">期間指定</option>
        </select>
        {windowKey==='custom' && <>
          <input aria-label="開始日" type="date" max={through || today} className={input} value={custom.from} onChange={e=>setCustom({...custom,from:e.target.value})}/>
          <input aria-label="終了日" type="date" min={from || undefined} max={today} className={input} value={custom.through} onChange={e=>setCustom({...custom,through:e.target.value})}/>
        </>}
        <label className="ml-2 flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={include} onChange={e=>setInclude(e.target.checked)}/>除外対象も表示</label>
      </div>}
      {data && <p className="mt-4 text-xs leading-relaxed text-slate-600">
        行動の計測開始 {dayJst(data.startedAt)}（日本時間）。同じ人・同じ記録・同じ行動は1日1回。アクティブ利用は記録の保存・閲覧・再生が対象です。
        {!selected && !covered && ' 選択期間には未計測の日が含まれます。'}
      </p>}
    </div>
    {!selected && tab===0 && <RegistrationSummary client={client} revision={revision}/>}
    {invalidWindow ? <p role="alert">開始日と終了日を確認してください。</p> :
      state.key===queryKey && state.error ? <p role="alert" className="text-red-700">{state.error}</p> :
      !data ? <p role="status">利用状況を集計中…</p> :
      selected ? (selectedRow ? <HouseholdDetail data={data} row={selectedRow} client={client} onAccount={onAccount} onBook={onBook}
        onBack={()=>setSelected(null)} onChanged={()=>setRevision(n=>n+1)}/> : <p>家系図が見つかりませんでした。</p>) :
      tab===0 ? <Dashboard data={data} from={from} through={through} covered={covered} grain={grain} setGrain={setGrain}/> :
      tab===1 ? <Reach data={data} from={from} covered={covered}/> : <Households data={data} onSelect={setSelected}/>}
  </section>;
}
