import React from 'react';

export default function PersonGenderField({ value, onChange, disabled = false }) {
  return <label>性別（任意）<select disabled={disabled} value={value || ''}
    onChange={event => onChange(event.target.value)}>
    <option value="">未登録</option>
    <option value="male">男性</option>
    <option value="female">女性</option>
  </select></label>;
}
