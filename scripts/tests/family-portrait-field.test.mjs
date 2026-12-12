import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { transformSync } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { portraitDraftBlob } from '../../src/lib/portraitSource.js';

const input = readFileSync(new URL('../../src/FamilyPortraitField.jsx', import.meta.url), 'utf8');
const { code } = transformSync(input, { loader:'jsx', format:'cjs' });
const module = { exports:{} };
new Function('require','module','exports',code)(createRequire(import.meta.url),module,module.exports);
const FamilyPortraitField = module.exports.default;

test('profile photo controls render with or without access to records', () => {
  const render = props => renderToStaticMarkup(React.createElement(FamilyPortraitField, props));
  assert.match(render({}), /写真を選ぶ/);
  assert.doesNotMatch(render({}), /記録から選ぶ/);
  assert.match(render({onChooseRecord:()=>{}}), /記録から選ぶ/);
});

test('saved portrait drafts supply image bytes without fetching a data URL', async () => {
  const bytes = Uint8Array.of(255, 216, 128, 0, 255, 217);
  const jpeg = 'data:image/jpeg;base64,' + Buffer.from(bytes).toString('base64');
  const photo = portraitDraftBlob(jpeg);
  assert.equal(photo.type, 'image/jpeg');
  assert.deepEqual(new Uint8Array(await photo.arrayBuffer()), bytes);
  assert.throws(() => portraitDraftBlob('https://example.com/photo.jpg'), /写真を選び直してください/);
});
