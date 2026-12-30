import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { purchaseConditionsR2 } from '../../supabase/functions/_shared/purchase-conditions.js';
import { versionedPurchaseDocuments } from '../../supabase/functions/_shared/versioned-purchase-documents.js';

const closure = JSON.parse(readFileSync(new URL('../../legal/service-closure.json', import.meta.url), 'utf8'));
const previousDocuments = JSON.parse(readFileSync(new URL('../../legal/documents.json', import.meta.url), 'utf8'));
const archivedDocuments = JSON.parse(readFileSync(new URL('../../legal/versions/2026-12-04-initial-draft.json', import.meta.url), 'utf8'));
const archivedTermsR2 = JSON.parse(readFileSync(new URL('../../legal/versions/2026-12-04-r2-terms.json', import.meta.url), 'utf8'));
const archivedPrivacyR2 = JSON.parse(readFileSync(new URL('../../legal/versions/2026-12-04-r2-privacy.json', import.meta.url), 'utf8'));
const archivedCommerceR2 = JSON.parse(readFileSync(new URL('../../legal/versions/2026-12-04-r2-commerce.json', import.meta.url), 'utf8'));
const archivedCommerceAndRefund = JSON.parse(readFileSync(new URL('../../legal/versions/2026-12-05-commerce-refund-previous.json', import.meta.url), 'utf8'));
const archivedCommerceR4 = JSON.parse(readFileSync(new URL('../../legal/versions/2026-12-05-commerce-r4.json', import.meta.url), 'utf8'));
const previousPublishedPrivacy = JSON.parse(readFileSync(new URL('../../legal/versions/2026-12-05-privacy-original.json', import.meta.url), 'utf8'));
const previousPublishedRefundAndCommerce = JSON.parse(readFileSync(new URL('../../legal/versions/2026-12-05-published-refund-commerce.json', import.meta.url), 'utf8'));
const basePublishedArchives = [...new Map([...previousPublishedPrivacy, ...previousPublishedRefundAndCommerce,
  ...previousDocuments]
  .map(document => [document.path + document.version, document])).values()];
const escape = value => value.replace(/[&<>"']/g, character => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
})[character]);

function renderParagraph(paragraph) {
  const lines = paragraph.split('\n');
  if (lines.every(line => line.startsWith('- '))) {
    return `<ul>${lines.map(line => `<li>${escape(line.slice(2))}</li>`).join('')}</ul>`;
  }
  return `<p>${lines.map(escape).join('<br>')}</p>`;
}

