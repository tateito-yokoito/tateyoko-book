import React from 'react';

export default function PersonGenderField({ value, onChange, disabled = false, required = false }) {
  return <label>{required ? '性別（必須）' : '性別（任意）'}<select disabled={disabled} required={required} value={value || ''}
    onChange={event => onChange(event.target.value)}>
    <option value="">{required ? '選択する' : '未登録'}</option>
    <option value="male">男性</option>
    <option value="female">女性</option>
    {required && <option value="undisclosed">回答しない</option>}
  </select></label>;
}
