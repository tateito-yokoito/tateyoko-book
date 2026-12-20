import React from 'react';
import { PartialDateFields } from './PersonDateFields.jsx';

export default function FamilyEventFields({ value, onChange, onShow, showLabel = '年表に表示する', requireYear = false }) {
  return <>
    <label>出来事名<input required maxLength={120} value={value.label || ''}
      onChange={event => onChange({label:event.target.value})}/></label>
    <PartialDateFields label={requireYear ? '年月日（年は必須）' : '年月日（分かる範囲で）'} prefix="event"
      minYear={1} maxYear={9999} sequential value={value} onChange={onChange}/>
    <label>補足（任意）<textarea value={value.detail || ''}
      onChange={event => onChange({detail:event.target.value})}/></label>
    {onShow && <label className="frs-timeline-option">
      <input type="checkbox" checked={value.show_in_timeline} onChange={event => onShow(event.target.checked)}/>
      {showLabel}
    </label>}
  </>;
}
