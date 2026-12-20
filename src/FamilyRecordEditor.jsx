import React from 'react';
import { PartialDateFields } from './PersonDateFields.jsx';
import './family-record-shelf.css';

export function FamilyRecordEditor({ formRef, onSubmit, onSubmitCapture, children }) {
  return <form className="frs-editor" ref={formRef} onSubmit={onSubmit} onSubmitCapture={onSubmitCapture}>
    {children}
  </form>;
}

export function FamilyRecordMetadata({ value, onChange, titleLabel = '出来事名（任意）',
  titleLimit = 100, hasRequiredTitle = false, requireYear = false, dateKey, disabled, readOnly,
  afterTitle, afterDate, showDate = true, dateLabel = requireYear ? '年月日（年は必須）' : '年月日（分かる範囲で）',
  captionLabel = 'キャプション（任意）' }) {
  return <fieldset className="frs-metadata" disabled={disabled || readOnly}>
    <label>{titleLabel}<input maxLength={titleLimit} required={hasRequiredTitle} value={value.title || ''}
      readOnly={readOnly} onChange={event => onChange?.({title:event.target.value})}/></label>
    {afterTitle}
    {showDate && <PartialDateFields key={dateKey} label={dateLabel}
      prefix="event" minYear={1} maxYear={9999} sequential
      value={{event_year:value.year, event_month:value.month, event_day:value.day}}
      onChange={({event_year:year,event_month:month,event_day:day}) => onChange?.({year,month,day})}/>}
    {afterDate}
    {captionLabel && <label>{captionLabel}<textarea maxLength={1000} rows={2} value={value.memo || ''}
      onChange={event => onChange?.({memo:event.target.value})}/></label>}
  </fieldset>;
}
