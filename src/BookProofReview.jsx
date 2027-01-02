import React, {useEffect, useRef, useState} from "react";
import {MessageCircle, StickyNote, X} from "lucide-react";
import "./book-proof-review.css";

const choices = {
  text: ["文章の手直し", "「〇〇」を「△△」に。〇〇のくだりをもう少し詳しく。"],
  omit: ["掲載を控えたい", "この話全体を載せないでください。〇〇の部分だけ省いてください。"],
  other: ["その他", "気になる箇所と、どうしてほしいかをお書きください。"]
};

function useProof(client, pid) {
  const [review, setReview] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  async function run(cmd="read", payload={}) {
    if (locked.current) return false;
    locked.current=true;
    setBusy(true);
    setError("");
    try {
      const request = action => client.rpc("book_proof_review", {pid,cmd:action,rev:review?.revision??null,payload});
      const {data,error} = await request(cmd);
      if (error?.message?.includes("review_changed")) {
        const fresh = await request("read");
        if (!fresh.error) setReview(fresh.data);
        setError("別の操作で内容が変わりました。最新の送信内容を確認してください。");
        return false;
      }
      if (error || !data) throw Error();
      setReview(data);
      return !data.locked;
    } catch {
      setError("通信できませんでした。送信状況を確認してから再度お試しください。");
      return false;
    } finally {
      locked.current=false;
      setBusy(false);
    }
  }
  useEffect(()=>{void run()},[client,pid]);
  return {review,error,busy,run,setError};
}

function Dialog({title, close, busy, children}) {
  const ref=useRef(null);
  useEffect(()=>{
    const el=ref.current;
    el.showModal();
    return ()=>el.close();
  },[]);
  return <dialog ref={ref} aria-label={title} className="proof-dialog proof-ui"
    onCancel={e=>{e.preventDefault();if(!busy)close()}} onKeyDown={e=>e.stopPropagation()}>
    <div className="proof-line"><strong>{title}</strong>
      <button type="button" aria-label="閉じる" disabled={busy} onClick={close}><X size={20}/></button></div>
    {children}
  </dialog>;
}

function Snapshot({snap}) {
  return <><strong>{snap.page}ページ　{snap.title}</strong>
    <details><summary>このページの原稿を見る</summary><p>{snap.text}</p></details></>;
}

function Sent({item}) {
  return <div className="proof-item"><Snapshot snap={item.snapshot}/>
    <div>{item.tags.map(t=>choices[t][0]).join(" ・ ")}　{item.resolved?"対応済み":"未対応"}</div>
    <p>{item.body}</p></div>;
}

function Form({entry,review,run,busy,close,error}) {
  const {item,snapshot}=entry;
  const [tags,setTags]=useState(item?.tags||[]);
  const [body,setBody]=useState(item?.body||"");
  const [cancel,setCancel]=useState(false);
  const conflict=entry.revision!==review.revision;
  const placeholder=tags.map(t=>choices[t][1]).join("\n");
  async function submit(action){
    if(await run(action,{id:item?.id,snapshot,tags,body:body.trim()}))close();
  }
  return <Dialog title={item?"送信済み":"このページにコメント"} close={close} busy={busy}>
    <Snapshot snap={snapshot}/>
    {cancel?<><p>このコメントを取り消しますか？</p>
      <div className="proof-line"><button disabled={busy} onClick={()=>setCancel(false)}>戻る</button>
      <button disabled={busy||conflict} className="proof-main" onClick={()=>submit("cancel")}>取り消す</button></div></>:
      <><div className="proof-options">{Object.entries(choices).map(([key,[label]])=>
        <button type="button" key={key} disabled={busy} aria-pressed={tags.includes(key)}
          onClick={()=>setTags(tags.includes(key)?tags.filter(t=>t!==key):[...tags,key])}>{label}</button>)}</div>
      <label>コメント（必須）
        <textarea required maxLength={2000} rows={Math.max(4,tags.length*3)} disabled={busy||!tags.length}
          value={body} onChange={e=>setBody(e.target.value)} placeholder={placeholder||"上の項目を選んでください（複数選択可）"}/>
      </label>
      <div className="proof-line">
        {item&&<button disabled={busy||conflict} onClick={()=>setCancel(true)}>送信を取り消す</button>}
        <button className="proof-main" disabled={busy||conflict||!tags.length||!body.trim()}
          onClick={()=>submit(item?"edit":"send")}>{busy?"送信中…":item?"変更を送る":"コメントを送る"}</button>
      </div></>}
    {error&&<p role="alert">{error}</p>}
  </Dialog>;
}

