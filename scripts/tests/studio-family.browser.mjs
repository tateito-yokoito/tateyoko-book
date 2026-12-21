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
    const client={rpc:async cmd=>({data:cmd==='studio_family'
      ?{stage:'editing',people,relations,self:'p4',setup:{}}
      :{doc:{stories:Array(25).fill({})}}})};
    createRoot(document.body.appendChild(document.createElement('div'))).render(
      <Family pid="test" recipient="test" client={client} onOpenBook={()=>{}}/>);
  `},
  bundle:true,write:false,outfile:'test.js',external:['/assets/*','/previews/*','/fonts/*'],
  define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{}'}
});
const browser=await chromium.launch({headless:true,executablePath:process.env.QA_CHROME_PATH});
try {
  for(const width of [1305,390]){
    const page=await browser.newPage({viewport:{width,height:width===390?790:635}});
    page.setDefaultTimeout(5000);
    await page.route('**/*',route=>route.abort());
    await page.setContent('<style>body{margin:0}*{box-sizing:border-box}</style><div id="root"></div>');
    await page.addStyleTag({content:result.outputFiles.find(file=>file.path.endsWith('.css')).text});
    await page.addScriptTag({content:result.outputFiles.find(file=>file.path.endsWith('.js')).text});
    await page.waitForSelector('.fhg-resume');
    assert.equal(await page.locator('.fp-home-nav button').count(),4);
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
