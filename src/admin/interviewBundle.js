import {currentBookThemeLabel} from "../lib/bookCurriculum.js";
// The delivery console writes ZIP_STORED. Only read the known printable edition
// and its checksum-verified tracks, never private stories or unlisted files.
export async function readInterviewBundle(file) {
  const entries=new Map(), decode=new TextDecoder('utf-8',{fatal:true});
  let pos=0;
  while(pos+30<=file.size) {
    const header=new DataView(await file.slice(pos,pos+30).arrayBuffer());
    if(header.getUint32(0,true)!==0x04034b50)break;
    if(header.getUint16(6,true)&9 || header.getUint16(8,true)!==0)throw Error('制作画面で保存した未加工の校正用ZIPを選んでください');
    const len=header.getUint32(18,true), n=header.getUint16(26,true);
    const name=decode.decode(await file.slice(pos+30,pos+30+n).arrayBuffer());
    pos+=30+n+header.getUint16(28,true);
    if(entries.has(name)||pos+len>file.size ||entries.size>1000)throw Error('ZIPを再作成してください');
    entries.set(name,file.slice(pos,pos+len));pos+=len;
  }
  const json=async key=>{
    if(!entries.has(key)||entries.get(key).size>12000000)throw Error('本人校正用一式のZIPを選択してください');
    return JSON.parse(await entries.get(key).text());
  };
  const doc=await json('edition.json'), manifest=await json('audio-manifest.json');
  if(doc.mode!=='proof'||!doc.stories?.length||manifest.length!==doc.stories.length||!doc.subjectName)throw Error('校正用の原稿と肉声が必要です');
  const stories=[],chapters=new Set(),files=new Set();
  for(const [i,s] of doc.stories.entries()){
    const a=manifest[i];
    if(s.id!==a.id||s.question!==a.title||!a.tracks.length||s.private||s.locked||s.include===false||s.photos?.length||doc.cover)
      throw Error('掲載対象・肉声または写真を確認してください。写真は代行画面で追加できます');
    const audio=[];
    for(const t of a.tracks){
      const blob=entries.get('audio/'+t.file);
      if(!blob||files.has(t.file)||!/^\d+-\d+\.m4a$/.test(t.file)||blob.size!==t.bytes||blob.size>52428800)throw Error('肉声のファイルを確認してください');
      const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()));
      if(Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')!==t.sha256)throw Error('肉声が校正時の内容と一致しません');
      files.add(t.file);audio.push({blob:blob.slice(0,blob.size,'audio/mp4'),seconds:t.seconds});
    }
    chapters.add(s.themeCode);
    stories.push({id:s.id,question:s.question,body:s.body,themeCode:s.themeCode,themeLabel:currentBookThemeLabel(s.themeCode,s.themeLabel),themeOrder:[...chapters].indexOf(s.themeCode)+1,audio,photos:[]});
  }
  return {title:doc.title,subtitle:doc.subtitle||'',footerText:doc.footerText||'',displayName:doc.subjectName,stories};
}
