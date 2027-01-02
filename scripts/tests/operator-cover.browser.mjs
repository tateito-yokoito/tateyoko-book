import { createRequire } from 'node:module'
import { build } from 'esbuild'
import assert from 'node:assert/strict'
const { chromium } = createRequire(import.meta.url)(process.env.QA_PLAYWRIGHT_PATH || 'playwright')
const js = await build({stdin:{resolveDir:process.cwd(),loader:'jsx',contents:`
import React from 'react'
import {createRoot} from 'react-dom/client'
import {Scene_BookBuilder} from './src/App.jsx'
window.mount = (operator, initialStepIndex) => {
  window.signs = 0
  const q = { order:async()=>({data:[]}), select:()=>q, eq:()=>q, maybeSingle:async()=>({data:{title:'テスト',shipping_address:{recipient_name:'架空のお届け先'},cover_photo_path:'test.jpg'}}) }
  const client = { operator, from:()=>q, functions:{invoke:async()=>({data:{success:true,contributions:[]}})}, rpc:async name=>({data:name==='get_book_work'?{answer_ids:[]}:[]}), storage:{from:()=>({
    createSignedUrl:async()=>({data:{signedUrl:'https://cover.test/image/'+ ++window.signs}})
  })}}
  createRoot(document.querySelector('main')).render(<Scene_BookBuilder adminPreviewClient={client}
    user={{id:'test'}} bookProjectId="test" project={{purchased_edition_v2:'premium'}}
    initialBookStories={[]} initialStepIndex={initialStepIndex} mayPay={true} onBack={()=>{}}/>)
}`},jsx:"automatic",bundle:true,write:false,platform:'browser',outfile:'bundle.js',loader:{'.wav':'empty','.wasm':'empty','.css':'empty'},
banner:{js:'const testGlob=()=>({});'},define:{'import.meta.glob':'testGlob','import.meta.env':JSON.stringify({VITE_SUPABASE_ANON_KEY:'test',VITE_SUPABASE_URL:'https://cover.test'}),'process.env.NODE_ENV':'"production"'}})
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH})
try {
  for (const width of [390,1440]) for (const operator of ['studio','support','view',null]) {
    const p = await browser.newPage({viewport:{width,height:850}})
    p.setDefaultTimeout(15000)
    const errors = []
    p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
    let expired = false
    await p.route('**/*', route=>{
      const url=route.request().url()
      if(url==='https://cover.test/')return route.fulfill({contentType:'text/html',body:'<!doctype html><main></main>'})
      if(url.startsWith('https://cover.test/image/')){
        if(expired || (operator==='support' && url.endsWith('/1')))return route.fulfill({status:403})
        return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"><rect width="20" height="10"/></svg>'})
      }
      return route.abort()
    })
    await p.goto('https://cover.test/')
    if (process.env.QA_APP_CSS) await p.addStyleTag({path:process.env.QA_APP_CSS})
    await p.addScriptTag({content:js.outputFiles[0].text})
    await p.evaluate(mode=>window.mount(mode,3),operator)
    const steps = p.locator('.book-finishing__steps button')
    await steps.first().waitFor()
    if(operator){
      assert.equal(await steps.count(),3)
      const order = p.locator('.book-finishing__order')
      await order.getByText('郵便番号',{exact:true}).waitFor()
      assert.equal(await order.locator('.book-finishing__shipping-fields span').count(),6)
      assert.equal(await order.locator('input,select:enabled,button:enabled,a[href]').count(),0)
      assert.ok(await order.locator('select:disabled').count() >= 2)
      assert.ok(await p.locator('.book-finishing__order-footer button').isDisabled())
      assert.ok(!(await order.innerText()).includes('架空のお届け先'))
      await steps.nth(1).click()
      await p.getByText('次へ',{exact:true}).click()
      await order.getByText('郵便番号',{exact:true}).waitFor()
      if(operator!=='support'){
        await p.waitForFunction(()=>window.signs===1)
        expired = true
      }
      await steps.first().click()
      await p.getByRole('button',{name:/スタンダード冊子$/}).first().click()
      if(operator==='support')await p.getByText('表紙写真を再読み込み').click()
      const photo = p.locator('.standard-book-cover-face__photo img').first()
      await photo.waitFor({state:'attached'})
      assert.equal(await photo.evaluate(async img=>{await img.decode();return img.naturalWidth}),20)
      expired = true
      await steps.nth(1).click()
      await steps.first().click()
      assert.equal(await photo.evaluate(async img=>{await img.decode();return img.naturalWidth}),20)
      assert.equal(await p.evaluate(()=>window.signs),operator==='support'?2:1)
    } else {
      assert.equal(await steps.count(),3)
      const name = p.locator('.book-finishing__shipping input').first()
      await name.fill('テスト本人')
      assert.equal(await name.inputValue(),'テスト本人')
      assert.ok(await p.locator('.book-finishing__order select:enabled').count() >= 2)
    }
    assert.deepEqual(errors,[])
    console.log(width,operator||'customer','passed')
    await p.close()
  }
} finally {await browser.close()}
