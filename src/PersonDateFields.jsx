import React from 'react';

export function YearSelect({ value, onChange, allowFuture = false }) {
  const currentYear = new Date().getFullYear();
  const latestYear = Math.max(allowFuture ? 2200 : currentYear, Number(value) || 0);
  return <select value={value || ''} onChange={event => onChange(event.target.value)}>
    <option value="">未登録</option>
    {Array.from({ length: latestYear - 1799 }, (_, index) => latestYear - index)
      .map(year => <option value={year} key={year}>{year}年</option>)}
  </select>;
}

export function BirthDateFields({ value, onChange }) {
  const year = Number(value.birth_year) || 0;
  const month = Number(value.birth_month) || 0;
  const days = year && month ? new Date(year, month, 0).getDate() : 0;
  return <fieldset className="fp-birth-date">
    <legend>生年月日（分かる範囲で）</legend>
    <div className="fp-date">
      <label>年<YearSelect value={value.birth_year} onChange={next => onChange({
        ...value, birth_year: next, birth_month: '', birth_day: '',
      })}/></label>
      <label>月<select value={value.birth_month || ''} disabled={!year} onChange={event => onChange({
        ...value, birth_month: event.target.value, birth_day: '',
      })}><option value="">未登録</option>{Array.from({length:12},(_,index) =>
        <option value={index+1} key={index+1}>{index+1}月</option>)}</select></label>
      <label>日<select value={value.birth_day || ''} disabled={!month} onChange={event => onChange({
        ...value, birth_day: event.target.value,
      })}><option value="">未登録</option>{Array.from({length:days},(_,index) =>
        <option value={index+1} key={index+1}>{index+1}日</option>)}</select></label>
    </div>
    <p className="fp-note">年だけ、または年月だけでも登録できます。</p>
  </fieldset>;
}

export function LifeDateFields({ value, onChange }) {
  return <>
    <BirthDateFields value={value} onChange={onChange}/>
    <label>没年（分かる場合）<YearSelect value={value.death_year}
      onChange={death_year => onChange({ ...value, death_year })}/></label>
  </>;
}
