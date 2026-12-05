import legalDocuments from '../../legal/documents.json';

export const bookRefundPolicy = legalDocuments.find(document => document.key === 'refund');

export function bookReturnClause(documents = legalDocuments) {
  return documents.find(document => document.key === 'refund')?.sections
    ?.find(([title]) => title === '納品後の冊子の返品・交換');
}
