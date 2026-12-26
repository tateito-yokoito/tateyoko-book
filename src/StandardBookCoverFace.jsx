import React from 'react';
import CoverPhotoFrame from './CoverPhotoFrame.jsx';
import { standardReprintColor } from './lib/bookReprints.js';
import './standard-book-cover.css';

export default function StandardBookCoverFace({
  title, subtitle, footerText, coverPhoto, coverColor, samplePhoto = false, titleHeading = false
}) {
  const color = coverColor?.toLowerCase();
  const standard = standardReprintColor(color);
  const titleText = title || 'わたしの物語';
  const Title = titleHeading ? 'h1' : 'p';
  const titleLength = Array.from(titleText).length;
  const subtitleLength = Array.from(subtitle || '').length;
  const footerLength = Array.from(footerText || '').length;

  return <div className="standard-book-cover-face" style={{
    '--standard-cover-color': standard.swatch || color || standard.value,
    '--standard-cover-ink': standard.ink,
    '--standard-cover-title-size': titleLength > 28 ? '3cqw' : titleLength > 20 ? '3.5cqw' : titleLength > 13 ? '4.25cqw' : '5.1cqw',
    '--standard-cover-subtitle-size': subtitleLength > 44 ? '1.9cqw' : subtitleLength > 30 ? '2.25cqw' : subtitleLength > 18 ? '2.6cqw' : '3cqw',
    '--standard-cover-footer-size': footerLength > 24 ? '1.8cqw' : footerLength > 16 ? '2.15cqw' : '2.55cqw',
  }}>
    <div className="standard-book-cover-face__copy">
      <Title className="standard-book-cover-face__title">{titleText}</Title>
      {subtitle && <p className="standard-book-cover-face__subtitle">{subtitle}</p>}
    </div>
    {coverPhoto?.url && <div className="standard-book-cover-face__photo" role="img" aria-label="BOOKの表紙写真">
      <CoverPhotoFrame photo={coverPhoto} backgroundColor="transparent" className="relative h-full w-full" />
      {samplePhoto && <span className="book-cover-sample-label">sample</span>}
    </div>}
    {footerText && <p className="standard-book-cover-face__footer">{footerText}</p>}
  </div>;
}
