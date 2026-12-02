import React, {useState} from 'react';
import {ChevronDown} from 'lucide-react';
import {AnswerPhotoStrip} from './AnswerInputUI.jsx';
import './book-answer-content.css';

export default function BookAnswerContent({body='', photos=[], audio=[]}) {
  const [expanded,setExpanded]=useState(false);
  const [durations,setDurations]=useState({});
  const long=body.length>150 || body.split('\n').length>5;
  return <section className="book-answer-content">
    <AnswerPhotoStrip photos={photos} onOpen={photo=>window.open(photo.url,'_blank','noopener,noreferrer')} />
    {audio.length>0 && <details className="book-answer-audio"><summary>残した声を聴く（{audio.length}件）</summary>
      {audio.map((item,index)=>{
        const seconds=Math.round(durations[item.url] || item.meta_json?.duration_seconds || 0);
        return <div key={item.id || item.url}><span>{index+1}回目の録音</span>{seconds>0 && <small>{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</small>}
          <audio controls preload="metadata" src={item.url} aria-label={`${index+1}回目の録音`}
            onLoadedMetadata={e=>{const value=e.currentTarget.duration;if(Number.isFinite(value))setDurations(old=>({...old,[item.url]:value}));}}
            onPlay={e=>e.currentTarget.closest('details').querySelectorAll('audio').forEach(player=>{if(player!==e.currentTarget)player.pause();})}/></div>;
      })}
    </details>}
    {body && <div className={long&&!expanded?'book-answer-copy is-short':'book-answer-copy'}>{body}</div>}
    {long && <button className="book-answer-more" type="button" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?'閉じる':'続きを読む'}<ChevronDown size={16}/></button>}
  </section>;
}
