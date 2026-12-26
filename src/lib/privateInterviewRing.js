import {currentBookThemeLabel} from "./bookCurriculum.js";

// Positions are one-based within a chapter. Never put these in the trial or BOOK collections.
export function mergeInterviewRing(answers, privateStories = []) {
  const rows = answers.map(row => {
    const chapter = currentBookThemeLabel(row.theme_code, row.chapter);
    return chapter === row.chapter ? row : {...row, chapter};
  });
  for (const item of [...privateStories].sort((a,b) => a.position - b.position)) {
    const matches = [];
    const chapter = currentBookThemeLabel(item.themeCode, item.themeLabel);
    rows.forEach((row,i) => {
      if (row.book_project_id === item.project && row.chapter === chapter) matches.push(i);
    });
    const at = matches[item.position - 1] ?? (matches.length ? matches.at(-1)+1 : rows.length);
    rows.splice(at,0,{id:item.id,book_project_id:item.project,chapter:chapter || 'その他の語り',
      question_text:item.title,body:item.body,privateInterview:true,audioPath:item.path,
      visibility:'private',has_audio:Boolean(item.path),photo_count:0});
  }
  return rows;
}

export async function interviewRing(client, person) {
  if (client.operator) return client.privateInterviewRing?.(person) ?? [];
  const {data,error} = await client.rpc('my_private_interview_ring',{input_person:person});
  if (error) throw error;
  return data || [];
}
