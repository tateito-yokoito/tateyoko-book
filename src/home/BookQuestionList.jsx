import React from 'react';

export default function BookQuestionList({questions, onSelect}) {
  return <section><h2>問いを選ぶ</h2>{questions.map(question =>
    <button key={question.id} className="secondary" disabled={!question.available}
      onClick={() => onSelect(question.id)}>{question.text}</button>
  )}</section>;
}

export function nextBookQuestion(questions, current) {
  const remaining = questions.filter(q => q.available && !q.answered && !q.skipped && q.id !== current?.id);
  if (!current) return remaining[0];
  const inSection = remaining.filter(q => q.group === current.group && (!current.theme_code || q.theme_code === current.theme_code));
  return inSection.find(q => q.sequence_order > current.sequence_order) || inSection[0]
    || remaining.find(q => q.sequence_order > current.sequence_order) || remaining[0];
}
