import { readFileSync, writeFileSync } from 'node:fs';
import { STANDARD_REPRINT_COLORS as colors } from '../src/lib/bookReprints.js';

export function syncCoverFaq(file) {
  const source = readFileSync(file, 'utf8');
  const labels = colors.map(c => c.label);
  const text = labels.map((label,i) =>
    '<span class="sense">'+(i===0?'色は':'')+label+(i===labels.length-1?'の':'、')+'</span>'
  ).join('')+'<span class="sense">'+labels.length+'色から選べます。</span>';
  const samples = colors.map(c => '<i style="background:'+(c.swatch ?? c.value)+'"></i>').join('');
  const html = text+'<span class="colors" aria-hidden="true">'+samples+'</span>';
  const block = /<!--standard-colors-->.*?<!--\/standard-colors-->/s;
  if (!block.test(source)) throw new Error('Missing standard cover FAQ markers');
  const next = source.replace(block, '<!--standard-colors-->'+html+'<!--/standard-colors-->');
  if (next !== source) writeFileSync(file, next);
}
