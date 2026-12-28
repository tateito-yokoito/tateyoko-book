import React from 'react';
import { STANDARD_REPRINT_COLORS } from './lib/bookReprints.js';
import './standard-cover-sample.css';

export function StandardSwatches({ className }) {
  return <span className={className} role="img" aria-label={STANDARD_REPRINT_COLORS.map(c => c.label).join('、')}>
    {STANDARD_REPRINT_COLORS.map(c => <i key={c.value} style={{backgroundColor: c.swatch ?? c.value}} />)}
  </span>;
}

export default function StandardCoverSample() {
  return <div className="standard-sample">
    <StandardSwatches className="standard-sample-palette" />
    <div className="standard-sample-photo">
      <img src="/site/hp-story-preview/price-book-rose-user.png" alt="ダスティローズのスタンダード冊子" loading="lazy" />
    </div>
  </div>;
}
