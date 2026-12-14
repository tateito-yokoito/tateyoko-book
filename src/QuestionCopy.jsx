import React from 'react';
import { questionLineParts } from './lib/questionLineParts.js';
import { curriculumQuestion } from './lib/bookCurriculum.js';
import './question-copy.css';

export function QuestionCopy({ text }) {
  return <>{questionLineParts(text).map((part, index) => part.break
    ? <br key={index} />
    : part.phrase ? <span className="question-copy-phrase" key={index}>{part.text}</span>
      : part.keep ? <span className="question-copy-unit" key={index}>{part.text}</span>
        : <React.Fragment key={index}>{part.text}</React.Fragment>)}</>;
}

export function QuestionGuidanceLine({ text }) {
  return <p className="question-guidance-line" lang="ja">{text}</p>;
}

export function questionGuidance(question, { bookend = false } = {}) {
  const master = curriculumQuestion(question);
  if (master) return master.hint;
  const dailyLife = /最近は[、,]?\s*どんなふうに.*一日を過ごす/.test(question?.content || '');
  const childhoodFood = question?.theme_extra_id === 'childhood-food'
    || question?.meta_json?.theme_extra_id === 'childhood-food';
  const lines = bookend ? ['短くても大丈夫です。'] : dailyLife
    ? ['いつもの一日から、よくしていることを一つ。', '特別な出来事でなくても大丈夫です。']
    : childhoodFood
      ? [question?.prompt_hint || question?.hint || '学校の帰りに買ったおやつや、家で作ってもらったものはありますか。いつ、誰と食べたかも思い出してみてください。']
      : [question?.prompt_hint || question?.hint, question?.reassurance_text];
  return lines.filter(Boolean).filter((line, index, all) => all.indexOf(line) === index);
}
