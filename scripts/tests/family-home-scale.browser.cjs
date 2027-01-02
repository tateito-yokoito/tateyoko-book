const {build}=require(process.cwd()+'/node_modules/esbuild')
const {chromium}=require(process.env.QA_PLAYWRIGHT_PATH || 'playwright')
const assert=require('assert/strict')
const {setup,measure}=require(process.cwd()+'/scripts/tests/family-home-fast.cjs')
// Optional anonymized topology only. Default fixture contains no customer data.
const graph=process.env.QA_FAMILY_GRAPH ? require(process.env.QA_FAMILY_GRAPH) : {
  nodes:Array.from({length:146},(_,i)=>[i%2+1,0]),
  edges:Array.from({length:145},(_,i)=>[Math.floor(i/2)+1,i+2,0])
}
assert.equal(graph.nodes.length,146)
const entry=`
import React from 'react';import {createRoot} from 'react-dom/client'
import App from './src/FamilyPlaceApp.jsx'
createRoot(document.querySelector('div')).render(<App/>)
`
const shim=`
window.begin=performance.now();const {home,tree,links,fail}=window.testData
const user={id:'me',user_metadata:{}}
const ok=data=>({data,error:null})
let retries=fail
window.ops=[]
module.exports={ensureProfileExists:async()=>({name:'テスト'}),supabaseClient:{
auth:{getSession:async()=>ok({session:{user}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
rpc:async(name,args)=>{
 window.ops.push(name)
 if(['family_home_roster','read_family_tree_people','list_family_household_picker_registered_people'].includes(name))await window.measureDB(name)
 if(name==='list_family_household_picker_registered_people'&&retries-->0)return {error:{code:'57014',message:'canceling statement due to statement timeout'}}
 if(name==='family_home_growth')await new Promise(r=>setTimeout(r,4000))
 return ok(({family_place_access_allowed:true,list_family_household_picker_registered_people:[{id:home[0].family_id,can_manage:true,registered_person_count:home.length}],family_home_roster:home,read_family_tree_people:tree})[name]||[])
},
from:name=>{let start=0,end=999;let query=new Proxy({}, {get:(_,k)=>k==='range'?(a,b)=>{start=a;end=b;return query}:k==='then'?resolve=>resolve(ok(({user_person_links:[{person_id:home[0].id}],family_person_relations:links.slice(start,end+1)})[name]||[])):()=>query});return query}
}}
`
;(async()=>{
 const files=(await build({stdin:{resolveDir:process.cwd(),loader:'jsx',contents:entry},plugins:[{name:'fixture',setup(b){b.onResolve({filter:/\/App\.jsx$/},()=>({path:'mock.cjs',namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:shim,loader:'js'}))}}],define:{'import.meta.env':JSON.stringify({VITE_FAMILY_SHARING_ENABLED:'true',VITE_SUPABASE_URL:'https://example.invalid',VITE_SUPABASE_ANON_KEY:'mock'}),'process.env.NODE_ENV':'"production"'},external:['/previews/*','/assets/*'],outdir:'qa',loader:{'.svg':'dataurl','.png':'dataurl','.woff2':'dataurl'},bundle:true,write:false})).outputFiles
 const db=await setup()
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
 for(const n of [146,500,800]){
 const {home,tree}=await measure(db,n)
 for(let i=0;i<n;i++)for(const list of [home,tree])list[i].gender=graph.nodes[i%146][0]===1?'male':'female'
 const edges=graph.edges.slice()
 for(let i=147;i<=n;i++){edges.push([Math.floor(i/2),i,0]);if(i%2===0)edges.push([Math.floor(i/2)+1,i,0])}
 const links=edges.map(([a,b,t],i)=>({id:String(i),family_id:home[0].family_id,person_a_id:home[a-1].id,person_b_id:home[b-1].id,relation_type:t===1?'spouse':'parent_child',parentage_kind:t===2?'adoptive':t===3?'unconfirmed':null}))
 for(const mobile of [true,false]){
 const p=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:900},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'})
 p.setDefaultTimeout(10000)
 p.on('pageerror',e=>console.log('PAGE',e.message,e.stack?.slice(0,300)))
 await p.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width,initial-scale=1"><div></div>'}):r.abort())
 await p.exposeFunction('measureDB',async name=>{assert(['family_home_roster','read_family_tree_people','list_family_household_picker_registered_people'].includes(name));await db.query('select * from '+name+'('+(name.startsWith('list')?'':"'"+home[0].family_id+"'")+')')})
 await p.goto('https://example.invalid/app')
 await p.evaluate(d=>window.testData=d,{home,tree,links,fail:0})
 const start=async()=>{for(const f of files)if(f.path.endsWith('.css'))await p.addStyleTag({content:f.text});await p.addScriptTag({content:files.find(f=>f.path.endsWith('.js')).text})}
 try{
 await start()
 const btn=p.locator('.fhg-tree-link')
 await btn.waitFor()
 assert.equal(await p.evaluate(()=>ops.includes('read_family_tree_people')),false)
 let t=await p.evaluate(()=>performance.now())
 await (mobile?btn.tap():btn.click())
 await p.locator('.ft-page [data-person-id]').first().waitFor()
 await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
 console.log(n,mobile?'mobile':'desktop','home',Math.round(t-await p.evaluate(()=>window.begin)),'tree',Math.round(await p.evaluate(()=>performance.now())-t),'nodes',await p.locator('.ft-page [data-person-id]').count())
 await p.locator('.ft-view-controls summary').click()
 let begin=await p.evaluate(()=>performance.now())
 await p.locator('.ft-view-options button').nth(2).click()
 await p.waitForFunction(n=>document.querySelectorAll('.ft-page .ft-node[data-person-id]').length===n,n)
 console.log('whole',n,Math.round(await p.evaluate(()=>performance.now())-begin))
 assert.equal(await p.locator('.ft-page .ft-node[data-person-id]').evaluateAll(nodes=>new Set(nodes.map(n=>n.dataset.personId)).size),n)
 if(n===146){
   await p.evaluate(()=>window.dispatchEvent(new Event('beforeprint')))
   assert.equal(await p.locator('.ft-print-person').count(),146)
   await p.evaluate(()=>window.dispatchEvent(new Event('afterprint')))
 }
 await p.locator('.ft-view-controls summary').click()
 await p.locator('.ft-view-options button').first().click()
 await p.locator('.ft-node.is-center .ft-node-main').click()
 await p.locator('[role=dialog]').first().waitFor()
 if(n===146&&mobile){
 await p.reload();await p.evaluate(d=>window.testData=d,{home,tree,links,fail:2});await start()
 await p.getByText('もう一度読み込む').waitFor()
 assert(!(await p.locator('body').innerText()).includes('statement timeout'))
 await p.getByText('もう一度読み込む').tap()
 await btn.waitFor();console.log('retry OK')
 }
 }catch(e){console.log((await p.locator('body').innerText()).slice(0,170),await p.evaluate(()=>window.ops?.slice(0,20)));throw e}
 await p.close()
 }}
 }finally{await browser.close();await db.close()}
})().catch(e=>{console.error(String(e).slice(0,550));process.exit(1)})
