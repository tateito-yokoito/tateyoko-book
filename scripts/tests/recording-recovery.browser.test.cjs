const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const {chromium} = require(process.env.QA_PLAYWRIGHT_PATH || 'playwright');
const root=path.resolve(__dirname,'../..');
const {build}=require(path.join(root,'node_modules/esbuild'));
(async()=>{
  const out=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'voice-recovery-browser-'));
  await build({bundle:true,jsx:'automatic',outfile:path.join(out,'fixture.js'),stdin:{loader:'jsx',resolveDir:root,contents:
    'import React,{useState} from "react"; import {createRoot} from "react-dom/client"; import {Scene3_5_VoiceCheck,Scene_Recording} from "./src/App.jsx";'+
    'const mode=new URLSearchParams(location.search).get("case");const question={user_question_id:"qa",sequence_order:mode==="opening"?2:5,chapter_label:mode==="opening"?"はじめの会話":"幼い頃のこと",onboarding_group:mode==="opening"?"starting_conversation":undefined,content:"眠る前に何をしていましたか？"};'+
    'function Fixture(){const [screen,setScreen]=useState("review");if(screen!=="review")return <p>{screen}</p>;'+
    'if(mode==="microphone")return <Scene_Recording autoStart question={question} progress={{currentIndex:0,total:1}} onBack={()=>setScreen("問いに戻りました")} onRecordingStatus={(_,point)=>window.failurePoint=point} />;'+
    'return <Scene3_5_VoiceCheck questionView={{question,userName:"テスト"}} data={{transcriptionStatus:"error",transcriptionFailureStage:mode==="upload"?"upload":"transcription",localRecordingDraftId:"device",audioSegments:[]}} photos={[]} onRetryTranscription={()=>setScreen("再試行しました")} onDeferTranscription={()=>setScreen("次の問いに進みました")} onLeaveRecordingReview={()=>setScreen("ホームに戻りました")} onUpdateText={()=>{}} onProceed={()=>{}} />;}'+
    'createRoot(document.querySelector("#root")).render(<Fixture/>);'},define:{'import.meta.env':'{}'},plugins:[{name:'mock-client',setup(b){
      b.onResolve({filter:/^@supabase\/supabase-js$/},()=>({path:'client',namespace:'mock'}));
      b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:'export const createClient=()=>({auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),getSession:async()=>({data:{session:null}})}});'}));
    }}]});
  const server=http.createServer((req,res)=>{
    const file=req.url.split('?')[0];
    if(file==='/fixture.js'||file==='/fixture.css') {
      res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':'text/css');
      res.end(fs.readFileSync(path.join(out,file.slice(1))));
    } else {res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script>');}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const browser=await chromium.launch({executablePath:process.env.QA_CHROME_PATH,headless:true});
  try {
    const page=await browser.newPage({viewport:{width:390,height:844}});
    page.on('pageerror',e=>console.error('page error:',e.message));
    await page.addInitScript(()=>{
      navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('Test denied','NotAllowedError')};
    });
    const open=c=>page.goto('http://127.0.0.1:'+server.address().port+'/?case='+c);
    await open('microphone');
    await page.getByText('録音を始められませんでした。', {exact:false}).waitFor();
    assert.equal(await page.evaluate(()=>window.failurePoint),'mic_permission');
    await page.getByRole('button',{name:'問いに戻る'}).click();
    await page.getByText('問いに戻りました').waitFor();
    await open('upload');
    await page.getByText('録音はできましたが、送信できませんでした。',{exact:false}).waitFor();
    assert.equal(await page.getByRole('button',{name:'声だけ残して次へ'}).count(),0);
    await page.getByRole('button',{name:'録音の控えを残してBOOKホームへ'}).click();
    await page.getByText('ホームに戻りました').waitFor();
    for(const stage of ['opening','main']){
      await open(stage);
      await page.getByRole('button',{name:'声だけ残して次へ'}).click();
      await page.getByText('次の問いに進みました').waitFor();
    }
    console.log('PASS phone viewport: microphone denial, upload recovery, opening and main voice-only action.');
  } finally {await browser.close();server.close();fs.rmSync(out,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
