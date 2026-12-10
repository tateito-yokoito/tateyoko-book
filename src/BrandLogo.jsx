import React from 'react';

// Use the same wordmark as the service homepage and keep the existing layout footprint.
export default function BrandLogo({ children = 'たて糸♾️よこ糸', align = 'left', onDark = false }) {
  return <span style={{ position: 'relative', display: 'inline-block', verticalAlign: 'bottom', fontSize: 'inherit', lineHeight: 'inherit', margin: 0 }}>
    <span aria-hidden="true" style={{ visibility: 'hidden', display: 'inline-block', fontSize: 'inherit', lineHeight: 'inherit', margin: 0 }}>{children}</span>
    <img src='/site/hp-renewal/tateito-yokoito-wordmark.png' alt="たて糸♾️よこ糸" style={{ position: 'absolute', inset: 0, display: 'block', width: '100%', height: '100%', objectFit: 'contain', filter: onDark ? 'brightness(0) invert(1)' : undefined, objectPosition: `${align} center` }} />
  </span>;
}
