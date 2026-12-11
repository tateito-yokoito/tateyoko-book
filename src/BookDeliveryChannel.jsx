import React from 'react';

export default function BookDeliveryChannel({label,status,ready,enabled,disabled,pending=false,onToggle}) {
  return <div className="book-delivery-channel-header">
    <h3>{label}</h3>
    <span className="book-delivery-channel-status" data-ready={ready}>{status}</span>
    {pending ? <span className="book-delivery-switch" aria-hidden="true">—</span>
    : <button type="button" role="switch" aria-label={label + 'で質問を受け取る'} aria-checked={enabled}
      disabled={!ready || disabled} onClick={onToggle} className="book-delivery-switch">
      <span>{enabled ? '配信オン' : '配信オフ'}</span><span className="book-delivery-switch-track" aria-hidden="true"/>
    </button>}
  </div>;
}