export function writeDraftLegalPages(outDir, { publishOn, versioned = true, purchaseConditionsVersion, review = false } = {}) {
  if (publishOn !== undefined) {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(publishOn) ? new Date(`${publishOn}T00:00:00Z`) : null;
    if (!date || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== publishOn) {
      throw new Error('A valid legal publication date is required');
    }
  }
  const revisedPolicy = versioned && purchaseConditionsVersion === purchaseConditionsR2.version;
  if (purchaseConditionsVersion && !revisedPolicy && purchaseConditionsVersion !== 'book-2026-12-r1') {
    throw new Error('Unsupported legal purchase conditions version');
  }
  const firstVersionPublishedOn = '2026-12-10';
  const sourceDocuments = revisedPolicy ? previousDocuments.map(document => ({
    ...document, enactedDate: document.enactedDate || firstVersionPublishedOn,
  })) : previousDocuments;
  const documents = versioned
    ? versionedPurchaseDocuments(sourceDocuments, review ? undefined : publishOn, revisedPolicy ? purchaseConditionsR2 : undefined)
    : previousDocuments;
  const publishedArchives = revisedPolicy
    ? [...basePublishedArchives, ...versionedPurchaseDocuments(sourceDocuments, firstVersionPublishedOn)]
    : basePublishedArchives;
  // Retain immutable checkout editions. Publish the service commitment separately.
  if (versioned && publishOn) {
    const terms = documents.find(d => d.key === 'terms');
    const section = terms.sections.find(([heading]) => heading === closure.heading);
    const paragraphs = section[1].split('\n\n');
    if (!paragraphs.pop().startsWith('サービスを終了する場合は、事前に終了時期')) {
      throw new Error('Review the changed service closure clause');
    }
    const replacement = [...paragraphs, ...closure.paragraphs].join('\n\n');
    documents.push({...terms, version: terms.version + '-terms-20261230',
      enactedDate: terms.enactedDate || publishOn, revisedDate: '2026-12-30', effectiveDate: '2026-12-30',
      sections: terms.sections.map(s => s === section ? [closure.heading, replacement] : s)});
  }
  const editions = publishOn ? [...publishedArchives, ...documents] : [...archivedDocuments, ...archivedTermsR2, ...archivedPrivacyR2,
    ...archivedCommerceR2, ...archivedCommerceAndRefund, ...archivedCommerceR4, ...publishedArchives, ...documents];
  for (const document of new Map(editions.map(document => [document.path + document.version, document])).values()) {
    const { title, path, version, approved, finalDraft, company, enactedDate, revisedDate, effectiveDate,
      sections, introduction, applicationDataNotice: notice, relatedDocumentKeys = [] } = document;
    const current = documents.includes(document);
    const publishedArchive = publishedArchives.includes(document);
    const related = !current && publishedArchive
      ? (basePublishedArchives.includes(document) ? basePublishedArchives : publishedArchives.filter(item => item.version === document.version))
      : documents;
    const publicationDate = review && current ? undefined : publishOn;
    const dates = [(enactedDate || publicationDate) && `制定日 ${enactedDate || publicationDate}`, revisedDate && `改定日 ${revisedDate}`,
      (effectiveDate || publicationDate) && `適用開始日 ${effectiveDate || publicationDate}`].filter(Boolean);
    const status = approved ? '確定文案（未施行・TEST）' : finalDraft ? '最終文案（未施行・TEST）' : '確認用の文案';
    const edition = (publicationDate ? [version, ...dates] : [status, version, ...dates]).join(' · ');
    const signature = company && !sections.some(([, text]) => text.split('\n').includes(company)) ? company : '';
    const noticeTitle = '個別WEB申込みにおける外部サービスと国外での個人情報の取り扱い';
    const noticeHtml = notice ? `<section id="individual-application-data">
      <h2>${noticeTitle}</h2>
      <p>${escape(notice.summary)}</p>
      ${notice.providers.map(({ name, description, url }) =>
        `<h3>${escape(name)}</h3><p>${escape(description)} <a href="${escape(url)}">データ保護条項</a></p>`).join('\n      ')}
      <p>${escape(notice.jurisdictions)}</p>
      <ul>${notice.references.map(({ label, url }) => `<li><a href="${escape(url)}">${escape(label)}</a></li>`).join('')}</ul>
    </section>` : '';
    const html = `<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  ${publicationDate ? '' : '<meta name="robots" content="noindex, nofollow">'}
  <title>${escape(title)} | たて糸♾️よこ糸</title>
  <link rel="stylesheet" href="/legal/documents.css">
</head>
<body>
  <main>
    <a href="/#hp-footer">たて糸♾️よこ糸</a>
    <h1>${escape(title)}</h1>
    <p class="edition">${escape(edition)}</p>
    ${current || publishedArchive ? '<p><a href="document.txt">全文をテキストで開く</a></p>' : ''}
    ${introduction ? `<p>${escape(introduction)}</p>` : ''}
    ${sections.map(([heading, text]) => `<section><h2>${escape(heading)}</h2>${text.split('\n\n')
      .map(renderParagraph).join('')}</section>`
      + (heading === '第三者への提供・広告等への利用' ? noticeHtml : '')).join('\n    ')}
    ${related.filter(item => relatedDocumentKeys.includes(item.key))
      .map(item => `<p><a href="${escape(!current && publishedArchive ? `${item.path}versions/${item.version}/` : item.path)}">${escape(item.title)}</a></p>`).join('')}
    ${signature ? `<p>${escape(signature)}</p>` : ''}
  </main>
</body>
</html>
`;
    const destinations = current ? [path, `${path}versions/${version}/`] : [`${path}versions/${version}/`];
    const noticeText = notice && [noticeTitle, notice.summary,
      ...notice.providers.map(({ name, description, url }) => `${name}\n${description}\n${url}`),
      notice.jurisdictions, ...notice.references.map(({ label, url }) => `${label}\n${url}`)].join('\n\n');
    const plainText = [title, edition, introduction, ...sections.map(([heading, body]) => `${heading}${approved || finalDraft ? '\n\n' : '\n'}${body}`), noticeText, signature]
      .filter(Boolean).join('\n\n') + '\n';
    for (const destination of destinations) {
      const file = join(outDir, destination, 'index.html');
      mkdirSync(dirname(file), { recursive:true });
      writeFileSync(file, html);
      if (current || publishedArchive) writeFileSync(join(dirname(file), 'document.txt'), plainText);
    }
  }
  writeFileSync(join(outDir, 'legal/documents.css'), `body{margin:0;background:#f5f3ed;color:#28473e;font:16px/1.85 system-ui,sans-serif}main{max-width:44rem;margin:auto;padding:2.5rem 1.25rem 4rem}a{color:inherit}h1,h2{line-height:1.45}h1{font-size:clamp(1.5rem,5vw,2.25rem)}h2{font-size:1.125rem}section{margin-top:1.75rem}.edition{color:#536a61}`);
}
