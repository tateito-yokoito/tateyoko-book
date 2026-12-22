// Run from the repo root. No credentials, network, or customer records needed.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
const { chromium } = createRequire(import.meta.url)(process.env.QA_PLAYWRIGHT_PATH || 'playwright');
const result = await build({
  stdin: { loader:'jsx',resolveDir:process.cwd(),contents:`
    import React from 'react';
    import {createRoot} from 'react-dom/client';
    import Family from './src/admin/InterviewFamily.jsx';
    const people=Array.from({length:107},(_,i)=>({id:'p'+i,display_name:'人物'+i}));
    const relations=people.slice(1).map(({id},i)=>({
      id:'r'+i,person_a_id:'p'+Math.floor(i/2),person_b_id:id,
      relation_type:'parent_child',parentage_kind:i===9?'adoptive':'biological'
    }));
    const client={functions:{invoke:async()=>({data:new Blob([
        Uint8Array.from(atob('UklGRqQ4AQBXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YYA4AQA='),ch=>ch.charCodeAt(0)),
        new Uint8Array(80000).fill(128)])})},
      rpc:async cmd=>({data:cmd==='family_usage_report'
      ?{rows:[{id:'family',account_id:'test',participants:1,photos:2,videos:1}],through:'2026-12-20',history:[{kind:'photo',day:'2026-12-19',count:2}]}
      :cmd==='studio_story_review'
      ?[{source:'年輪',title:'確認用',body:'非公開原稿',id:'test',media:[{type:'audio',path:'test.wav'}]}]
      :cmd==='studio_family'
      ?{stage:'editing',people,relations,self:'p4',setup:{}}
      :{doc:{stories:Array.from({length:25},(_,i)=>({id:i,question:'質問'+i,body:'本文',audio:[],photos:[]}))}}})};
    createRoot(document.body.appendChild(document.createElement('div'))).render(
      <Family pid="test" recipient="test" client={client} onOpenBook={()=>{}}/>);
  `},
  bundle:true,write:false,outfile:'test.js',external:['/assets/*','/previews/*','/fonts/*'],
  define:{'process.env.NODE_ENV':'"production"','import.meta.env':JSON.stringify({VITE_SUPABASE_URL:'https://test.invalid',VITE_SUPABASE_ANON_KEY:'offline'})}
});
const browser=await chromium.launch({headless:true,executablePath:process.env.QA_CHROME_PATH});
try {
  for(const width of [1305,390]){
    const page=await browser.newPage({viewport:{width,height:width===390?790:635}});
    page.on('pageerror',err=>console.error(err.stack?.slice(0,450)));
    page.setDefaultTimeout(5000);
    await page.route('**/*',route=>route.abort());
    await page.setContent('<style>body{margin:0}*{box-sizing:border-box}</style><div id="root"></div>');
    await page.addStyleTag({content:result.outputFiles.find(file=>file.path.endsWith('.css')).text});
    await page.addScriptTag({content:result.outputFiles.find(file=>file.path.endsWith('.js')).text});
    await page.waitForSelector('.fhg-resume');
    await page.getByRole('button',{name:'鍵付きの語り'}).click();
    await page.getByText('非公開原稿').waitFor();
    await page.getByText('肉声を聴く').click();
    await page.waitForSelector('dialog audio');
    const clip=await page.locator('dialog audio').elementHandle();
    await clip.evaluate(el=>{el.muted=true;return el.play()});
    await page.waitForFunction(()=>document.querySelector('dialog audio').currentTime>0);
    assert.match(await clip.getAttribute('src'),/^blob:/);
    await page.getByRole('button',{name:'閉じる',exact:true}).click();
    await page.waitForSelector('dialog',{state:'detached'});
    assert.ok(await clip.evaluate(el=>el.paused));
    assert.equal(await page.locator('.fp-home-nav button').count(),4);
    assert.match(await page.locator('.fhg-growth-summary').first().textContent(),/参加1人記録3件語り25件/);
    await page.locator('.fhg-news-summary').click();
    await page.getByText('写真 2件').waitFor();
    await page.getByText('すべての人物を検索').click();
    await page.locator('.fp-home-search input').fill('人物4');
    await page.locator('.fp-home-person').first().click();
    await page.getByText('人物ページ',{exact:true}).waitFor();
    await page.getByLabel('基本情報を見る・編集する').click();
    await page.locator('.fp-editor-bar button').first().click();
    await page.getByLabel('ホームへ戻る',{exact:true}).click();
    await page.getByRole('button',{name:'家系図を開く'}).click();
    await page.waitForSelector('.ft-node.is-center');
    await page.waitForFunction(()=>{
      const bounds=document.querySelector('.ft-node.is-center').getBoundingClientRect();
      const graph=document.querySelector('.ft-graph').getBoundingClientRect();
      return graph.bottom<=innerHeight+1 && bounds.top>=graph.top && bounds.bottom<=graph.bottom
        && bounds.left>=0 && bounds.right<=innerWidth;
    });
    await page.locator('.ft-toolbar summary').click();
    await page.getByText('家系図全体',{exact:true}).first().click();
    await page.waitForFunction(()=>document.querySelectorAll('.ft-node').length===107);
    await page.getByLabel('家族ホームへ戻る').click();
    await page.waitForSelector('.fhg-resume');
    await page.close();
    console.log('PASS',width);
  }
} finally {await browser.close()}
