import React, { useId, useState } from 'react';
import { isPersonDeceased, japaneseInputEras, japaneseYearLabels, yearFromJapaneseEra, yearWithEra } from './lib/personAge.js';

export function YearSelect({ value, onChange, allowFuture = false }) {
  const currentYear = new Date().getFullYear();
  const latestYear = Math.max(allowFuture ? 2200 : currentYear, Number(value) || 0);
  return <select value={value || ''} onChange={event => onChange(event.target.value)}>
    <option value="">未登録</option>
    {Array.from({ length: latestYear - 1799 }, (_, index) => latestYear - index)
      .map(year => <option value={year} key={year}>{year}年</option>)}
  </select>;
}

const digits = (text, length) => text.normalize('NFKC').replace(/\D/g, '').slice(0, length);
const inEra = (era, year, month, day) => !era ||
  japaneseYearLabels(year, month, day).some(label => label.startsWith(era));
const lastDay = (year, month) => {
  const date = new Date(0);
  date.setFullYear(year || 2000, month, 0);
  return month ? date.getDate() : 31;
};

export function PartialDateFields({
  label, prefix, value, onChange, parts = "all", minYear = 1800,
  maxYear = new Date().getFullYear(), sequential = false, requireYearAndMonth = false,
}) {
  const yearKey = `${prefix}_year`;
  const monthKey = `${prefix}_month`;
  const dayKey = `${prefix}_day`;
  const year = Number(value[yearKey]) || 0;
  const month = Number(value[monthKey]) || 0;
  const day = Number(value[dayKey]) || 0;
  const latestYear = Math.max(maxYear, year);
  const feedbackId = useId();
  const [useEra, setUseEra] = useState(false);
  const [westernDraft, setWesternDraft] = useState(null);
  const [eraName, setEraName] = useState('');
  const [eraDigits, setEraDigits] = useState('');
  const [eraEdited, setEraEdited] = useState(false);

  const convertedYear = useEra ? yearFromJapaneseEra(eraName, Number(eraDigits), latestYear) : null;
  const shownYear = useEra && eraEdited && convertedYear ? convertedYear : year;
  const selectedEra = useEra && convertedYear === shownYear ? eraName : '';
  const shownMonth = inEra(selectedEra,shownYear,month) ? month : 0;
  const shownDay = day <= lastDay(shownYear,shownMonth) && inEra(selectedEra,shownYear,shownMonth,day) ? day : 0;
  const months = Array.from({length:12},(_,index) => index+1).filter(part => inEra(selectedEra,shownYear,part));
  const days = Array.from({length:lastDay(shownYear,shownMonth)},(_,index) => index+1)
    .filter(part => inEra(selectedEra,shownYear,shownMonth,part));

  const saveYear = (next,era = '') => {
    const nextMonth = (!sequential || next) && inEra(era,next,month) ? month : 0;
    const keepDay = (!sequential || nextMonth) && day <= lastDay(next,nextMonth) && inEra(era,next,nextMonth,day);
    if (next === year && nextMonth === month && (keepDay || !day)) return;
    onChange({
      ...value,
      [yearKey]: next ? String(next) : '',
      [monthKey]: nextMonth ? value[monthKey] : '',
      [dayKey]: keepDay ? value[dayKey] : '',
    });
  };
  const validWesternYear = text => Number(text) >= minYear && Number(text) <= latestYear;
  const editWesternYear = text => {
    const next = digits(text,4);
    const candidate = Number(next);
    if (next.length === 4 && validWesternYear(next)) {
      setWesternDraft(null);
      saveYear(candidate);
    } else {
      setWesternDraft(next);
    }
  };
  const finishYear = () => {
    if (!useEra && westernDraft !== null && (westernDraft === '' || validWesternYear(westernDraft))) {
      saveYear(Number(westernDraft));
      setWesternDraft(null);
    } else if (useEra && eraEdited && (convertedYear || eraDigits === '')) {
      saveYear(convertedYear || 0,convertedYear ? eraName : '');
      setEraEdited(false);
    }
  };
  const onYearKey = event => {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault();
      event.currentTarget.blur();
    }
  };
  const switchCalendar = () => {
    if (!useEra) {
      const labels = year ? japaneseYearLabels(year,month,day) : [];
      const match = labels.length === 1 ? /^(令和|平成|昭和|大正|明治)(元|[0-9]+)年$/.exec(labels[0]) : null;
      setEraName(match?.[1] || '');
      setEraDigits(match ? (match[2] === '元' ? '1' : match[2]) : '');
      setEraEdited(false);
    }
    setWesternDraft(null);
    setUseEra(!useEra);
  };
  const changeMonth = next => {
    const keepDay = !sequential && day <= lastDay(shownYear,Number(next)) && inEra(selectedEra,shownYear,Number(next),day);
    onChange({ ...value,[monthKey]:next,[dayKey]:keepDay ? value[dayKey] : '' });
    if (useEra) setEraEdited(false);
  };
  const yearError = useEra
    ? eraEdited && eraDigits && !convertedYear ? '元号と年を確認してください。' : ''
    : (westernDraft?.length === 4 || ((sequential || requireYearAndMonth) && westernDraft)) && !validWesternYear(westernDraft)
      ? `${minYear}年から${latestYear}年まで入力できます。` : '';
  const yearHint = useEra ? '元年は 1 を入力'
    : westernDraft && minYear >= 1000 ? '西暦4桁を入力' : requireYearAndMonth ? '' : '分かる項目だけ入力できます。';
  const equivalent = westernDraft !== null ? '' : selectedEra && shownYear
    ? `${shownYear}年/${selectedEra}${Number(eraDigits) === 1 ? '元' : Number(eraDigits)}年`
    : yearWithEra(shownYear,shownMonth,shownDay);

  return <fieldset className="fp-birth-date">
    <legend>{label}</legend>
    <div className="fp-date">
      {parts !== "details" && (useEra ? <div className="fp-era-year">
        <label>元号<select required={requireYearAndMonth} value={eraName} onChange={event => {
          setEraName(event.target.value);
          setEraDigits('');
          setEraEdited(false);
        }}>
          <option value="">選ぶ</option>
          {Object.keys(japaneseInputEras).map(name => <option key={name} value={name}>{name}</option>)}
        </select></label>
        <label>和暦の年<input type="text" inputMode="numeric" autoComplete="off" placeholder="例 29"
          disabled={!eraName} required={requireYearAndMonth} value={eraDigits} aria-describedby={feedbackId} aria-invalid={Boolean(yearError)}
          ref={element => { if (sequential || requireYearAndMonth) element?.setCustomValidity(yearError); }}
          onChange={event => {
            setEraDigits(digits(event.target.value,2));
            setEraEdited(true);
          }} onBlur={finishYear} onKeyDown={onYearKey}/></label>
      </div> : <label>西暦の年<input type="text" inputMode="numeric" autoComplete="off" placeholder="例 1954"
        required={requireYearAndMonth} value={westernDraft ?? (year || '')} aria-describedby={feedbackId} aria-invalid={Boolean(yearError)}
        ref={element => { if (sequential || requireYearAndMonth) element?.setCustomValidity(yearError); }}
        onChange={event => editWesternYear(event.target.value)} onBlur={finishYear} onKeyDown={onYearKey}/></label>)}
      {parts !== "year" && <><label>月<select required={requireYearAndMonth} disabled={sequential && !shownYear} value={shownMonth || ''} onChange={event => changeMonth(event.target.value)}>
        <option value="">{requireYearAndMonth ? '月' : '未登録'}</option>{months.map(part => <option value={part} key={part}>{part}月</option>)}
      </select></label>
      <label>日<select disabled={sequential && !shownMonth} value={shownDay || ''} onChange={event => onChange({
        ...value,[dayKey]:event.target.value,
      })}><option value="">{requireYearAndMonth ? '日' : '未登録'}</option>{days.map(part => <option value={part} key={part}>{part}日</option>)}</select></label></>}
    </div>
    {parts !== "details" && <div className="fp-date fp-date-year-controls">
      <button type="button" className="fp-date-calendar-toggle" onClick={switchCalendar}>
        {useEra ? '西暦で入力' : '和暦で入力'}
      </button>
      <span id={feedbackId} className={yearError ? 'fp-date-year-error' : 'fp-note'} aria-live="polite">
        {yearError || equivalent || yearHint}
      </span>
    </div>}
  </fieldset>;
}

export function BirthDateFields(props) {
  return <PartialDateFields label="生年月日" prefix="birth" {...props}/>;
}

export function LifeDateFields({ value, onChange }) {
  const deceased = isPersonDeceased(value);
  return <>
    <BirthDateFields value={value} onChange={onChange}/>
    <label className="fp-birth-time">出生時刻（任意）
      <input type="time" step="60" value={value.birth_time || ''}
        onChange={event => onChange({ ...value, birth_time: event.target.value })}/>
    </label>
    <label className="fp-deceased-toggle"><input type="checkbox" checked={deceased} onChange={event => {
      if (event.target.checked) {
        onChange({ ...value, is_deceased: true });
        return;
      }
      if ((value.death_year || value.death_month || value.death_day) &&
        !window.confirm('「他界している」のチェックを外すと、登録した没年月日も削除されます。よろしいですか？')) return;
      onChange({ ...value, is_deceased: false, death_year: '', death_month: '', death_day: '' });
    }}/>他界している</label>
    {deceased && <PartialDateFields label="没年月日" prefix="death" value={value} onChange={onChange}/>}
  </>;
}
