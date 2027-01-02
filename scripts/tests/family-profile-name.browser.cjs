const {build}=require(process.cwd()+'/node_modules/esbuild')
const {chromium}=require(process.env.QA_PLAYWRIGHT_PATH || 'playwright')
const assert=require('node:assert/strict')
;(async()=>{
const {outputFiles}=await build({stdin:{resolveDir:process.cwd(),loader:'jsx',contents:`
import React from 'react'
import {createRoot} from 'react-dom/client'
import FamilyProfileEditor from './src/FamilyProfileEditor.jsx'
const person={id:'p',family_id:'group',family_name:'山田',given_name:'次郎',family_name_kana:'やまだ',given_name_kana:'じろう'}
let draft=null,rev=0
const client={rpc:async(name,args)=>{
  if(name==='family_profile_editor') return {data:{person:{...person},base:1,draft,manage:true,manage_details:true}}
  if(name==='write_family_profile_draft'){
    await new Promise(resolve=>setTimeout(resolve,60))
    draft={patch:args.input_patch,base:1,revision:++rev}
    window.saved=draft.patch
    return {data:rev}
  }
  if(name==='commit_family_profile_draft'){
    if(window.needsReview) {
      draft=null
      return {data:{applied:[],pending:['given_name']}}
    }
    const applied=Object.keys(draft.patch)
    Object.assign(person,draft.patch)
    draft=null
    return {data:{applied,pending:[]}}
  }
  if(name==='get_family_profile_portrait')return {data:{mode:'family',proposals:[],history:[],candidates:[]}}
  return {data:[]}
}}
const root=createRoot(document.querySelector('main'))
window.mount=(key)=>root.render(<FamilyProfileEditor key={key} person={person} people={[person]} client={client} userId="user" onSaved={()=>{}}/>)
window.mount(0)
`},jsx:'automatic',bundle:true,write:false,platform:'browser',loader:{'.css':'empty','.wasm':'empty'},define:{'import.meta.env':'{}','process.env.NODE_ENV':'"production"'}})
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,timeout:90000})
try{
const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
p.setDefaultTimeout(15000)
p.on('pageerror',e=>console.log(e.stack))
await p.route("**/*",r=>r.abort())
await p.setContent('<meta name="viewport" content="width=device-width"><main></main>')
await p.addScriptTag({content:outputFiles[0].text})
const last=p.getByLabel('姓',{exact:true}),first=p.getByLabel('名',{exact:true})
await last.fill(''); await last.pressSequentially('たなか')
await last.fill('田中');await first.fill('');await first.focus()
const c=await p.context().newCDPSession(p)
for(const text of ['い','いち','いちろう','一郎']) await c.send('Input.imeSetComposition',{text,selectionStart:text.length,selectionEnd:text.length})
await c.send('Input.insertText',{text:'一郎'})
await last.focus()
await p.waitForFunction(()=>window.saved?.given_name==='一郎')
assert.deepEqual(await p.evaluate(()=>window.saved),{family_name:'田中',given_name:'一郎'})
await p.evaluate(()=>window.mount(1))
await p.getByText('下書き保存済み').waitFor()
assert.equal(await last.inputValue(),'田中'); assert.equal(await first.inputValue(),'一郎')
await p.getByText('保存する',{exact:true}).first().click()
await p.getByText(/保存済み：/).waitFor()
assert.equal(await first.inputValue(),'一郎')
assert.equal(await last.inputValue(),'田中')
// A keyboard replaces existing kanji at compositionend without another input event.
// A later draft render must not revert the DOM to the previous name.
await first.focus()
await first.evaluate(input=>{
  input.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}))
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'太郎')
  input.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'太郎'}))
})
await last.fill('山本')
await p.getByText('下書き保存済み').waitFor()
assert.equal(await first.inputValue(),'太郎')
assert.equal(await p.evaluate(()=>window.saved.given_name),'太郎')
assert.equal(await p.getByLabel('名のふりがな',{exact:true}).inputValue(),'じろう')
await p.getByText('保存する',{exact:true}).first().click()
await p.getByText(/保存済み：/).waitFor()
assert.equal(await first.inputValue(),'太郎')
await p.evaluate(()=>window.needsReview=true)
await first.fill('三郎')
await p.getByText('保存する',{exact:true}).first().click()
await p.getByText(/承認待ち.*三郎/).waitFor()
assert.equal(await first.inputValue(),'太郎')
console.log('composition, immediate save and pending review passed')
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
