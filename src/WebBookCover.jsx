import React from 'react';
import CoverPhotoFrame from './CoverPhotoFrame.jsx';
import StandardBookCoverFace from './StandardBookCoverFace.jsx';
import { SAMPLE_WEB_BOOK_ID } from './lib/sampleWebBookRing.js';
import './web-book.css';

export { SAMPLE_WEB_BOOK_ID } from './lib/sampleWebBookRing.js';
export const SAMPLE_WEB_BOOK_PHOTO = '/site/tsumugi-demo-family.jpg';

export function applySampleWebBookCover(publicId, publication) {
  if (publicId !== SAMPLE_WEB_BOOK_ID) return publication;
  return { ...publication, coverImageUrl:'', coverUrl:SAMPLE_WEB_BOOK_PHOTO, coverColor:'#b6bdb0',
    coverTransform:{ fit_mode:'contain' }, footerText:'', sampleCover:true };
}

// The reader and the bookshelf render the same fixed publication cover.
export default function WebBookCover({ publication, coverUrl = '' }) {
  if (publication.coverImageUrl) return <section className="wb-cover wb-cover-reference" aria-label="ブックの表紙">
    <img src={publication.coverImageUrl} alt={`${publication.subjectName || publication.title}のブック表紙`}/>
  </section>;
  const photo = publication.coverUrl || coverUrl;
  if (!publication.sampleCover) return <section className="wb-cover wb-cover-standard" aria-label="ブックの表紙">
    <StandardBookCoverFace title={publication.title || publication.subjectName} subtitle={publication.subtitle}
      footerText={publication.footerText} coverColor={publication.coverColor}
      coverPhoto={photo ? { url: photo, transform: publication.coverTransform } : null} titleHeading />
  </section>;
  return <section className="wb-cover wb-cover-print wb-cover-sample"
    aria-label="ブックの表紙" style={{ '--wb-cover-color': publication.coverColor || '#a9bcb6' }}>
    <div className="wb-name"><h1>{publication.subjectName || publication.title}</h1></div>
    {publication.title && publication.title !== publication.subjectName && <p className="wb-book-title">{publication.title}</p>}
    {publication.subtitle && <p className="wb-subtitle">{publication.subtitle}</p>}
    {photo && <div className="wb-cover-photo" role="img" aria-label="BOOKの表紙写真">
      <CoverPhotoFrame photo={{url:photo,transform:publication.coverTransform}}
        backgroundColor="transparent" className="wb-cover-photo-frame"/>
    </div>}
    {publication.footerText && <p className="wb-date">{publication.footerText}</p>}
    <p className="wb-cover-brand">たて糸♾️よこ糸</p>
  </section>;
}
