import {useEffect,useState} from "react";

export default function BookCustomerConfirmation({client,bookId}) {
  const [status,setStatus]=useState(null);
  const [error,setError]=useState("");
  const [saving,setSaving]=useState(false);
  useEffect(()=>{
    let live=true;
    setStatus(null);setError("");
    client.rpc("book_customer_confirmation_status",{p:bookId,staff:true}).then(({data,error})=>{
      if(!live)return;
      if(error)setError("確認開始の状態を取得できませんでした。");
      else setStatus(data);
    }).catch(()=>{if(live)setError("確認開始の状態を取得できませんでした。");});
    return ()=>{live=false;};
  },[client,bookId]);

  async function start() {
    if(!window.confirm("対象BOOKに反映した語りを確認しましたか？ お客様のBOOKホームが収録内容の確認・追記に切り替わります。"))return;
    setSaving(true);setError("");
    try {
      const {data,error}=await client.rpc("book_customer_confirmation_status",{p:bookId,staff:true,start_confirmation:true});
      if(error || !data?.started_at)throw Error("Confirmation was not saved");
      setStatus(data);
    } catch {
      setError("確認を開始できませんでした。有効な制作権限と反映済みの語りを確認してください。");
    } finally {setSaving(false);}
  }

  return <div className="space-y-1">
    {status?.started_at ? <p role="status" className="text-sm">お客様確認を開始済み</p> : status && <>
      <button type="button" disabled={!status.can_start || saving}
        className="rounded-lg border border-[#a7bcb0] bg-white px-3 py-2 text-sm text-[#244a3b] disabled:opacity-50" onClick={start}>
        {saving ? "切替中…" : "お客様確認へ進む"}
      </button>
      {!status.can_start && <p className="text-sm">対象BOOKに収録できる語りを反映すると、確認を開始できます。</p>}
    </>}
    {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
  </div>;
}