export function ProofBar({client,pid,pages,stories,last,desktop,first}) {
  const {review,error,busy,run,setError}=useProof(client,pid);
  const [entry,setEntry]=useState(null);
  const [list,setList]=useState(false);
  const [finish,setFinish]=useState(false);
  const close=()=>{setList(false);setFinish(false);setEntry(null);setError("")};
  if (!review) return error?<div className="proof-ui"><button onClick={()=>run()}>原稿確認を再読み込み</button></div>:null;
  if (!review.enabled) return null;
  const {comments,notes,finished}=review;
  const open=(snapshot,item)=>{setError("");setEntry({snapshot,item,revision:review.revision})};
  const targets=pages.map(page=>{
    const story=stories.find(s=>s.id===page.storyId);
    const snapshot={page:page.pageNumber,title:story?.question||page.title||page.themeLabel||"紙面",
      storyId:String(page.storyId||""),text:page.proofText,
      photos:(page.photoPage?.figures||[]).map(f=>String(f.photo?.id||""))};
    const item=comments.find(c=>Object.keys(snapshot).every(k=>JSON.stringify(snapshot[k])===JSON.stringify(c.snapshot[k])));
    return {snapshot,item};
  });
  return <div className="proof-ui">
    {!finished&&<div className="proof-pages">
      {desktop&&first===1&&<span/>}
      {targets.map(({snapshot,item})=><div key={snapshot.page}>
        {notes[snapshot.page]&&<details><summary><StickyNote size={15}/>ご確認ください</summary>{notes[snapshot.page]}</details>}
        <button onClick={()=>open(snapshot,item)}><MessageCircle size={16}/>{snapshot.page}頁　{item?"送信済み":"このページにコメント"}</button>
      </div>)}
    </div>}
    <div className="proof-actions">
      {finished&&<span>原稿の確認を終えました</span>}
      {comments.length>0&&<button onClick={()=>setList(true)}>送信一覧（{comments.length}）</button>}
      {last&&!finished&&<button className="proof-main" onClick={()=>setFinish(true)}>原稿の確認を終える</button>}
    </div>
    {entry&&!finished?<Form {...{entry,review,run,busy,close,error}}/>:
    list?<Dialog title="送信一覧" close={close} busy={busy}>
      {comments.map(c=><div key={c.id}><Sent item={c}/>{!finished&&<button onClick={()=>open(c.snapshot,c)}>修正・取り消し</button>}</div>)}
    </Dialog>:finish&&!finished?<Dialog title="原稿の確認を終えますか？" close={close} busy={busy}>
      <p>送信済みのコメントは{comments.length}件です。確認を終えるとコメントの追加・変更はできません。印刷の注文は行われません。</p>
      <div className="proof-line"><button disabled={busy} onClick={close}>戻る</button>
        <button disabled={busy} className="proof-main" onClick={async()=>{if(await run("finish"))close()}}>確認を終える</button></div>
      {error&&<p role="alert">{error}</p>}
    </Dialog>:null}
  </div>;
}

function Desk({client,pid,close}) {
  const {review:r,error,busy,run}=useProof(client,pid);
  const [page,setPage]=useState("");
  const [body,setBody]=useState("");
  return <Dialog title="原稿チェック" busy={busy} close={close}>
    {error&&<p role="alert">{error}</p>}
    {r?.locked?<p>確定済みのBOOKです。</p>:r?.enabled===false?
      <button disabled={busy} onClick={()=>run("open")}>本人の紙面で原稿チェックを開始</button>:r?.enabled&&<>
      <div className="proof-line"><strong>{r.finished?"原稿の確認終了":"原稿の確認中"}　未対応 {r.comments.filter(c=>!c.resolved).length}件</strong>
        <button disabled={busy} onClick={()=>run()}>更新</button></div>
      {!r.finished&&<details><summary>本人への付箋（ページ指定）</summary>
        <p>改ページ後は付箋の位置を再確認してください。変更の希望がない場合、回答は不要です。</p>
        {Object.entries(r.notes).map(([n,note])=><button key={n} onClick={()=>{setPage(n);setBody(note)}}>{n}ページ　{note}</button>)}
        <input type="number" min="1" max="9999" aria-label="ページ番号" placeholder="ページ番号" value={page}
          onChange={e=>{setPage(e.target.value);setBody(r.notes[e.target.value]||"")}}/>
        <textarea aria-label="付箋の内容" value={body} maxLength={500} onChange={e=>setBody(e.target.value)}/>
        <button disabled={busy||!/^\d{1,4}$/.test(page)||page.startsWith("0")||(!body.trim()&&!r.notes[page])}
          onClick={async()=>{if(await run("note",{page:Number(page),body})){setPage("");setBody("")}}}>{body.trim()||!r.notes[page]?"付箋を保存":"付箋を外す"}</button>
      </details>}
      {!r.comments.length&&<p>コメントはありません。</p>}
      {r.comments.map(c=><div key={c.id}><Sent item={c}/>
        <button disabled={busy} onClick={()=>run("resolve",{id:c.id})}>{c.resolved?"未対応に戻す":"対応済みにする"}</button></div>)}
    </>}
  </Dialog>;
}

export function ProofDeskEntry({client,pid}) {
  const [open,setOpen]=useState(false);
  return <><button type="button" className="studio-action m-1" onClick={()=>setOpen(true)}>原稿チェック</button>
    {open&&<Desk key={pid} client={client} pid={pid} close={()=>setOpen(false)}/>}</>;
}
