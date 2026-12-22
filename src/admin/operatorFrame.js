export function frameClient(){
 if(window.parent===window||window.frameElement?.name!=='operator-workspace')return null
 const client=window.frameElement.operatorClient
 if(!client)throw Error('代行セッションを開き直してください')
 // Keep the operator's drafts, onboarding and reading position out of both accounts.
 for(const key of ['localStorage','sessionStorage']){
  const map=new Map()
  Object.defineProperty(window,key,{value:{getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k),key:i=>[...map.keys()][i],get length(){return map.size},clear:()=>map.clear()}})
 }
 if(!client.assisted){
  const disableMic=()=>{
   for(const button of document.querySelectorAll('button:not(:disabled)')){
    if(!/^(声で語る|話して答える|録音を始める|録音する|録音を追加|声を追加|声で答える|声で追加|録音を開始|録音し直す)$/.test((button.getAttribute('aria-label')||button.textContent).trim()))continue
    button.disabled=true
    button.title=client.operator==='support'?'対面収録を開始すると録音できます':'このモードでは録音できません'
   }
  }
  new MutationObserver(disableMic).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled']})
 }
 if(client.operator==='view'){
  const lock=()=>{
   for(const node of document.querySelectorAll('input:not([type=search]):not([type=range]),textarea')){
    if(node.placeholder?.match(/検索|探す/))continue
    if(node.matches('textarea,input[type=text],input:not([type])'))node.readOnly=true
    else node.disabled=true
   }
  }
  new MutationObserver(lock).observe(document.documentElement,{childList:true,subtree:true})
 }
 document.addEventListener('click',event=>{
  const link=event.target.closest?.('a[href]')
  if(link&&(link.origin!==location.origin||link.pathname!=='/app')){event.preventDefault();event.stopPropagation()}
  if(client.operator==='view'&&event.target.closest?.('button')?.textContent.trim().match(/^(保存|削除|登録|変更を保存|送信|確定|編集する|公開する|追加する|写真を添える|語る・足す)/)){event.preventDefault();event.stopPropagation()}
 },true)
 return client
}
