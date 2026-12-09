import React,{useMemo,useState} from 'react';
import BookContents, {bookContentsReturnLabels} from './BookContents.jsx';
import ApprovedHome from './ApprovedHome.jsx';
import {Scene1_MyPage,Scene_BookBuilder} from '../App.jsx';
import WrittenAnswerEditor from '../WrittenAnswerEditor.jsx';

function sampleBook(){
  const questions=['子どもの頃、夢中だったことは何ですか？','その頃、よく遊んでいた場所はどこでしたか？','家族と過ごした休日の思い出を教えてください。','今も覚えている学校行事はありますか？'].map((text,index)=>({
    id:'sample-'+index,user_question_id:'sample-'+index,text,content:text,
    prompt_hint:index===0?'当時よく遊んでいた場所や、一緒に過ごした人から思い出してみてください。':'',
    chapter:index<3?'幼い頃':'学生時代',sequence_order:index+1,chapterPosition:index<3?index+1:1,question_role:index===2?'custom_story':'story_question',
  }));
  const answers=[{id:'story-1',user_question_id:'sample-0',transcript_edited:'放課後になると、友だちと川辺に集まりました。石を並べて小さな橋を作り、日が暮れるまで遊んだことを覚えています。'},
    {id:'story-2',user_question_id:'sample-2',transcript_edited:'父と坂道を上って、遠くの海を眺めました。',answer_personal_only:true}];
  return {questions,answers,work:{answer_ids:['story-1'],revision:0}};
}

export default function BookContentsPreview({initialTab}){
  const [book]=useState(sampleBook),[page,setPage]=useState(initialTab ? 'index' : 'home'),[qid,setQuestion]=useState(null),[,refresh]=useState(0);
  const client=useMemo(()=>({
    from(table){
      const result={data:table==='answers'?book.answers:table==='media_assets'?[{answer_id:'story-1',asset_type:'photo',storage_path:'example.jpg'}]:[],error:null};
      return {select:()=>({eq:()=>({...result,order:async()=>result})})};
    },
    storage:{from:()=>({createSignedUrl:async()=>({data:{signedUrl:'/site/theme-childhood-classroom.jpg'}})})},
    async rpc(name,args){
      if(name==='book_question_preparation_allowed' || name==='book_story_deletion_allowed')return {data:true};
      if(name==='delete_editable_book_story'){
        book.answers=book.answers.filter(answer=>answer.id!==args.input_answer_id);
        book.work={answer_ids:book.work.answer_ids.filter(id=>id!==args.input_answer_id),revision:book.work.revision+1};
        return {data:null};
      }
      if(name==='book_visible_content_states')return {data:book.answers.map(a=>({answer_id:a.id,locked:Boolean(a.answer_personal_only),included:book.work.answer_ids.includes(a.id)}))};
      if(name==='get_book_work')return {data:book.work};
      if(name==='save_book_selection'){book.work={answer_ids:args.input_answer_ids,revision:book.work.revision+1};return {data:book.work};}
      if(name==='adjust_book_question'){
        const q=book.questions.find(row=>row.id===args.q);q.text=q.content=args.wording;return {data:null};
      }
      if(name==='add_custom_story_question'){
        const id=crypto.randomUUID();book.questions.push({id,user_question_id:id,question_role:'custom_story',sequence_order:book.questions.length+1,
          chapterPosition:book.questions.filter(q=>q.chapter===args.input_chapter_title).length+1,chapter:args.input_chapter_title,text:args.input_question_text,content:args.input_question_text});return {data:id};
      }
      return {error:{message:'この操作はログイン後に利用できます。'}};
    }
  }),[book]);
  const q=book.questions.find(row=>row.id===qid),a=book.answers.find(row=>row.user_question_id===qid);
  const [returnTab,setReturnTab]=useState(initialTab || 'questions');
  const show=(q,tab='questions')=>{setReturnTab(tab);setQuestion(q.id);setPage('review');};
  const signedIn=()=>window.location.assign('/app');
  return <div className="app-container app-container--book-light" style={{display:'flex',flexDirection:'column'}}>
    <aside style={{background:'#fff4ce',padding:6,textAlign:'center',fontSize:13,color:'#34463a'}}>架空のBOOKで操作を確認　<a href="/app"><u>TESTにログイン</u></a></aside>
    {page==='home' && <ApprovedHome themeProgress={{currentTheme:{order:1,label:'幼い頃'}}} onStartTalking={()=>show(book.questions[1])}
      onOpenQuestionLibrary={()=>{setReturnTab('questions');setPage('index');}} onOpenBookBuilder={()=>setPage('finish')}/>}
    {page==='index' && <BookContents initialTab={returnTab} client={client} projectId="sample" questions={book.questions} canPrepare
      onRefresh={()=>refresh(v=>v+1)} onBack={()=>setPage('home')} onAnswer={show} onStory={(_,q)=>show(q,"stories")}/>}
    {page==='finish' && <Scene_BookBuilder user={{id:'preview',name:'紡木 誠'}} readOnly initialBookStories={book.answers}
      initialBookMediaByAnswerId={{}} onBack={()=>setPage('home')}/>}
    {page==='review' && <Scene1_MyPage question={q} userName="紡木 誠" lightMode sectionLabel={q.chapter}
      progress={{currentIndex:q.sequence_order-1,total:book.questions.length}} onBack={()=>setPage('index')}
      savedAnswer={a?{answer:a,photos:[],audio:[]}:null} savedFinishLabel={bookContentsReturnLabels[returnTab]} onSavedAnswerNext={()=>setPage('index')}
      onWrite={()=>setPage('write')} onNext={signedIn} onAppendVoice={signedIn} onPhoto={signedIn}/>}
    {page==='write' && <WrittenAnswerEditor userId="preview" projectId="book-index-preview" question={q} answer={a} lightMode client={client}
      sharedPersistence={{save:async text=>{const row=a||{id:crypto.randomUUID(),user_question_id:q.id};row.transcript_edited=text;if(!a)book.answers.push(row);return {data:row.id};},
        refresh:()=>setPage('review')}} onClose={()=>setPage('review')} onSaved={()=>setPage('review')}/>}
  </div>;
}
