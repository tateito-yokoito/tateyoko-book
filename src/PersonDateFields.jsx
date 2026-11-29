import React from 'react';
import { yearWithEra } from './lib/personAge.js';

export function YearSelect({ value, onChange, allowFuture = false, showEra = false }) {
  const currentYear = new Date().getFullYear();
  const latestYear = Math.max(allowFuture ? 2200 : currentYear, Number(value) || 0);
  return <select value={value || ''} onChange={event => onChange(event.target.value)}>
    <option value="">未登録</option>
    {Array.from({ length: latestYear - 1799 }, (_, index) => latestYear - index)
      .map(year => <option value={year} key={year}>{showEra ? yearWithEra(year) : `${year}年`}</option>)}
  </select>;
}

function PartialDateFields({ label, prefix, value, onChange }) {
  const yearKey = `${prefix}_year`;
  const monthKey = `${prefix}_month`;
  const dayKey = `${prefix}_day`;
  const year = Number(value[yearKey]) || 0;
  const month = Number(value[monthKey]) || 0;
  const days = year && month ? new Date(year, month, 0).getDate() : 0;
  return <fieldset className="fp-birth-date">
    <legend>{label}</legend>
    <div className="fp-date">
      <label>年<YearSelect showEra value={value[yearKey]} onChange={next => onChange({
        ...value, [yearKey]: next, [monthKey]: '', [dayKey]: '',
      })}/></label>
      <label>月<select value={value[monthKey] || ''} disabled={!year} onChange={event => onChange({
        ...value, [monthKey]: event.target.value, [dayKey]: '',
      })}><option value="">未登録</option>{Array.from({length:12},(_,index) =>
        <option value={index+1} key={index+1}>{index+1}月</option>)}</select></label>
      <label>日<select value={value[dayKey] || ''} disabled={!month} onChange={event => onChange({
        ...value, [dayKey]: event.target.value,
      })}><option value="">未登録</option>{Array.from({length:days},(_,index) =>
        <option value={index+1} key={index+1}>{index+1}日</option>)}</select></label>
    </div>
    <p className="fp-note">年だけ、または年月だけでも登録できます。</p>
  </fieldset>;
}

export function BirthDateFields(props) {
  return <PartialDateFields label="生年月日" prefix="birth" {...props}/>;
}

export function LifeDateFields(props) {
  return <>
    <BirthDateFields {...props}/>
    <PartialDateFields label="没年月日" prefix="death" {...props}/>
  </>;
}
